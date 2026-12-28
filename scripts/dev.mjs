// Starts everything needed for development: a private PostgreSQL in .pgdata, the server and the client.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import EmbeddedPostgres from 'embedded-postgres';

const PORT = 5455;
const pg = new EmbeddedPostgres({ databaseDir: '.pgdata', user: 'dough', password: 'dough', port: PORT, persistent: true, onLog: () => {}, onError: console.error, initdbFlags: ['--encoding=UTF8', '--locale=C'], postgresFlags: ['-c', 'listen_addresses=127.0.0.1'] });
const fresh = !existsSync('.pgdata/PG_VERSION');
if (fresh) await pg.initialise();
await pg.start();
if (fresh) await pg.createDatabase('dough');

const env = {
  PUBLIC_URL: 'http://localhost:5173',
  // Lets a phone in the same network open the game: DEV_HOST=192.168.1.20 npm run dev
  EXTRA_ORIGINS: process.env.DEV_HOST ? `http://${process.env.DEV_HOST}:5173` : '',
  DATABASE_URL: `postgresql://dough:dough@127.0.0.1:${PORT}/dough`,
  RATE_LIMITS: 'false',
  ...process.env,
};
const children = [
  spawn('npm', ['run', 'dev', '-w', '@dough/server'], { stdio: 'inherit', env }),
  spawn('npm', ['run', 'dev', '-w', '@dough/client', '--', ...(process.env.DEV_HOST ? ['--host'] : [])], { stdio: 'inherit', env }),
];
let stopping = false;
const stop = async () => {
  if (stopping) return;
  stopping = true;
  for (const c of children) c.kill('SIGTERM');
  await pg.stop();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
for (const c of children) c.on('exit', stop);
