import { randomUUID } from 'node:crypto';
import { io, type Socket } from 'socket.io-client';
import { inject } from 'vitest';
import type { Ruleset } from '@dough/game-config';
import { BOT_SETTINGS } from '@dough/game-config';
import { decide, newMemory, suggestSetup, type GameAction, type GameEvent, type GameView } from '@dough/game-engine';
import {
  DEFAULT_SETTINGS,
  type ClientEvents,
  type FriendsResponse,
  type GameUpdate,
  type Invite,
  type Me,
  type MeResponse,
  type Reply,
  type ReplyData,
  type RequestBody,
  type RequestName,
  type RoomSettings,
  type RoomView,
  type ServerEvents,
} from '@dough/shared';
import { readConfig } from '../../apps/server/src/config.ts';
import { createLog } from '../../apps/server/src/log.ts';
import { startServer, type RunningServer } from '../../apps/server/src/server.ts';
import { createDatabase } from '../support/database.ts';

export const ORIGIN = 'http://play.test';

export interface TestServer extends RunningServer {
  url: string;
  database: string;
  /** Stops the server the way the process manager does and starts a new one on the same database. */
  restart(env?: Record<string, string>): Promise<TestServer>;
}

export async function testServer(env: Record<string, string> = {}, database?: string): Promise<TestServer> {
  const url = database ?? (await createDatabase(inject('databaseUrl')));
  const all = { NODE_ENV: 'test', PORT: '0', PUBLIC_URL: ORIGIN, DATABASE_URL: url, LOG_LEVEL: 'error', GAME_SPEED: '100', RATE_LIMITS: 'false', ...env };
  const server = await startServer(readConfig(all), createLog(all.LOG_LEVEL));
  return {
    ...server,
    url: `http://127.0.0.1:${server.port}`,
    database: url,
    async restart(more = {}) {
      await server.close();
      return testServer({ ...env, ...more }, url);
    },
  };
}

export class RequestFailed extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

/** A player with a browser of their own: cookies, HTTP and a live connection. */
export class Player {
  readonly cookies = new Map<string, string>();
  server: TestServer;
  me!: Me;
  socket: Socket<ServerEvents, ClientEvents> | null = null;
  room: RoomView | null = null;
  view: GameView | null = null;
  rules!: Ruleset;
  last: GameUpdate | null = null;
  readonly updates: GameUpdate[] = [];
  readonly events: GameEvent[] = [];
  readonly invites: Invite[] = [];
  readonly notices: { name: string; data: unknown }[] = [];
  private readonly waiting = new Set<() => void>();

  constructor(server: TestServer) {
    this.server = server;
  }

  static async guest(server: TestServer, name: string, connect = true): Promise<Player> {
    const p = new Player(server);
    const { user } = (await p.http('POST', '/api/guest', { name, avatar: 'marco', locale: 'he' })) as MeResponse;
    p.me = user!;
    if (connect) await p.connect();
    return p;
  }

  async raw(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Response> {
    const response = await fetch(this.server.url + path, {
      method,
      redirect: 'manual',
      headers: { origin: ORIGIN, ...(body !== undefined && { 'content-type': 'application/json' }), cookie: this.cookieHeader(), ...headers },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    for (const line of response.headers.getSetCookie()) {
      const [pair] = line.split(';');
      const at = pair!.indexOf('=');
      const [name, value] = [pair!.slice(0, at), pair!.slice(at + 1)];
      if (!value || /max-age=0|expires=thu, 01 jan 1970/i.test(line)) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    return response;
  }

  async http<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
    const response = await this.raw(method, path, body);
    const data = (await response.json()) as T & { error?: string };
    if (!response.ok) throw new RequestFailed(data.error ?? String(response.status));
    return data;
  }

  friends = () => this.http<FriendsResponse>('GET', '/api/friends');
  cookieHeader = () => [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');

  async connect(headers: Record<string, string> = {}): Promise<void> {
    const socket: Socket<ServerEvents, ClientEvents> = io(this.server.url, {
      path: '/socket',
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
      extraHeaders: { cookie: this.cookieHeader(), origin: ORIGIN, ...headers },
    });
    this.socket = socket;
    socket.on('room:state', (room) => this.note(() => (this.room = room)));
    socket.on('game:update', (update) =>
      this.note(() => {
        this.updates.push(update);
        this.last = update;
        if (update.rules) this.rules = update.rules;
        this.view = update.view;
        this.events.push(...update.events);
      }),
    );
    socket.on('friend:invited', (invite) => this.note(() => this.invites.push(invite)));
    for (const name of ['friends:changed', 'friend:presence', 'friend:invite-closed', 'room:removed'] as const)
      socket.on(name, ((data: unknown) => this.note(() => this.notices.push({ name, data }))) as never);
    await new Promise<void>((resolve, reject) => {
      socket.once('connect', resolve);
      socket.once('connect_error', reject);
    });
  }

  private note(change: () => void): void {
    change();
    for (const check of [...this.waiting]) check();
  }

  /** Waits until something is true, looking again after every message from the server. */
  until<T>(test: () => T | null | undefined | false, what = test.toString(), ms = 10_000): Promise<T> {
    return new Promise((resolve, reject) => {
      const check = () => {
        const found = test();
        if (!found) return;
        this.waiting.delete(check);
        clearTimeout(timer);
        resolve(found);
      };
      const timer = setTimeout(() => {
        this.waiting.delete(check);
        reject(new Error(`${this.me?.name}: waited too long for ${what}`));
      }, ms);
      this.waiting.add(check);
      check();
    });
  }

  ask<N extends RequestName>(name: N, body: RequestBody<N>): Promise<Reply<ReplyData[N]>> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`no answer to ${name}`)), 10_000);
      (this.socket!.emit as (n: string, b: unknown, r: (a: Reply<ReplyData[N]>) => void) => void)(name, body, (answer) => {
        clearTimeout(timer);
        resolve(answer);
      });
    });
  }

  async request<N extends RequestName>(name: N, body: RequestBody<N>): Promise<ReplyData[N]> {
    const reply = await this.ask(name, body);
    if (!reply.ok) throw new RequestFailed(reply.error);
    return reply.data;
  }

  act = (action: GameAction, actionId: string = randomUUID()) => this.ask('game:action', { gameId: this.last!.gameId, actionId, action });

  /**
   * Plays by itself with the head of a computer player, but through the network, like a person. The function it gives
   * back stops that, and resolves when the server has answered the last move.
   */
  autoplay(random: () => number = Math.random): () => Promise<void> {
    const memory = newMemory();
    let going: Promise<void> | null = null;
    let on = true;
    const move = () => {
      if (!on || going || !this.view || this.view.status !== 'playing') return;
      const { view } = this;
      const mine = view.trade ? view.trade.awaiting === view.you : view.turn.player === view.you;
      if (!mine) return;
      const action = decide(this.rules, view, BOT_SETTINGS.normal, memory, random);
      if (!action) return;
      going = this.act(action).then((reply) => {
        going = null;
        if (!reply.ok && !['not-your-turn', 'no-trade', 'time-up', 'game-over'].includes(reply.error)) throw new Error(`${action.type} was refused: ${reply.error}`);
        if (this.view!.seq !== view.seq || reply.ok) move();
      });
    };
    this.waiting.add(move);
    move();
    return async () => {
      on = false;
      this.waiting.delete(move);
      await going;
    };
  }

  close(): void {
    this.socket?.disconnect();
    this.socket = null;
  }
}

export const settings = (change: Partial<RoomSettings> = {}): RoomSettings => ({ ...DEFAULT_SETTINGS, ...change });

/** People who sit at one table, with the opening numbers chosen and the first turn about to begin. */
export async function table(server: TestServer, people: number, change: Partial<RoomSettings> = {}, ready = true): Promise<Player[]> {
  const names = ['דניאל', 'נועה', 'Tom', 'מאיה', 'Lee'];
  const players = await Promise.all(names.slice(0, people).map((name) => Player.guest(server, name)));
  const [host, ...others] = players as [Player, ...Player[]];
  const room = await host.request('room:create', { settings: settings({ seats: people < 2 ? 2 : people, fillWithBots: false, ...change }) });
  for (const p of others) await p.request('room:join', { code: room.code });
  await host.request('room:start', {});
  await Promise.all(players.map((p) => p.until(() => p.view, 'the first view')));
  if (ready) await prepareAll(players);
  return players;
}

/** Everybody chooses their opening numbers and their gift. */
export async function prepareAll(players: Player[]): Promise<void> {
  const [first] = players as [Player, ...Player[]];
  while (first.view!.setup) {
    const { seq, turn, setup } = first.view!;
    const now = players.find((p) => p.me.id === turn.player);
    if (now) await now.request('game:action', { gameId: now.last!.gameId, actionId: randomUUID(), action: suggestSetup(setup!, first.view!.players.find((p) => p.id === turn.player)!.suppliers, () => 0) });
    await Promise.all(players.map((p) => p.until(() => p.view!.seq > seq, 'the next step of the preparation')));
  }
}

export const activeOf = (players: Player[]): Player => players.find((p) => p.view!.turn.player === p.me.id)!;
export const othersOf = (players: Player[]): Player[] => players.filter((p) => p.view!.turn.player !== p.me.id);
