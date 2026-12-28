import type { Response } from 'express';
import { SESSION_DAYS } from './sessions.ts';

export function parseCookies(header: string | undefined): Record<string, string> {
  const jar: Record<string, string> = {};
  for (const part of (header ?? '').split(';')) {
    const at = part.indexOf('=');
    if (at < 1) continue;
    try {
      jar[part.slice(0, at).trim()] ??= decodeURIComponent(part.slice(at + 1).trim());
    } catch {
      // Not ours; somebody sent a broken cookie.
    }
  }
  return jar;
}

/** With HTTPS the browser itself enforces that the cookie is secure, belongs to this very host and covers the whole site. */
export const sessionCookieName = (secure: boolean) => (secure ? '__Host-dough' : 'dough');

export const setSessionCookie = (res: Response, secure: boolean, token: string) =>
  res.cookie(sessionCookieName(secure), token, { httpOnly: true, secure, sameSite: 'lax', path: '/', maxAge: SESSION_DAYS * 86_400_000 });

export const clearSessionCookie = (res: Response, secure: boolean) =>
  res.clearCookie(sessionCookieName(secure), { httpOnly: true, secure, sameSite: 'lax', path: '/' });
