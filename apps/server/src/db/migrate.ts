import { MIGRATIONS } from './migrations.ts';
import type { Db } from './pool.ts';
import type { Log } from '../log.ts';

/** Any fixed number; it only has to be the same for every server that shares the database. */
const LOCK = 727_300_110;

export async function migrate(db: Db, log: Log): Promise<void> {
  const client = await db.connect();
  try {
    // Two servers that start at the same moment take turns.
    await client.query('select pg_advisory_lock($1)', [LOCK]);
    await client.query('create table if not exists migrations (id integer primary key, name text not null, applied_at timestamptz not null default now())');
    const { rows } = await client.query<{ id: number }>('select id from migrations');
    const done = new Set(rows.map((r) => r.id));
    for (const m of MIGRATIONS) {
      if (done.has(m.id)) continue;
      await client.query('begin');
      try {
        await client.query(m.sql);
        await client.query('insert into migrations (id, name) values ($1, $2)', [m.id, m.name]);
        await client.query('commit');
      } catch (error) {
        await client.query('rollback');
        throw error;
      }
      log.info({ migration: m.id, name: m.name }, 'migration applied');
    }
  } finally {
    await client.query('select pg_advisory_unlock($1)', [LOCK]).catch(() => {});
    client.release();
  }
}
