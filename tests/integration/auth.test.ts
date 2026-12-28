import { createServer, type Server } from 'node:http';
import { createServer as createTcpServer, type Server as TcpServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { MeResponse } from '@dough/shared';
import { ORIGIN, Player, settings, testServer, type TestServer } from './helpers.ts';

/** A stand-in for Google: the same protocol, with accounts we make up. */
async function fakeGoogle() {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
  const codes = new Map<string, { nonce: string; challenge: string; claims: Record<string, unknown> }>();
  let issuer = '';
  const server: Server = createServer((req, res) => {
    const json = (status: number, body: unknown) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    if (req.url === '/.well-known/openid-configuration') return json(200, { issuer, authorization_endpoint: `${issuer}/auth`, token_endpoint: `${issuer}/token`, jwks_uri: `${issuer}/keys` });
    if (req.url === '/keys') return json(200, { keys: [jwk] });
    if (req.url !== '/token') return json(404, {});
    let body = '';
    req.on('data', (d: Buffer) => (body += d.toString()));
    req.on('end', async () => {
      const form = new URLSearchParams(body);
      const code = codes.get(form.get('code') ?? '');
      codes.delete(form.get('code') ?? '');
      const { createHash } = await import('node:crypto');
      const proof = createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url');
      if (!code || form.get('client_secret') !== 'secret' || proof !== code.challenge) return json(400, { error: 'invalid_grant' });
      const token = await new SignJWT({ nonce: code.nonce, ...code.claims }).setProtectedHeader({ alg: 'RS256', kid: 'k1' }).setIssuer(issuer).setAudience('client').setIssuedAt().setExpirationTime('5m').sign(privateKey);
      json(200, { id_token: token, token_type: 'Bearer' });
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  issuer = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    issuer,
    close: () => new Promise((r) => server.close(r)),
    /** What happens in the browser between our button and our callback address. */
    async visit(p: Player, claims: Record<string, unknown>, change: { state?: string; nonce?: string } = {}): Promise<Response> {
      const start = await p.raw('GET', '/api/auth/google');
      const url = new URL(start.headers.get('location')!);
      expect(url.searchParams.get('code_challenge_method')).toBe('S256');
      expect(url.searchParams.get('redirect_uri')).toBe(`${ORIGIN}/api/auth/google/callback`);
      const code = `code-${codes.size}-${Math.random()}`;
      codes.set(code, { nonce: change.nonce ?? url.searchParams.get('nonce')!, challenge: url.searchParams.get('code_challenge')!, claims });
      return p.raw('GET', `/api/auth/google/callback?code=${encodeURIComponent(code)}&state=${encodeURIComponent(change.state ?? url.searchParams.get('state')!)}`);
    },
  };
}

/** A mail server that keeps what it gets. */
async function fakeMail() {
  const mails: string[] = [];
  const server: TcpServer = createTcpServer((socket) => {
    let data = false;
    let mail = '';
    let rest = '';
    socket.write('220 test\r\n');
    socket.on('error', () => {});
    socket.on('data', (chunk) => {
      rest += chunk.toString();
      for (let at = rest.indexOf('\r\n'); at >= 0; at = rest.indexOf('\r\n')) {
        const line = rest.slice(0, at);
        rest = rest.slice(at + 2);
        if (data) {
          if (line === '.') {
            data = false;
            mails.push(mail);
            mail = '';
            socket.write('250 ok\r\n');
          } else mail += `${line}\n`;
        } else if (/^data/i.test(line)) {
          data = true;
          socket.write('354 go\r\n');
        } else if (/^quit/i.test(line)) socket.end('221 bye\r\n');
        else socket.write('250 ok\r\n');
      }
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return {
    url: `smtp://127.0.0.1:${(server.address() as AddressInfo).port}`,
    mails,
    close: () => new Promise((r) => server.close(r)),
    async link(count: number): Promise<string> {
      for (let i = 0; i < 200 && mails.length < count; i++) await new Promise((r) => setTimeout(r, 10));
      const text = mails.at(-1)!.replaceAll('=\n', '').replaceAll('=3D', '=');
      return /\/login#([\w-]{43})/.exec(text)![1]!;
    },
  };
}

let server: TestServer;
let google: Awaited<ReturnType<typeof fakeGoogle>>;
let mail: Awaited<ReturnType<typeof fakeMail>>;
beforeAll(async () => {
  [google, mail] = await Promise.all([fakeGoogle(), fakeMail()]);
  server = await testServer({ GOOGLE_CLIENT_ID: 'client', GOOGLE_CLIENT_SECRET: 'secret', GOOGLE_ISSUER: google.issuer, SMTP_URL: mail.url, MAIL_FROM: 'Dough District <game@play.test>' });
});
afterAll(async () => {
  await server.close();
  await Promise.all([google.close(), mail.close()]);
});
const me = async (p: Player) => (await p.http<MeResponse>('GET', '/api/me')).user;
const age = (sql: string) => server.services.db.query(sql);

describe('a guest', () => {
  it('needs nothing but a name, and is known again later', async () => {
    const p = await Player.guest(server, '  תומר   כ ', false);
    expect(p.me).toMatchObject({ name: 'תומר כ', guest: true, email: null, games: 0 });
    expect(p.me.username).toMatch(/^[a-z]+-\d+$/);
    // A second visit: the same browser, a new page.
    expect(await me(p)).toEqual(p.me);
    // Asking to become a guest again does not make a second person.
    const again = await p.http<MeResponse>('POST', '/api/guest', { name: 'אחר', avatar: 'rosa', locale: 'he' });
    expect(again.user!.id).toBe(p.me.id);
  });

  it('gets a cookie that scripts and other sites cannot use', async () => {
    const p = new Player(server);
    const response = await p.raw('POST', '/api/guest', { name: 'a', avatar: 'marco', locale: 'en' });
    const [cookie] = response.headers.getSetCookie();
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(cookie).toMatch(/Max-Age=7776000/i);
    const secure = await testServer({ PUBLIC_URL: 'https://play.test' }, server.database);
    const q = await fetch(`${secure.url}/api/guest`, { method: 'POST', headers: { origin: 'https://play.test', 'content-type': 'application/json' }, body: JSON.stringify({ name: 'a', avatar: 'marco', locale: 'en' }) });
    expect(q.headers.getSetCookie()[0]).toMatch(/^__Host-dough=[\w-]{43}; Max-Age=7776000; Path=\/; Expires=[^;]+; HttpOnly; Secure; SameSite=Lax$/);
    await secure.close();
  });

  it('can change name, picture and username', async () => {
    const [p, q] = await Promise.all([Player.guest(server, 'א', false), Player.guest(server, 'ב', false)]);
    const changed = await p.http<MeResponse>('PATCH', '/api/me', { name: 'שפית', avatar: 'rosa', username: 'Chef.Rosa' });
    expect(changed.user).toMatchObject({ name: 'שפית', avatar: 'rosa', username: 'chef.rosa' });
    await expect(q.http('PATCH', '/api/me', { username: 'chef.rosa' })).rejects.toThrow('username-taken');
    for (const bad of [{ name: '' }, { name: '<script>' }, { name: 'x'.repeat(17) }, { name: 'a\u202Eb' }, { avatar: 'nobody' }, { username: 'a b' }, { id: 'x' }, { guest: false }, { wins: 99 }]) {
      await expect(q.http('PATCH', '/api/me', bad), JSON.stringify(bad)).rejects.toThrow('bad-request');
    }
  });
});

describe('a session', () => {
  it('lasts 90 days from the last visit and changes its token once a week', async () => {
    const p = await Player.guest(server, 'ותיק', false);
    const first = p.cookies.get('dough')!;
    await age(`update sessions set rotated_at = now() - interval '8 days', expires_at = now() + interval '82 days' where user_id = '${p.me.id}'`);
    expect(await me(p)).toEqual(p.me);
    const second = p.cookies.get('dough')!;
    expect(second).not.toBe(first);
    const { rows } = await age(`select expires_at > now() + interval '89 days' as renewed from sessions where user_id = '${p.me.id}'`);
    expect(rows).toEqual([{ renewed: true }]);

    // The answer with the new token got lost: the old one still opens the door.
    p.cookies.set('dough', first);
    expect(await me(p)).toEqual(p.me);
    await age(`update sessions set rotated_at = now() - interval '2 minutes' where user_id = '${p.me.id}'`);
    expect(await me(p)).toEqual(p.me);
    const third = p.cookies.get('dough')!;
    expect(third).not.toBe(first);

    // Once the new token has been used, the old one is worthless.
    await age(`update sessions set rotated_at = now() - interval '2 minutes' where user_id = '${p.me.id}'`);
    expect(await me(p)).toEqual(p.me);
    const thief = new Player(server);
    thief.cookies.set('dough', first);
    expect(await me(thief)).toBe(null);
  });

  it('ends when it expires, and with signing out', async () => {
    const [p, q] = await Promise.all([Player.guest(server, 'א'), Player.guest(server, 'ב')]);
    await age(`update sessions set expires_at = now() - interval '1 second' where user_id = '${p.me.id}'`);
    expect(await me(p)).toBe(null);
    p.close();
    await expect(p.connect()).rejects.toThrow('not-signed-in');
    const token = q.cookies.get('dough')!;
    const gone = new Promise((r) => q.socket!.once('disconnect', r));
    await q.http('POST', '/api/logout');
    await gone;
    expect(q.cookies.has('dough')).toBe(false);
    q.cookies.set('dough', token);
    expect(await me(q)).toBe(null);
  });

  it('is stored as a hash only', async () => {
    const p = await Player.guest(server, 'א', false);
    const { rows } = await age(`select * from sessions where user_id = '${p.me.id}'`);
    expect(JSON.stringify(rows)).not.toContain(p.cookies.get('dough'));
  });
});

describe('signing in with Google', () => {
  const daniel = { sub: 'g-1', email: 'Daniel@Example.com', email_verified: true, given_name: 'Daniel' };

  it('keeps what a guest already has, and works from another device', async () => {
    const p = await Player.guest(server, 'דניאל', false);
    const done = await google.visit(p, daniel);
    expect(done.headers.get('location')).toBe('/?signed-in');
    expect(await me(p)).toMatchObject({ id: p.me.id, name: 'דניאל', guest: false, email: 'daniel@example.com' });
    const phone = new Player(server);
    await google.visit(phone, daniel);
    expect((await me(phone))!.id).toBe(p.me.id);
    // A different guest who signs in to this account switches to it.
    const other = await Player.guest(server, 'זמני', false);
    await google.visit(other, daniel);
    expect((await me(other))!.id).toBe(p.me.id);
  });

  it('refuses answers that were not asked for', async () => {
    const p = await Player.guest(server, 'א', false);
    expect((await google.visit(p, { sub: 'g-2' }, { state: 'forged' })).headers.get('location')).toBe('/?sign-in-failed');
    expect((await google.visit(p, { sub: 'g-2' }, { nonce: 'forged' })).headers.get('location')).toBe('/?sign-in-failed');
    expect((await p.raw('GET', '/api/auth/google/callback?code=x&state=y')).headers.get('location')).toBe('/?sign-in-failed');
    expect(await me(p)).toEqual(p.me);
  });

  it('does not believe an address that Google has not verified', async () => {
    const attacker = new Player(server);
    await google.visit(attacker, { sub: 'g-3', email: 'daniel@example.com', email_verified: false, given_name: 'Eve' });
    const user = await me(attacker);
    expect(user).toMatchObject({ name: 'Eve', email: null });
  });
});

describe('signing in by email', () => {
  it('works once per link and shows nobody which addresses exist', async () => {
    const p = await Player.guest(server, 'נועה', false);
    const count = mail.mails.length;
    const known = await p.raw('POST', '/api/auth/email', { email: ' Noa@Example.com ', locale: 'he' });
    expect([known.status, await known.json()]).toEqual([202, { sent: true }]);
    const token = await mail.link(count + 1);
    expect(mail.mails.at(-1)).toMatch(/To: noa@example\.com/i);
    const { user } = await p.http<MeResponse>('POST', '/api/auth/email/verify', { token });
    expect(user).toMatchObject({ id: p.me.id, name: 'נועה', guest: false, email: 'noa@example.com' });
    await expect(p.http('POST', '/api/auth/email/verify', { token })).rejects.toThrow('link-expired');
  });

  it('leads to the same account as Google with the same address', async () => {
    const count = mail.mails.length;
    const p = new Player(server);
    await p.http('POST', '/api/auth/email', { email: 'daniel@example.com', locale: 'en' });
    const { user } = await p.http<MeResponse>('POST', '/api/auth/email/verify', { token: await mail.link(count + 1) });
    expect(user!.name).toBe('דניאל');
  });

  it('does not tie a stranger to an address when they open a link of somebody else', async () => {
    const count = mail.mails.length;
    const attacker = await Player.guest(server, 'תוקף', false);
    await attacker.http('POST', '/api/auth/email', { email: 'evil@example.com', locale: 'he' });
    const token = await mail.link(count + 1);
    const victim = await Player.guest(server, 'קורבן', false);
    const { user } = await victim.http<MeResponse>('POST', '/api/auth/email/verify', { token });
    expect(user!.id).not.toBe(victim.me.id);
    const { rows } = await age(`select guest, email from users where id = '${victim.me.id}'`);
    expect(rows).toEqual([{ guest: true, email: null }]);
  });

  it('sends only a few links to one address, and expired links do not work', async () => {
    const p = await Player.guest(server, 'א', false);
    const count = mail.mails.length;
    for (let i = 0; i < 6; i++) await p.http('POST', '/api/auth/email', { email: 'many@example.com', locale: 'he' });
    const token = await mail.link(count + 3);
    await new Promise((r) => setTimeout(r, 100));
    expect(mail.mails.length).toBe(count + 3);
    await age(`update magic_links set expires_at = now() - interval '1 second' where email = 'many@example.com'`);
    await expect(p.http('POST', '/api/auth/email/verify', { token })).rejects.toThrow('link-expired');
  });
});

describe('a server without outside accounts', () => {
  it('does not offer them', async () => {
    const plain = await testServer();
    const p = await Player.guest(plain, 'א', false);
    expect((await p.http<MeResponse>('GET', '/api/me')).signIn).toEqual({ google: false, email: false });
    await expect(p.http('GET', '/api/auth/google')).rejects.toThrow('unavailable');
    await expect(p.http('POST', '/api/auth/email', { email: 'a@b.co', locale: 'he' })).rejects.toThrow('unavailable');
    await plain.close();
  });
});

describe('coming back', () => {
  it('leads straight to the running game', async () => {
    const p = await Player.guest(server, 'חוזר');
    await p.request('room:quick', { settings: settings() });
    await p.until(() => p.view);
    p.close();
    p.view = p.room = null;
    await p.connect();
    await p.until(() => p.room?.status === 'playing' && p.view);
    p.close();
  });
});
