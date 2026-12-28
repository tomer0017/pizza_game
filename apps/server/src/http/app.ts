import express, { type ErrorRequestHandler, type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import type { z } from 'zod';
import type { ErrorCode, Friend, FriendsResponse, MeResponse } from '@dough/shared';
import { emailLoginRequest, emailVerifyRequest, friendRequest, guestRequest, profileUpdate, userId, username, email as emailSchema } from '@dough/shared';
import { clearSessionCookie, parseCookies, sessionCookieName, setSessionCookie } from '../auth/cookies.ts';
import type { Attempt } from '../auth/google.ts';
import { endSession, readSession, startSession, type SignedIn } from '../auth/sessions.ts';
import { signIn, type Proof } from '../auth/sign-in.ts';
import { acceptFriend, block, isBlocked, listFriends, removeFriend, requestFriend, unblock, type PersonRow } from '../db/friends.ts';
import { createUser, findUserByEmail, findUserByUsername, toMe, updateUser, type User } from '../db/users.ts';
import { network } from '../limits.ts';
import { Refusal } from '../refusal.ts';
import type { Services } from '../services.ts';
import { serveClient } from './static.ts';

const STATUS: Partial<Record<ErrorCode, number>> = { 'not-signed-in': 401, 'too-many-requests': 429, 'user-not-found': 404, 'username-taken': 409, 'link-expired': 410, unavailable: 404, 'server-error': 500 };
const OIDC_COOKIE = 'dough-oidc';

declare module 'express-serve-static-core' {
  interface Request {
    session: SignedIn | null;
  }
}

export function createApp(services: Services): express.Express {
  const { config, db, hub, rooms, invites, limits, log, google, emails } = services;
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.TRUSTED_PROXIES);
  app.set('etag', false);

  const socketOrigin = config.PUBLIC_URL.replace(/^http/, 'ws');
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'"],
          // Animations set positions through style attributes.
          styleSrcAttr: ["'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'blob:'],
          fontSrc: ["'self'"],
          mediaSrc: ["'self'"],
          connectSrc: ["'self'", socketOrigin],
          workerSrc: ["'self'"],
          manifestSrc: ["'self'"],
          objectSrc: ["'none'"],
          baseUri: ["'none'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
          ...(config.secure && { upgradeInsecureRequests: [] }),
        },
      },
      strictTransportSecurity: config.secure ? { maxAge: 31_536_000, includeSubDomains: false } : false,
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      crossOriginEmbedderPolicy: false,
    }),
  );
  app.use((_req, res, next) => {
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
    next();
  });

  app.get('/api/health', (_req, res) => void res.json({ status: 'ok', version: config.APP_VERSION }));
  app.get('/api/ready', async (_req, res) => {
    try {
      await db.query('select 1');
      res.json({ status: 'ready' });
    } catch {
      res.status(503).json({ status: 'database unavailable' });
    }
  });

  const api = express.Router();
  app.use('/api', api);
  api.use((req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!limits.allow(`http/${network(req.ip)}`, 240, 60)) throw new Refusal('too-many-requests');
    // Requests that change something must come from our own pages. Together with SameSite cookies this stops CSRF.
    if (!['GET', 'HEAD'].includes(req.method) && !config.origins.has(req.headers.origin ?? '')) return void res.status(403).json({ error: 'bad-request' });
    next();
  });
  api.use(express.json({ limit: '10kb' }));

  const token = (req: Request) => parseCookies(req.headers.cookie)[sessionCookieName(config.secure)];
  const withSession = (renew: boolean) => async (req: Request, res: Response, next: NextFunction) => {
    req.session = await readSession(db, token(req), renew);
    if (req.session?.newToken) setSessionCookie(res, config.secure, req.session.newToken);
    next();
  };
  const me = (req: Request): User => {
    if (!req.session) throw new Refusal('not-signed-in');
    return req.session.user;
  };
  const read = <T extends z.ZodType>(schema: T, value: unknown): z.output<T> => {
    const parsed = schema.safeParse(value);
    if (!parsed.success) throw new Refusal('bad-request');
    return parsed.data;
  };
  const limited = (key: string, times: number, seconds: number) => {
    if (!limits.allow(key, times, seconds)) throw new Refusal('too-many-requests');
  };
  const answer = (user: User | null): MeResponse => ({ user: user && toMe(user), signIn: { google: google !== null, email: emails !== null }, version: config.APP_VERSION });

  // ---------------------------------------------------------- the player

  api.get('/me', withSession(true), (req, res) => void res.json(answer(req.session?.user ?? null)));

  api.post('/guest', withSession(true), async (req, res) => {
    const input = read(guestRequest, req.body);
    // Whoever is already known stays the same person.
    if (req.session) return void res.json(answer(req.session.user));
    limited(`guest/${network(req.ip)}`, 30, 3600);
    const user = await createUser(db, input);
    setSessionCookie(res, config.secure, await startSession(db, user.id));
    res.status(201).json(answer(user));
  });

  api.patch('/me', withSession(false), async (req, res) => {
    const change = read(profileUpdate, req.body);
    limited(`profile/${me(req).id}`, 30, 600);
    const user = await updateUser(db, me(req).id, change);
    if (user === 'username-taken') throw new Refusal('username-taken');
    hub.refresh(user);
    rooms.profileChanged(user);
    res.json(answer(user));
  });

  api.post('/logout', withSession(false), async (req, res) => {
    if (req.session) {
      const { sessionId } = req.session;
      await endSession(db, token(req));
      hub.endSession(sessionId);
    }
    clearSessionCookie(res, config.secure);
    res.json(answer(null));
  });

  // ---------------------------------------------------------- signing in

  /** Gives the browser a new session for the proven account and ends the one it had before. */
  const enter = async (req: Request, res: Response, proof: Proof, current: User | null, locale: 'he' | 'en'): Promise<User> => {
    const user = await signIn(db, proof, current, { name: locale === 'he' ? 'שף' : 'Chef', avatar: 'marco', locale });
    const old = req.session;
    if (old && old.user.id !== user.id) rooms.leave(old.user.id);
    await endSession(db, token(req));
    if (old) hub.endSession(old.sessionId);
    setSessionCookie(res, config.secure, await startSession(db, user.id));
    return user;
  };

  const oidcCookie = { httpOnly: true, secure: config.secure, sameSite: 'lax', path: '/api/auth/google' } as const;

  api.get('/auth/google', async (req, res) => {
    if (!google) throw new Refusal('unavailable');
    limited(`google/${network(req.ip)}`, 20, 600);
    const { url, attempt } = await google.begin();
    res.cookie(OIDC_COOKIE, JSON.stringify(attempt), { ...oidcCookie, maxAge: 600_000 });
    res.redirect(303, url);
  });

  api.get('/auth/google/callback', withSession(false), async (req, res) => {
    if (!google) throw new Refusal('unavailable');
    limited(`google/${network(req.ip)}`, 20, 600);
    res.clearCookie(OIDC_COOKIE, oidcCookie);
    try {
      const attempt = JSON.parse(parseCookies(req.headers.cookie)[OIDC_COOKIE] ?? 'null') as Attempt | null;
      const { state, code } = req.query;
      if (!attempt || typeof code !== 'string' || typeof state !== 'string' || state !== attempt.state) throw new Error('the answer does not belong to this browser');
      const current = req.session?.user ?? null;
      await enter(req, res, await google.finish(code, attempt), current, current?.locale ?? 'he');
      res.redirect(303, '/?signed-in');
    } catch (err) {
      log.warn({ err }, 'signing in with Google failed');
      res.redirect(303, '/?sign-in-failed');
    }
  });

  api.post('/auth/email', withSession(false), async (req, res) => {
    if (!emails) throw new Refusal('unavailable');
    const { email, locale } = read(emailLoginRequest, req.body);
    limited(`mail/${network(req.ip)}`, 8, 3600);
    // The answer is always the same, so nobody can find out which addresses have an account.
    emails.send(email, locale, req.session?.user.id ?? null).catch((err: unknown) => log.error({ err }, 'sending a sign-in link failed'));
    res.status(202).json({ sent: true });
  });

  api.post('/auth/email/verify', withSession(false), async (req, res) => {
    if (!emails) throw new Refusal('unavailable');
    const { token: link } = read(emailVerifyRequest, req.body);
    limited(`verify/${network(req.ip)}`, 20, 600);
    const proof = await emails.redeem(link);
    if (!proof) throw new Refusal('link-expired');
    const visitor = req.session?.user ?? null;
    // A link that somebody else asked for signs in to that address, but never ties it to the player who opened it.
    const current = visitor && visitor.id === proof.askedBy ? visitor : null;
    const user = await enter(req, res, { provider: 'email', subject: proof.email, email: proof.email }, current, visitor?.locale ?? 'he');
    res.json(answer(user));
  });

  // ---------------------------------------------------------- friends

  const changed = (...ids: string[]) => ids.forEach((id) => hub.send(id, 'friends:changed'));
  const friendsOf = async (id: string): Promise<FriendsResponse> => {
    const lists = await listFriends(db, id);
    const known = (p: PersonRow): Friend => ({ ...p, status: hub.status(p.id, rooms.isPlaying(p.id)) });
    // Whoever is not a friend yet does not find out who is online.
    const stranger = (p: PersonRow): Friend => ({ ...p, status: 'offline' });
    return { friends: lists.friends.map(known), incoming: lists.incoming.map(stranger), outgoing: lists.outgoing.map(stranger), blocked: lists.blocked.map(stranger) };
  };

  api.get('/friends', withSession(false), async (req, res) => void res.json(await friendsOf(me(req).id)));

  api.post('/friends', withSession(false), async (req, res) => {
    const { id } = me(req);
    const { query } = read(friendRequest, req.body);
    limited(`friends/${id}`, 20, 3600);
    limited(`friends-ip/${network(req.ip)}`, 60, 3600);
    if (query.includes('@')) {
      const address = read(emailSchema, query);
      const other = await findUserByEmail(db, address);
      if (other && other.id !== id && !(await isBlocked(db, id, other.id))) {
        const result = await requestFriend(db, id, other.id, true);
        changed(other.id);
        if (result === 'accepted') changed(id);
      }
      // Whether the address has an account stays unsaid.
      return void res.status(202).json({ result: 'maybe' });
    }
    const other = await findUserByUsername(db, read(username, query));
    if (!other || other.id === id || (await isBlocked(db, id, other.id))) throw new Refusal('user-not-found');
    const result = await requestFriend(db, id, other.id);
    if (result === 'already-friends' || result === 'too-many-requests') throw new Refusal(result);
    changed(id, other.id);
    res.status(202).json({ result });
  });

  api.post('/friends/:id/accept', withSession(false), async (req, res) => {
    const other = read(userId, req.params.id);
    if (!(await acceptFriend(db, me(req).id, other))) throw new Refusal('user-not-found');
    changed(me(req).id, other);
    res.json(await friendsOf(me(req).id));
  });

  api.delete('/friends/:id', withSession(false), async (req, res) => {
    const other = read(userId, req.params.id);
    await removeFriend(db, me(req).id, other);
    invites.drop(me(req).id, other);
    changed(me(req).id, other);
    res.json(await friendsOf(me(req).id));
  });

  api.put('/blocks/:id', withSession(false), async (req, res) => {
    const other = read(userId, req.params.id);
    if (other === me(req).id) throw new Refusal('bad-request');
    // Blocking is for people one has met; it must not reveal whether some id exists.
    const known = await listFriends(db, me(req).id);
    if (![...known.friends, ...known.incoming, ...known.outgoing].some((p) => p.id === other)) throw new Refusal('user-not-found');
    await block(db, me(req).id, other);
    invites.drop(me(req).id, other);
    changed(me(req).id, other);
    res.json(await friendsOf(me(req).id));
  });

  api.delete('/blocks/:id', withSession(false), async (req, res) => {
    await unblock(db, me(req).id, read(userId, req.params.id));
    res.json(await friendsOf(me(req).id));
  });

  api.use((_req, res) => void res.status(404).json({ error: 'bad-request' }));
  if (config.CLIENT_DIR) app.use(serveClient(config.CLIENT_DIR, config.PUBLIC_URL));

  const failed: ErrorRequestHandler = (err: unknown, req, res, _next) => {
    if (res.headersSent) return void res.end();
    if (err instanceof Refusal) return void res.status(STATUS[err.code] ?? 400).json({ error: err.code });
    const status = typeof err === 'object' && err && 'status' in err && typeof err.status === 'number' ? err.status : 500;
    if (status < 500) return void res.status(status).json({ error: 'bad-request' });
    log.error({ err, method: req.method, path: req.path }, 'a request failed');
    res.status(500).json({ error: 'server-error' });
  };
  app.use(failed);
  return app;
}
