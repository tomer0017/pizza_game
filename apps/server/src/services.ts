import type { EmailSignIn } from './auth/email.ts';
import type { GoogleSignIn } from './auth/google.ts';
import type { Config } from './config.ts';
import type { Db } from './db/pool.ts';
import type { Hub } from './hub.ts';
import type { Invites } from './invites.ts';
import type { Limits } from './limits.ts';
import type { Log } from './log.ts';
import type { Rooms } from './rooms/rooms.ts';

/** The parts of the server that others need. Built once, in server.ts. */
export interface Services {
  config: Config;
  log: Log;
  db: Db;
  hub: Hub;
  rooms: Rooms;
  invites: Invites;
  limits: Limits;
  /** Null when this way to sign in is not configured. */
  google: GoogleSignIn | null;
  emails: EmailSignIn | null;
}
