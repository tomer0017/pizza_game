import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { EmailSignIn } from './auth/email.ts';
import { GoogleSignIn } from './auth/google.ts';
import { forgetExpired } from './auth/sessions.ts';
import type { Config } from './config.ts';
import { GameStore } from './db/games.ts';
import { migrate } from './db/migrate.ts';
import { createPool } from './db/pool.ts';
import { forgetOldGuests } from './db/users.ts';
import { createApp } from './http/app.ts';
import { Hub } from './hub.ts';
import { Invites } from './invites.ts';
import { Limits } from './limits.ts';
import type { Log } from './log.ts';
import { attachRealtime } from './realtime.ts';
import { Rooms } from './rooms/rooms.ts';
import type { Services } from './services.ts';

export interface RunningServer {
  port: number;
  services: Services;
  /** Says goodbye to the players and writes every running game to the database. */
  close(): Promise<void>;
}

export async function startServer(config: Config, log: Log): Promise<RunningServer> {
  const db = createPool(config.DATABASE_URL, log);
  await migrate(db, log);
  const store = new GameStore(db);
  const hub = new Hub();
  const limits = new Limits(config.RATE_LIMITS);
  const rooms = new Rooms({ store, hub, log, speed: config.GAME_SPEED });
  const services: Services = {
    config,
    log,
    db,
    hub,
    rooms,
    invites: new Invites(hub),
    limits,
    google: config.google && new GoogleSignIn(config.google, `${config.PUBLIC_URL}/api/auth/google/callback`),
    emails: config.mail && new EmailSignIn(db, config.mail, config.PUBLIC_URL),
  };
  await rooms.restore();

  const http = createServer(createApp(services));
  // Slow senders must not hold connections forever; nginx in front keeps its own connections open longer than this.
  http.headersTimeout = 20_000;
  http.requestTimeout = 30_000;
  http.keepAliveTimeout = 75_000;
  const io = attachRealtime(http, services);

  const tidy = async () => {
    try {
      await forgetExpired(db);
      await store.tidy();
      const guests = await forgetOldGuests(db, 90);
      if (guests) log.info({ guests }, 'forgot guests who stayed away for 90 days');
    } catch (err) {
      log.error({ err }, 'tidying the database failed');
    }
  };
  const daily = setInterval(() => void tidy(), 24 * 3_600_000).unref();
  void tidy();

  await new Promise<void>((resolve, reject) => {
    http.once('error', reject);
    http.listen(config.PORT, config.HOST, resolve);
  });
  const { port } = http.address() as AddressInfo;
  log.info({ port, version: config.APP_VERSION, google: services.google !== null, email: services.emails !== null }, 'server is ready');

  return {
    port,
    services,
    async close() {
      clearInterval(daily);
      // The games are frozen first, so that closing the connections does not count as leaving.
      await rooms.stop();
      await io.close();
      limits.stop();
      await db.end();
    },
  };
}
