import { pino, type Logger } from 'pino';

export type Log = Logger;

export const createLog = (level: string): Log =>
  pino({
    level,
    base: undefined,
    timestamp: pino.stdTimeFunctions.isoTime,
    // A last line of defence; nothing of this kind is logged on purpose.
    redact: { paths: ['*.cookie', '*.authorization', '*.token', '*.email', '*.password', 'req.headers'], censor: '[hidden]' },
  });
