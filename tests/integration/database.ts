import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import type { TestProject } from 'vitest/node';

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const probe = createServer().once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => resolve(port));
    });
  });

/** A real PostgreSQL 16 of its own for every test run, in a temporary folder that disappears afterwards. */
export async function startDatabase() {
  const folder = await mkdtemp(join(tmpdir(), 'dough-test-db-'));
  const port = await freePort();
  const pg = new EmbeddedPostgres({
    databaseDir: folder,
    user: 'test',
    password: 'test',
    port,
    persistent: false,
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    postgresFlags: ['-c', 'fsync=off', '-c', 'max_connections=200', '-c', 'listen_addresses=127.0.0.1'],
    onLog: () => {},
    onError: () => {},
  });
  await pg.initialise();
  await pg.start();
  return {
    url: `postgresql://test:test@127.0.0.1:${port}`,
    async stop() {
      await pg.stop();
      await rm(folder, { recursive: true, force: true });
    },
  };
}

declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

export default async function setup(project: TestProject) {
  const db = await startDatabase();
  project.provide('databaseUrl', db.url);
  return () => db.stop();
}
