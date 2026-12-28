import { z } from 'zod';

const flag = z.enum(['true', 'false']).transform((v) => v === 'true');

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    HOST: z.string().default('127.0.0.1'),
    PORT: z.coerce.number().int().min(0).max(65535).default(3300),
    /** The address people type, without a slash at the end. */
    PUBLIC_URL: z.url().transform((u) => u.replace(/\/+$/, '')),
    /** Other origins that may talk to this server, such as the Vite server during development. */
    EXTRA_ORIGINS: z.string().default('').transform((s) => s.split(',').map((o) => o.trim()).filter(Boolean)),
    DATABASE_URL: z.string().min(1),
    /** Proxies in front of this server whose X-Forwarded-For can be believed. */
    TRUSTED_PROXIES: z.coerce.number().int().min(0).max(5).default(0),
    /** Folder with the built client. Empty: only the API is served. */
    CLIENT_DIR: z.string().default(''),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
    APP_VERSION: z.string().default('dev'),

    GOOGLE_CLIENT_ID: z.string().default(''),
    GOOGLE_CLIENT_SECRET: z.string().default(''),
    GOOGLE_ISSUER: z.url().default('https://accounts.google.com'),

    SMTP_URL: z.string().default(''),
    MAIL_FROM: z.string().default(''),

    /** Shortens every delay of the computer players and the turn timers. Only for automated tests. */
    GAME_SPEED: z.coerce.number().min(1).max(100).default(1),
    /** Lifts the limits on requests. Only for automated tests. */
    RATE_LIMITS: flag.default(true),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== 'production') return;
    if (!env.PUBLIC_URL.startsWith('https://')) ctx.addIssue({ code: 'custom', message: 'PUBLIC_URL must use https in production' });
    if (env.GAME_SPEED !== 1) ctx.addIssue({ code: 'custom', message: 'GAME_SPEED is for tests only' });
    if (!env.RATE_LIMITS) ctx.addIssue({ code: 'custom', message: 'RATE_LIMITS cannot be turned off in production' });
  });

export type Config = ReturnType<typeof readConfig>;

export function readConfig(env: Record<string, string | undefined>) {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    // Names the settings that are wrong, but never prints their values.
    throw new Error(`Invalid configuration: ${parsed.error.issues.map((i) => `${i.path.join('.') || 'settings'}: ${i.message}`).join('; ')}`);
  }
  const c = parsed.data;
  return {
    ...c,
    production: c.NODE_ENV === 'production',
    secure: c.PUBLIC_URL.startsWith('https://'),
    origins: new Set([new URL(c.PUBLIC_URL).origin, ...c.EXTRA_ORIGINS]),
    google: c.GOOGLE_CLIENT_ID && c.GOOGLE_CLIENT_SECRET ? { id: c.GOOGLE_CLIENT_ID, secret: c.GOOGLE_CLIENT_SECRET, issuer: c.GOOGLE_ISSUER } : null,
    mail: c.SMTP_URL && c.MAIL_FROM ? { url: c.SMTP_URL, from: c.MAIL_FROM } : null,
  };
}
