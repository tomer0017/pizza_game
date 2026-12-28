import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { activeOf, ORIGIN, Player, settings, table, testServer, type TestServer } from './helpers.ts';

let server: TestServer;
/** The same server with the limits that production has. */
let strict: TestServer;
beforeAll(async () => {
  [server, strict] = await Promise.all([testServer(), testServer({ RATE_LIMITS: 'true' })]);
});
afterAll(() => Promise.all([server.close(), strict.close()]));

describe('requests from other sites', () => {
  it('are refused over HTTP', async () => {
    const p = await Player.guest(server, 'א', false);
    for (const origin of ['https://evil.example', 'null', `${ORIGIN}.evil.example`]) {
      const response = await p.raw('PATCH', '/api/me', { name: 'hacked' }, { origin });
      expect(response.status, origin).toBe(403);
      expect(response.headers.get('access-control-allow-origin')).toBe(null);
    }
    const without = await fetch(`${server.url}/api/logout`, { method: 'POST', headers: { cookie: p.cookieHeader() } });
    expect(without.status).toBe(403);
  });

  it('are refused over the live connection', async () => {
    const p = await Player.guest(server, 'א', false);
    await expect(p.connect({ origin: 'https://evil.example' })).rejects.toThrow();
    const nobody = new Player(server);
    await expect(nobody.connect()).rejects.toThrow('not-signed-in');
    nobody.cookies.set('dough', 'x'.repeat(43));
    await expect(nobody.connect()).rejects.toThrow('not-signed-in');
  });
});

describe('answers', () => {
  it('carry protective headers and no details about the server', async () => {
    const response = await fetch(`${server.url}/api/me`);
    const h = response.headers;
    expect(h.get('content-security-policy')).toContain("script-src 'self'");
    expect(h.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(h.get('content-security-policy')).not.toMatch(/script-src[^;]*unsafe/);
    expect(h.get('x-content-type-options')).toBe('nosniff');
    expect(h.get('x-powered-by')).toBe(null);
    expect(h.get('cache-control')).toBe('no-store');
    const broken = await fetch(`${server.url}/api/guest`, { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' }, body: '{"name":' });
    expect([broken.status, await broken.json()]).toEqual([400, { error: 'bad-request' }]);
    const large = await fetch(`${server.url}/api/guest`, { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify({ name: 'x'.repeat(20_000) }) });
    expect(large.status).toBe(413);
  });
});

describe('strange messages', () => {
  it('neither work nor disturb the game', async () => {
    const players = await table(server, 2);
    const me = activeOf(players);
    const send = (name: string, body: unknown) => me.ask(name as 'game:sync', body as never);
    const gameId = me.last!.gameId;
    const bad: [string, unknown][] = [
      ['game:action', null],
      ['game:action', 'roll'],
      ['game:action', { gameId, actionId: 'x', action: { type: 'roll' } }],
      ['game:action', { gameId, actionId: 'long-enough', action: { type: 'roll', player: 'someone-else' } }],
      ['game:action', { gameId, actionId: 'long-enough', action: { type: 'play', card: 'x', picks: { __proto__: null, constructor: 1 } } }],
      ['game:action', { gameId, actionId: 'long-enough', action: { type: 'add', ingredient: 'gold' } }],
      ['room:update', { settings: { ...settings(), coins: 100 } }],
      ['room:join', { code: { $gt: '' } }],
      ['friend:invite', { userId: "' or 1=1 --" }],
    ];
    for (const [name, body] of bad) expect(await send(name, body), `${name} ${JSON.stringify(body)}`).toEqual({ ok: false, error: 'bad-request' });
    expect(await me.ask('game:action', { gameId: '00000000-0000-4000-8000-000000000000', actionId: 'long-enough', action: { type: 'roll' } })).toEqual({ ok: false, error: 'no-game' });
    (me.socket as unknown as { emit(name: string, body: unknown): void }).emit('no-such-event', { a: 1 });
    (me.socket as unknown as { emit(name: string, body: unknown, reply: unknown): void }).emit('game:sync', {}, 'not a function');
    expect(await me.act({ type: 'roll' })).toMatchObject({ ok: true });
    players.forEach((p) => p.close());
  });

  it('cannot reach a game of other people', async () => {
    const players = await table(server, 2);
    const stranger = await Player.guest(server, 'זר');
    const { gameId } = players[0]!.last!;
    expect(await stranger.ask('game:action', { gameId, actionId: 'long-enough', action: { type: 'roll' } })).toEqual({ ok: false, error: 'no-game' });
    await stranger.request('game:sync', {});
    expect(stranger.view).toBe(null);
    expect(stranger.room).toBe(null);
    [...players, stranger].forEach((p) => p.close());
  });

  it('text in names stays text', async () => {
    await expect(Player.guest(server, "Robert'); drop table users;--")).rejects.toThrow('bad-request');
    const p = await Player.guest(server, "O'Brien");
    expect(p.me.name).toBe("O'Brien");
    await expect(p.http('POST', '/api/friends', { query: "x' or '1'='1" })).rejects.toThrow('bad-request');
    p.close();
  });
});

describe('too many requests', () => {
  it('make guessing room codes useless', async () => {
    const p = await Player.guest(strict, 'מנחש');
    const replies = [];
    for (let i = 0; i < 20; i++) replies.push(await p.ask('room:join', { code: String(100_000 + i) }));
    expect(replies.slice(0, 12).every((r) => !r.ok && r.error === 'room-not-found')).toBe(true);
    expect(replies.slice(12).every((r) => !r.ok && r.error === 'too-many-requests')).toBe(true);
    p.close();
  });

  it('end a connection that floods the server', async () => {
    const p = await Player.guest(strict, 'מציף');
    const gone = new Promise((r) => p.socket!.once('disconnect', r));
    for (let i = 0; i < 400; i++) p.socket!.emit('game:sync', {}, () => {});
    await gone;
    p.close();
  });

  it('stop mass registration and searching for people', async () => {
    let refused = 0;
    for (let i = 0; i < 40; i++) {
      const response = await fetch(`${strict.url}/api/guest`, { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify({ name: 'bot', avatar: 'marco', locale: 'en' }) });
      if (response.status === 429) refused++;
    }
    expect(refused).toBeGreaterThan(5);
  });
});

describe('a configuration for production', () => {
  it('refuses unsafe settings without printing secrets', async () => {
    const { readConfig } = await import('../../apps/server/src/config.ts');
    const base = { NODE_ENV: 'production', PUBLIC_URL: 'https://play.test', DATABASE_URL: 'postgresql://u:hunter2@localhost/x' };
    expect(readConfig(base)).toMatchObject({ production: true, secure: true });
    for (const bad of [{ PUBLIC_URL: 'http://play.test' }, { GAME_SPEED: '100' }, { RATE_LIMITS: 'false' }, { DATABASE_URL: '' }]) {
      expect(() => readConfig({ ...base, ...bad })).toThrow(/Invalid configuration/);
    }
    try {
      readConfig({ ...base, PORT: 'nine' });
      expect.unreachable();
    } catch (error) {
      expect(String(error)).toContain('PORT');
      expect(String(error)).not.toContain('hunter2');
    }
  });
});
