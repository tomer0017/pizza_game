import { randomInt, randomUUID } from 'node:crypto';
import type { AvatarId, Locale, Me } from '@dough/shared';
import { isUniqueViolation, type Queryable } from './pool.ts';

export interface User {
  id: string;
  name: string;
  avatar: AvatarId;
  username: string;
  email: string | null;
  locale: Locale;
  guest: boolean;
  games: number;
  wins: number;
}

const COLUMNS = 'id, name, avatar, username, email, locale, guest, games, wins';
const HANDLES = ['basil', 'olive', 'crust', 'tomato', 'fresca', 'bufala', 'oregano', 'focaccia', 'calzone', 'ricotta', 'pesto', 'rucola'];
const newHandle = () => `${HANDLES[randomInt(HANDLES.length)]}-${randomInt(10_000, 1_000_000)}`;

export const toMe = ({ id, name, avatar, username, locale, guest, email, games, wins }: User): Me => ({ id, name, avatar, username, locale, guest, email, games, wins });

export async function createUser(db: Queryable, input: { name: string; avatar: AvatarId; locale: Locale; email?: string | null; guest?: boolean }): Promise<User> {
  for (let attempt = 0; ; attempt++) {
    try {
      const { rows } = await db.query<User>(
        `insert into users (id, name, avatar, username, locale, email, guest) values ($1, $2, $3, $4, $5, $6, $7) returning ${COLUMNS}`,
        [randomUUID(), input.name, input.avatar, newHandle(), input.locale, input.email ?? null, input.guest ?? true],
      );
      return rows[0]!;
    } catch (error) {
      if (!isUniqueViolation(error, 'users_username') || attempt >= 5) throw error;
    }
  }
}

export async function findUser(db: Queryable, id: string): Promise<User | null> {
  const { rows } = await db.query<User>(`select ${COLUMNS} from users where id = $1`, [id]);
  return rows[0] ?? null;
}

export async function findUserByEmail(db: Queryable, email: string): Promise<User | null> {
  const { rows } = await db.query<User>(`select ${COLUMNS} from users where email = $1`, [email]);
  return rows[0] ?? null;
}

export async function findUserByUsername(db: Queryable, username: string): Promise<User | null> {
  const { rows } = await db.query<User>(`select ${COLUMNS} from users where username = $1`, [username]);
  return rows[0] ?? null;
}

export async function updateUser(db: Queryable, id: string, change: Partial<Pick<User, 'name' | 'avatar' | 'username' | 'locale'>>): Promise<User | 'username-taken'> {
  try {
    const { rows } = await db.query<User>(
      `update users set name = coalesce($2, name), avatar = coalesce($3, avatar), username = coalesce($4, username), locale = coalesce($5, locale)
       where id = $1 returning ${COLUMNS}`,
      [id, change.name ?? null, change.avatar ?? null, change.username ?? null, change.locale ?? null],
    );
    return rows[0]!;
  } catch (error) {
    if (isUniqueViolation(error, 'users_username')) return 'username-taken';
    throw error;
  }
}

/** Turns a guest into a registered player. Name, friends and results stay. */
export async function registerUser(db: Queryable, id: string, email: string | null): Promise<User> {
  const { rows } = await db.query<User>(`update users set guest = false, email = coalesce($2, email) where id = $1 returning ${COLUMNS}`, [id, email]);
  return rows[0]!;
}

export async function findIdentity(db: Queryable, provider: string, subject: string): Promise<string | null> {
  const { rows } = await db.query<{ user_id: string }>('select user_id from identities where provider = $1 and subject = $2', [provider, subject]);
  return rows[0]?.user_id ?? null;
}

export async function addIdentity(db: Queryable, provider: string, subject: string, userId: string): Promise<void> {
  await db.query('insert into identities (provider, subject, user_id) values ($1, $2, $3) on conflict do nothing', [provider, subject, userId]);
}

export async function forgetOldGuests(db: Queryable, days: number): Promise<number> {
  const { rowCount } = await db.query(
    `delete from users u where u.guest and u.seen_at < now() - make_interval(days => $1) and not exists (select 1 from sessions s where s.user_id = u.id and s.expires_at > now())`,
    [days],
  );
  return rowCount ?? 0;
}
