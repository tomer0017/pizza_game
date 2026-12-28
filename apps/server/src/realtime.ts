import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { DEFAULT_SETTINGS, requests, type Reply, type ReplyData, type RequestName, type Requests } from '@dough/shared';
import type { z } from 'zod';
import { parseCookies, sessionCookieName } from './auth/cookies.ts';
import { readSession } from './auth/sessions.ts';
import type { Services } from './services.ts';
import type { GameServer, GameSocket } from './hub.ts';
import { areFriends, friendIds, isBlocked } from './db/friends.ts';
import { network } from './limits.ts';
import { Refusal } from './refusal.ts';

/** How often each request may be made: [times, seconds]. */
const LIMITS: Partial<Record<RequestName, [number, number]>> = {
  'room:create': [12, 60],
  'room:quick': [12, 60],
  // Six digits are a million codes; at this pace nobody finds a room by guessing.
  'room:join': [12, 60],
  'friend:invite': [12, 60],
};

type Handler<N extends RequestName> = (socket: GameSocket, body: z.output<Requests[N]>) => ReplyData[N] | Promise<ReplyData[N]>;

export function clientIp(socket: { handshake: { headers: Record<string, string | string[] | undefined>; address: string } }, trustedProxies: number): string {
  const forwarded = socket.handshake.headers['x-forwarded-for'];
  if (trustedProxies && typeof forwarded === 'string') {
    // Our own proxies append to the list, so only its last entries can be believed.
    const chain = forwarded.split(',').map((s) => s.trim());
    return chain[Math.max(0, chain.length - trustedProxies)] ?? socket.handshake.address;
  }
  return socket.handshake.address;
}

export function attachRealtime(http: HttpServer, services: Services): GameServer {
  const { config, db, hub, rooms, invites, limits, log } = services;
  const io: GameServer = new Server(http, {
    path: '/socket',
    serveClient: false,
    maxHttpBufferSize: 20_000,
    pingInterval: 20_000,
    pingTimeout: 20_000,
    // A page of another site must not be able to open a connection with this player's cookie.
    allowRequest: (req, done) => {
      const { origin } = req.headers;
      done(null, origin !== undefined && config.origins.has(origin));
    },
  });

  io.use((socket, next) => {
    const ip = network(clientIp(socket, config.TRUSTED_PROXIES));
    if (!limits.allow(`connect/${ip}`, 120, 60)) return next(new Error('too-many-requests'));
    const token = parseCookies(socket.handshake.headers.cookie)[sessionCookieName(config.secure)];
    readSession(db, token).then(
      (session) => {
        if (!session) return next(new Error('not-signed-in'));
        socket.data = { user: session.user, sessionId: session.sessionId, ip };
        next();
      },
      (err: unknown) => {
        log.error({ err }, 'reading a session failed');
        next(new Error('server-error'));
      },
    );
  });

  const tellFriends = async (userId: string) => {
    const status = hub.status(userId, rooms.isPlaying(userId));
    for (const id of await friendIds(db, userId)) hub.send(id, 'friend:presence', { id: userId, status });
  };
  const quietly = (work: Promise<unknown>) => void work.catch((err: unknown) => log.error({ err }, 'background work failed'));
  rooms.onStatus = (userId) => quietly(tellFriends(userId));
  rooms.onClosed = (code) => invites.roomClosed(code);

  const handlers: { [N in RequestName]: Handler<N> } = {
    'room:create': ({ data }, { settings, leaveCurrent }) => rooms.create(data.user, settings, { leaveCurrent }),
    'room:quick': ({ data }, { settings, leaveCurrent }) => rooms.create(data.user, { ...settings, fillWithBots: true }, { leaveCurrent, solo: true }),
    'room:join': ({ data }, { code, leaveCurrent }) => {
      if (!limits.allow(`join/${data.ip}`, 40, 60)) throw new Refusal('too-many-requests');
      const room = rooms.join(data.user, code, leaveCurrent);
      invites.joined(data.user.id, code);
      return room;
    },
    'room:leave': ({ data }) => rooms.leave(data.user.id),
    'room:update': ({ data }, { settings }) => rooms.update(data.user.id, settings),
    'room:add-bot': ({ data }) => rooms.addBot(data.user.id),
    'room:remove': ({ data }, { id }) => rooms.remove(data.user.id, id),
    'room:start': ({ data }) => rooms.start(data.user.id),
    'room:rematch': ({ data }, { again }) => rooms.rematch(data.user.id, again),
    'game:sync': ({ data }) => rooms.synchronise(data.user.id),
    'game:action': ({ data }, { gameId, actionId, action }) => {
      const game = rooms.roomOf(data.user.id)?.game;
      if (!game || game.id !== gameId) throw new Refusal('no-game');
      const reply = game.act(data.user.id, actionId, action);
      if (!reply.ok) throw new Refusal(reply.error);
      return reply.data;
    },
    'friend:invite': async ({ data }, { userId }) => {
      const me = data.user;
      if (!(await areFriends(db, me.id, userId)) || (await isBlocked(db, me.id, userId))) throw new Refusal('not-friends');
      if (!hub.isConnected(userId)) throw new Refusal('friend-offline');
      if (rooms.isPlaying(userId)) throw new Refusal('friend-busy');
      const current = rooms.roomOf(me.id);
      if (current?.status === 'playing') throw new Refusal('already-in-game');
      const room = current && !current.solo ? rooms.view(current) : rooms.create(me, DEFAULT_SETTINGS, { leaveCurrent: false });
      invites.send(me, userId, room.code);
      return room;
    },
    'friend:decline': ({ data }, { inviteId }) => invites.decline(data.user.id, inviteId),
  };

  io.on('connection', (socket) => {
    const { user } = socket.data;
    const first = hub.add(socket);
    if (first) quietly(tellFriends(user.id));
    rooms.connected(user.id);
    invites.resend(user.id);

    for (const name of Object.keys(requests) as RequestName[]) {
      socket.on(name, async (body: unknown, reply: unknown) => {
        if (typeof reply !== 'function') return;
        const answer = reply as (r: Reply<unknown>) => void;
        const me = socket.data.user.id;
        // Even the fastest player stays far below this; a script that floods the server does not.
        if (!limits.allow(`socket/${me}`, 150, 10)) {
          log.warn({ user: me, request: name }, 'too many requests, connection closed');
          answer({ ok: false, error: 'too-many-requests' });
          return void socket.disconnect(true);
        }
        const limit = LIMITS[name];
        if (limit && !limits.allow(`${name}/${me}`, ...limit)) return answer({ ok: false, error: 'too-many-requests' });
        const parsed = requests[name].safeParse(body);
        if (!parsed.success) return answer({ ok: false, error: 'bad-request' });
        try {
          const data = await (handlers[name] as (s: GameSocket, b: unknown) => unknown)(socket, parsed.data);
          answer({ ok: true, data });
        } catch (err) {
          if (err instanceof Refusal) return answer({ ok: false, error: err.code });
          log.error({ err, request: name }, 'a request failed');
          answer({ ok: false, error: 'server-error' });
        }
      });
    }

    socket.on('disconnect', () => {
      const id = socket.data.user.id;
      if (!hub.remove(socket)) return;
      rooms.disconnected(id);
      quietly(tellFriends(id));
    });
  });
  return io;
}
