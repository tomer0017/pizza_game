import { createServer } from 'node:http';
import { join } from 'node:path';
import { readConfig } from '../../apps/server/src/config.ts';
import { createLog } from '../../apps/server/src/log.ts';
import { startServer, type RunningServer } from '../../apps/server/src/server.ts';
import { createDatabase, freePort, startDatabase } from '../support/database.ts';
import { fakeGoogle } from '../support/google.ts';
import { fakeMail } from '../support/mail.ts';
import { deal, prepare, type Wish } from './prepare.ts';

/**
 * Runs real servers for the browser tests, each with a database of its own and with the built client. The tests give
 * their orders on a second port, so the servers themselves have no doors that production does not have.
 */
const CONTROL_PORT = Number(process.env.E2E_PORT ?? 3499);

interface Running {
  server: RunningServer;
  env: Record<string, string>;
  database: string;
}

const [db, google, mail] = await Promise.all([startDatabase(), fakeGoogle(), fakeMail()]);
const servers = new Map<string, Running>();

async function start(url: string, env: Record<string, string>, database: string): Promise<void> {
  const config = readConfig({
    NODE_ENV: 'test', HOST: '127.0.0.1', PORT: new URL(url).port, PUBLIC_URL: url, DATABASE_URL: database, RATE_LIMITS: 'false', LOG_LEVEL: 'error',
    CLIENT_DIR: join(import.meta.dirname, '../../apps/client/dist'), ...google.env, ...mail.env, ...env,
  });
  servers.set(url, { server: await startServer(config, createLog('error')), env, database });
}

/** The table as the server knows it; tests compare it with what the browsers show. */
function truth(at: Running, code: string) {
  const room = at.server.services.rooms.find(code)!;
  const { state, rules, id } = room.game!;
  return { gameId: id, seats: room.seats, status: room.status, state, settings: room.settings, ingredients: rules.ingredients.map((i) => i.id) };
}

interface Order {
  url: string;
  env?: Record<string, string>;
  code: string;
  userId: string;
  wish: Wish;
  sql: string;
  values: unknown[];
  address: string;
}
const orders: Record<string, (body: Order) => Promise<unknown> | unknown> = {
  '/start': async ({ env = {} }) => {
    const url = `http://127.0.0.1:${await freePort()}`;
    await start(url, env, await createDatabase(db.url));
    return { url };
  },
  '/stop': async ({ url }) => {
    await servers.get(url)?.server.close();
    servers.delete(url);
  },
  /** What a deployment does: the process ends and a new one starts with the same database. */
  '/restart': async ({ url }) => {
    const { server, env, database } = servers.get(url)!;
    await server.close();
    await start(url, env, database);
  },
  '/prepare': ({ url, code, userId, wish }) => prepare(servers.get(url)!.server.services.rooms, code, userId, wish).turn,
  '/deal': ({ url, code }) => deal(servers.get(url)!.server.services.rooms, code),
  '/room-of': ({ url, userId }) => ({ code: servers.get(url)!.server.services.rooms.roomOf(userId)?.code ?? null }),
  '/truth': ({ url, code }) => truth(servers.get(url)!, code),
  '/sql': async ({ url, sql, values }) => (await servers.get(url)!.server.services.db.query(sql, values)).rows,
  '/mail': async ({ address }) => ({ token: await mail.linkTo(address) }),
};

createServer((req, res) => {
  let text = '';
  req.on('data', (d: Buffer) => (text += d.toString()));
  req.on('end', async () => {
    const order = orders[req.url!];
    try {
      const answer = order ? await order(JSON.parse(text || '{}')) : { ready: true };
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(answer ?? null));
    } catch (error) {
      res.writeHead(500).end(String((error as Error).stack));
    }
  });
}).listen(CONTROL_PORT, '127.0.0.1');

const end = async () => {
  await Promise.all([...servers.values()].map((s) => s.server.close().catch(() => {})));
  await Promise.all([google.close(), mail.close(), db.stop()]);
  process.exit(0);
};
process.once('SIGTERM', () => void end());
process.once('SIGINT', () => void end());
