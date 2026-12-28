import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Player, settings, testServer, type TestServer } from './helpers.ts';

let server: TestServer;
beforeAll(async () => {
  server = await testServer();
});
afterAll(() => server.close());

async function friends(...names: string[]): Promise<Player[]> {
  const players = await Promise.all(names.map((n) => Player.guest(server, n)));
  const [first, ...rest] = players as [Player, ...Player[]];
  for (const p of rest) {
    await first.http('POST', '/api/friends', { query: p.me.username });
    await p.http('POST', `/api/friends/${first.me.id}/accept`);
  }
  return players;
}

describe('friends', () => {
  it('ask, accept and see each other come and go', async () => {
    const [a, b] = (await Promise.all([Player.guest(server, 'תומר'), Player.guest(server, 'דניאל')])) as [Player, Player];
    await a.http('POST', '/api/friends', { query: b.me.username.toUpperCase() });
    await b.until(() => b.notices.some((n) => n.name === 'friends:changed'));
    expect((await b.friends()).incoming).toMatchObject([{ id: a.me.id, name: 'תומר', status: 'offline' }]);
    expect((await a.friends()).outgoing).toMatchObject([{ id: b.me.id, status: 'offline' }]);
    await b.http('POST', `/api/friends/${a.me.id}/accept`);
    expect((await a.friends()).friends).toMatchObject([{ id: b.me.id, status: 'online' }]);
    await b.request('room:quick', { settings: settings() });
    await a.until(() => a.notices.some((n) => n.name === 'friend:presence' && (n.data as { status: string }).status === 'playing'));
    b.close();
    await a.until(() => a.notices.some((n) => n.name === 'friend:presence' && (n.data as { status: string }).status === 'offline'));
    expect((await a.friends()).friends).toMatchObject([{ status: 'offline' }]);
    expect(JSON.stringify(await a.friends())).not.toContain('email');
    a.close();
  });

  it('become friends at once when both ask', async () => {
    const [a, b] = (await Promise.all([Player.guest(server, 'א'), Player.guest(server, 'ב')])) as [Player, Player];
    await a.http('POST', '/api/friends', { query: b.me.username });
    expect(await b.http('POST', '/api/friends', { query: a.me.username })).toEqual({ result: 'accepted' });
    await expect(a.http('POST', '/api/friends', { query: b.me.username })).rejects.toThrow('already-friends');
    [a, b].forEach((p) => p.close());
  });

  it('nobody can accept for somebody else', async () => {
    const [a, b, c] = (await Promise.all(['א', 'ב', 'ג'].map((n) => Player.guest(server, n)))) as [Player, Player, Player];
    await a.http('POST', '/api/friends', { query: b.me.username });
    await expect(a.http('POST', `/api/friends/${b.me.id}/accept`)).rejects.toThrow('user-not-found');
    await expect(c.http('POST', `/api/friends/${a.me.id}/accept`)).rejects.toThrow('user-not-found');
    expect((await a.friends()).friends).toEqual([]);
    [a, b, c].forEach((p) => p.close());
  });

  it('can be refused, removed and blocked', async () => {
    const [a, b] = (await friends('א', 'ב')) as [Player, Player];
    expect((await a.http<{ friends: unknown[] }>('DELETE', `/api/friends/${b.me.id}`)).friends).toEqual([]);
    expect((await b.friends()).friends).toEqual([]);
    await a.http('POST', '/api/friends', { query: b.me.username });
    await b.http('PUT', `/api/blocks/${a.me.id}`);
    expect(await b.friends()).toMatchObject({ incoming: [], blocked: [{ id: a.me.id }] });
    // To the blocked person it looks as if the player did not exist.
    await expect(a.http('POST', '/api/friends', { query: b.me.username })).rejects.toThrow('user-not-found');
    await b.http('DELETE', `/api/blocks/${a.me.id}`);
    await a.http('POST', '/api/friends', { query: b.me.username });
    expect((await b.friends()).incoming).toHaveLength(1);
    [a, b].forEach((p) => p.close());
  });

  it('found by address: nothing tells whether it has an account', async () => {
    const [a, b] = (await Promise.all([Player.guest(server, 'א'), Player.guest(server, 'ב')])) as [Player, Player];
    await server.services.db.query(`update users set email = 'b@example.com', guest = false where id = $1`, [b.me.id]);
    const before = await a.friends();
    expect(await a.http('POST', '/api/friends', { query: 'nobody@example.com' })).toEqual({ result: 'maybe' });
    expect(await a.http('POST', '/api/friends', { query: 'B@example.com' })).toEqual({ result: 'maybe' });
    await b.until(() => b.notices.some((n) => n.name === 'friends:changed'));
    expect((await b.friends()).incoming).toMatchObject([{ id: a.me.id }]);
    // Neither the own list nor a message gives the person behind the address away.
    expect(await a.friends()).toEqual(before);
    expect(a.notices).toEqual([]);
    await b.http('POST', `/api/friends/${a.me.id}/accept`);
    await a.until(() => a.notices.some((n) => n.name === 'friends:changed'));
    expect((await a.friends()).friends).toMatchObject([{ id: b.me.id }]);
    [a, b].forEach((p) => p.close());
  });

  it('found by address and later by username: then the request is in the list', async () => {
    const [a, b] = (await Promise.all([Player.guest(server, 'א'), Player.guest(server, 'ב')])) as [Player, Player];
    await server.services.db.query(`update users set email = 'c@example.com', guest = false where id = $1`, [b.me.id]);
    await a.http('POST', '/api/friends', { query: 'c@example.com' });
    expect((await a.friends()).outgoing).toEqual([]);
    expect(await a.http('POST', '/api/friends', { query: b.me.username })).toEqual({ result: 'requested' });
    expect((await a.friends()).outgoing).toMatchObject([{ id: b.me.id }]);
    expect((await b.friends()).incoming).toHaveLength(1);
    [a, b].forEach((p) => p.close());
  });
});

describe('an invitation', () => {
  it('leads into the same room without a code', async () => {
    const [tomer, daniel] = (await friends('תומר', 'דניאל')) as [Player, Player];
    // No room yet: one is made for the occasion.
    const room = await tomer.request('friend:invite', { userId: daniel.me.id });
    await daniel.until(() => daniel.invites.length);
    expect(daniel.invites[0]).toMatchObject({ from: { name: 'תומר' }, code: room.code });
    expect(await tomer.ask('friend:invite', { userId: daniel.me.id })).toEqual({ ok: false, error: 'already-invited' });
    const joined = await daniel.request('room:join', { code: daniel.invites[0]!.code });
    expect(joined.seats.map((s) => s.name)).toEqual(['תומר', 'דניאל']);
    await daniel.until(() => daniel.notices.some((n) => n.name === 'friend:invite-closed' && (n.data as { reason: string }).reason === 'accepted'));
    [tomer, daniel].forEach((p) => p.close());
  });

  it('can be declined, and uses the waiting room that is already open', async () => {
    const [a, b] = (await friends('א', 'ב')) as [Player, Player];
    const mine = await a.request('room:create', { settings: settings({ seats: 3 }) });
    expect((await a.request('friend:invite', { userId: b.me.id })).code).toBe(mine.code);
    await b.until(() => b.invites.length);
    await b.request('friend:decline', { inviteId: b.invites[0]!.id });
    await a.until(() => a.notices.some((n) => n.name === 'friend:invite-closed' && (n.data as { reason: string }).reason === 'declined'));
    await a.request('friend:invite', { userId: b.me.id });
    // The room closes: the invitation disappears by itself.
    await a.request('room:leave', {});
    await b.until(() => b.notices.some((n) => (n.data as { reason?: string })?.reason === 'room-closed'));
    [a, b].forEach((p) => p.close());
  });

  it('is only for friends who are there and free', async () => {
    const [a, b, c] = (await friends('א', 'ב', 'ג')) as [Player, Player, Player];
    const stranger = await Player.guest(server, 'זר');
    expect(await stranger.ask('friend:invite', { userId: a.me.id })).toEqual({ ok: false, error: 'not-friends' });
    b.close();
    await a.until(() => a.notices.some((n) => n.name === 'friend:presence' && (n.data as { id: string; status: string }).id === b.me.id && (n.data as { status: string }).status === 'offline'));
    expect(await a.ask('friend:invite', { userId: b.me.id })).toEqual({ ok: false, error: 'friend-offline' });
    await c.request('room:quick', { settings: settings() });
    expect(await a.ask('friend:invite', { userId: c.me.id })).toEqual({ ok: false, error: 'friend-busy' });
    [a, c, stranger].forEach((p) => p.close());
  });
});
