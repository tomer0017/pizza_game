import { readConfig } from './config.ts';
import { createLog } from './log.ts';
import { startServer } from './server.ts';

const config = readConfig(process.env);
const log = createLog(config.LOG_LEVEL);

const server = await startServer(config, log).catch((err: unknown) => {
  log.fatal({ err }, 'the server could not start');
  process.exit(1);
});

let closing = false;
const shutDown = (signal: string) => {
  if (closing) return;
  closing = true;
  log.info({ signal }, 'shutting down');
  // Should something hang, the process manager must not have to wait for long.
  setTimeout(() => process.exit(1), 10_000).unref();
  server.close().then(
    () => process.exit(0),
    (err: unknown) => {
      log.error({ err }, 'shutting down failed');
      process.exit(1);
    },
  );
};
process.on('SIGTERM', () => shutDown('SIGTERM'));
process.on('SIGINT', () => shutDown('SIGINT'));
process.on('unhandledRejection', (err) => log.error({ err }, 'unhandled rejection'));
process.on('uncaughtException', (err) => {
  log.fatal({ err }, 'uncaught exception');
  shutDown('uncaughtException');
});
