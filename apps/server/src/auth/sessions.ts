import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Queryable } from '../db/pool.ts';
import type { User } from '../db/users.ts';

export const SESSION_DAYS = 90;
const ROTATE_AFTER_DAYS = 7;

const newToken = () => randomBytes(32).toString('base64url');
const hash = (token: string) => createHash('sha256').update(token).digest();
const looksReal = (token: string | undefined): token is string => token !== undefined && /^[\w-]{43}$/.test(token);

export interface SignedIn {
  sessionId: string;
  user: User;
  /** Set when the browser has to store a new token. */
  newToken: string | null;
}

export async function startSession(db: Queryable, userId: string): Promise<string> {
  const token = newToken();
  await db.query(`insert into sessions (id, user_id, token_hash, expires_at) values ($1, $2, $3, now() + make_interval(days => $4))`, [randomUUID(), userId, hash(token), SESSION_DAYS]);
  return token;
}

type Row = User & { session_id: string; is_current: boolean; has_previous: boolean; rotation_age: number; seen_age: number };

/**
 * Finds out who a token belongs to and, with `renew`, keeps the session alive: another 90 days from now, and a new
 * token once a week. The old token keeps working until the browser has used the new one, so an answer that gets lost
 * on the way never signs anybody out. After that the old token is worthless.
 */
export async function readSession(db: Queryable, token: string | undefined, renew = false): Promise<SignedIn | null> {
  if (!looksReal(token)) return null;
  const { rows } = await db.query<Row>(
    `select u.id, u.name, u.avatar, u.username, u.email, u.locale, u.guest, u.games, u.wins, s.id as session_id,
            s.token_hash = $1 as is_current, s.previous_hash is not null as has_previous,
            extract(epoch from now() - s.rotated_at)::float8 as rotation_age, extract(epoch from now() - u.seen_at)::float8 as seen_age
       from sessions s join users u on u.id = s.user_id
      where (s.token_hash = $1 or s.previous_hash = $1) and s.expires_at > now()`,
    [hash(token)],
  );
  const row = rows[0];
  if (!row) return null;
  const { session_id: sessionId, is_current, has_previous, rotation_age, seen_age, ...user } = row;
  if (!renew) return { sessionId, user, newToken: null };

  if (is_current && has_previous && rotation_age > 60) await db.query('update sessions set previous_hash = null where id = $1', [sessionId]);
  const due = is_current ? rotation_age > ROTATE_AFTER_DAYS * 86_400 : rotation_age > 60;
  let fresh: string | null = null;
  if (due) {
    fresh = newToken();
    // Two windows may open at the same moment. Only one of them gets a new token; a second one would make the first
    // worthless, and a guest who is signed out has lost the profile.
    const { rowCount } = await db.query(
      `update sessions set previous_hash = $2, token_hash = $3, rotated_at = now(), expires_at = now() + make_interval(days => $4)
        where id = $1 and rotated_at < now() - interval '60 seconds'`,
      [sessionId, hash(token), hash(fresh), SESSION_DAYS],
    );
    if (!rowCount) fresh = null;
  } else if (seen_age > 3600) {
    await db.query('update sessions set expires_at = now() + make_interval(days => $2) where id = $1', [sessionId, SESSION_DAYS]);
  }
  if (seen_age > 3600) await db.query('update users set seen_at = now() where id = $1', [user.id]);
  return { sessionId, user, newToken: fresh };
}

export async function endSession(db: Queryable, token: string | undefined): Promise<void> {
  if (looksReal(token)) await db.query('delete from sessions where token_hash = $1 or previous_hash = $1', [hash(token)]);
}

export async function forgetExpired(db: Queryable): Promise<void> {
  await db.query('delete from sessions where expires_at < now()');
  await db.query(`delete from magic_links where expires_at < now() - interval '1 day'`);
}
