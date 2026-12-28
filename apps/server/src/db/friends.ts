import type { AvatarId } from '@dough/shared';
import type { Queryable } from './pool.ts';

export interface PersonRow {
  id: string;
  name: string;
  username: string;
  avatar: AvatarId;
}
export interface FriendRows {
  friends: PersonRow[];
  incoming: PersonRow[];
  outgoing: PersonRow[];
  blocked: PersonRow[];
}

const pair = (a: string, b: string): [string, string] => (a < b ? [a, b] : [b, a]);

export async function listFriends(db: Queryable, me: string): Promise<FriendRows> {
  const { rows } = await db.query<PersonRow & { list: keyof FriendRows }>(
    `select u.id, u.name, u.username, u.avatar,
            case when f.accepted then 'friends' when f.requested_by = $1 then 'outgoing' else 'incoming' end as list
       from friendships f join users u on u.id = case when f.low = $1 then f.high else f.low end
      where (f.low = $1 or f.high = $1) and not (f.by_address and not f.accepted and f.requested_by = $1)
      union all
     select u.id, u.name, u.username, u.avatar, 'blocked' from blocks b join users u on u.id = b.blocked_id where b.user_id = $1
      order by name, id`,
    [me],
  );
  const lists: FriendRows = { friends: [], incoming: [], outgoing: [], blocked: [] };
  for (const { list, ...person } of rows) lists[list].push(person);
  return lists;
}

export async function friendIds(db: Queryable, me: string): Promise<string[]> {
  const { rows } = await db.query<{ id: string }>('select case when low = $1 then high else low end as id from friendships where accepted and (low = $1 or high = $1)', [me]);
  return rows.map((r) => r.id);
}

export async function areFriends(db: Queryable, a: string, b: string): Promise<boolean> {
  const { rowCount } = await db.query('select 1 from friendships where low = $1 and high = $2 and accepted', pair(a, b));
  return rowCount === 1;
}

export async function isBlocked(db: Queryable, a: string, b: string): Promise<boolean> {
  const { rowCount } = await db.query('select 1 from blocks where (user_id = $1 and blocked_id = $2) or (user_id = $2 and blocked_id = $1)', [a, b]);
  return (rowCount ?? 0) > 0;
}

export const MAX_FRIENDS = 200;

/**
 * Sends a request, or accepts the one the other side already sent. A request to an address stays out of the list of
 * whoever sent it until it is accepted.
 */
export async function requestFriend(db: Queryable, me: string, other: string, byAddress = false): Promise<'requested' | 'accepted' | 'already-friends' | 'too-many-requests'> {
  const [low, high] = pair(me, other);
  const { rows } = await db.query<{ total: number }>('select count(*)::int as total from friendships where low = $1 or high = $1', [me]);
  if (rows[0]!.total >= MAX_FRIENDS) return 'too-many-requests';
  const inserted = await db.query('insert into friendships (low, high, requested_by, by_address) values ($1, $2, $3, $4) on conflict do nothing', [low, high, me, byAddress]);
  if (inserted.rowCount) return 'requested';
  const accepted = await db.query('update friendships set accepted = true where low = $1 and high = $2 and not accepted and requested_by <> $3', [low, high, me]);
  if (accepted.rowCount) return 'accepted';
  // Whoever finds the same person by username knows them now.
  if (!byAddress) await db.query('update friendships set by_address = false where low = $1 and high = $2 and requested_by = $3', [low, high, me]);
  return (await areFriends(db, me, other)) ? 'already-friends' : 'requested';
}

export async function acceptFriend(db: Queryable, me: string, other: string): Promise<boolean> {
  const { rowCount } = await db.query('update friendships set accepted = true where low = $1 and high = $2 and not accepted and requested_by = $3', [...pair(me, other), other]);
  return rowCount === 1;
}

/** Ends a friendship, turns down a request or takes one back. */
export async function removeFriend(db: Queryable, me: string, other: string): Promise<boolean> {
  const { rowCount } = await db.query('delete from friendships where low = $1 and high = $2', pair(me, other));
  return rowCount === 1;
}

export async function block(db: Queryable, me: string, other: string): Promise<void> {
  await db.query('insert into blocks (user_id, blocked_id) values ($1, $2) on conflict do nothing', [me, other]);
  await removeFriend(db, me, other);
}

export async function unblock(db: Queryable, me: string, other: string): Promise<void> {
  await db.query('delete from blocks where user_id = $1 and blocked_id = $2', [me, other]);
}
