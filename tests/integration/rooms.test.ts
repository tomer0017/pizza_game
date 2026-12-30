import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { activeOf, prepareAll, othersOf, Player, settings, table, testServer, type TestServer } from './helpers.ts';

let server: TestServer;
beforeAll(async () => {
  server = await testServer();
});
afterAll(() => server.close());

describe('a waiting room', () => {
  it('has a code of six digits that others can join by', async () => {
    const [host, guest] = await Promise.all([Player.guest(server, 'מארחת'), Player.guest(server, 'אורח')]);
    const room = await host.request('room:create', { settings: settings() });
    expect(room.code).toMatch(/^\d{6}$/);
    expect(room.status).toBe('lobby');
    // People type codes with spaces and dashes.
    const joined = await guest.request('room:join', { code: `${room.code.slice(0, 3)} - ${room.code.slice(3)}` });
    expect(joined.seats.map((s) => s.name)).toEqual(['מארחת', 'אורח']);
    await host.until(() => host.room!.seats.length === 2);
    // Opening the link again changes nothing.
    await guest.request('room:join', { code: room.code });
    expect(host.room!.seats).toHaveLength(2);
    [host, guest].forEach((p) => p.close());
  });

  it('explains why somebody cannot join', async () => {
    const players = await Promise.all(['א', 'ב', 'ג'].map((n) => Player.guest(server, n)));
    const [a, b, c] = players as [Player, Player, Player];
    expect(await c.ask('room:join', { code: '000000' })).toEqual({ ok: false, error: 'room-not-found' });
    expect(await c.ask('room:join', { code: '12' })).toEqual({ ok: false, error: 'bad-request' });
    const { code } = await a.request('room:create', { settings: settings({ seats: 2 }) });
    await b.request('room:join', { code });
    expect(await c.ask('room:join', { code })).toEqual({ ok: false, error: 'room-full' });
    await a.request('room:start', {});
    expect(await c.ask('room:join', { code })).toEqual({ ok: false, error: 'room-started' });
    const solo = await c.request('room:quick', { settings: settings() });
    await b.request('room:leave', {});
    expect(await b.ask('room:join', { code: solo.code })).toEqual({ ok: false, error: 'room-not-found' });
    players.forEach((p) => p.close());
  });

  it('is run by its host alone', async () => {
    const [host, guest] = await Promise.all([Player.guest(server, 'מארח'), Player.guest(server, 'אורחת')]);
    const { code } = await host.request('room:create', { settings: settings({ seats: 4, fillWithBots: false }) });
    await guest.request('room:join', { code });
    for (const [name, body] of [['room:update', { settings: settings() }], ['room:start', {}], ['room:add-bot', {}], ['room:remove', { id: host.me.id }]] as const) {
      expect(await guest.ask(name, body as never)).toEqual({ ok: false, error: 'not-host' });
    }
    await host.request('room:update', { settings: settings({ edition: 'expanded', turnSeconds: 40, seats: 3 }) });
    await guest.until(() => guest.room!.settings.edition === 'expanded' && guest.room!.settings.turnSeconds === 40);
    await host.request('room:add-bot', {});
    await guest.until(() => guest.room!.seats.length === 3);
    expect(await host.ask('room:add-bot', {})).toEqual({ ok: false, error: 'room-full' });
    // Fewer chairs: the computer gives up its place, people do not.
    await host.request('room:update', { settings: settings({ seats: 2, fillWithBots: false }) });
    await guest.until(() => guest.room!.seats.length === 2);
    expect(guest.room!.seats.every((s) => !s.bot)).toBe(true);
    await host.request('room:remove', { id: guest.me.id });
    await guest.until(() => guest.room === null && guest.notices.some((n) => n.name === 'room:removed'));
    expect(await host.ask('room:start', {})).toEqual({ ok: false, error: 'not-enough-players' });
    expect(await host.ask('room:update', { settings: { ...settings(), seats: 9 } })).toEqual({ ok: false, error: 'bad-request' });
    [host, guest].forEach((p) => p.close());
  });

  it('gives a person the chair of a computer player, and fills up at the start', async () => {
    const [host, guest] = await Promise.all([Player.guest(server, 'א'), Player.guest(server, 'ב')]);
    const { code } = await host.request('room:create', { settings: settings({ seats: 3, botLevel: 'easy' }) });
    await host.request('room:add-bot', {});
    await host.request('room:add-bot', {});
    await guest.request('room:join', { code });
    await host.until(() => host.room!.seats.filter((s) => s.bot).length === 1);
    await host.request('room:start', {});
    await guest.until(() => guest.view);
    expect(guest.view!.players).toHaveLength(3);
    [host, guest].forEach((p) => p.close());
  });

  it('finds a new host when the old one leaves, and closes with the last person', async () => {
    const players = await Promise.all(['א', 'ב', 'ג'].map((n) => Player.guest(server, n)));
    const [a, b, c] = players as [Player, Player, Player];
    const { code } = await a.request('room:create', { settings: settings() });
    await b.request('room:join', { code });
    await a.request('room:leave', {});
    await b.until(() => b.room!.hostId === b.me.id);
    await b.request('room:leave', {});
    expect(await c.ask('room:join', { code })).toEqual({ ok: false, error: 'room-not-found' });
    players.forEach((p) => p.close());
  });

  it('gives two people with the same name different names', async () => {
    const [a, b] = await Promise.all([Player.guest(server, 'דניאל'), Player.guest(server, 'דניאל')]);
    const { code } = await a.request('room:create', { settings: settings() });
    const room = await b.request('room:join', { code });
    expect(room.seats.map((s) => s.name)).toEqual(['דניאל', 'דניאל 2']);
    [a, b].forEach((p) => p.close());
  });

  it('gives everybody a face of their own', async () => {
    // All guests of these tests come with the same face.
    const players = await Promise.all(['א', 'ב', 'ג'].map((n) => Player.guest(server, n)));
    const [a, b, c] = players as [Player, Player, Player];
    const faces = () => a.room!.seats.map((s) => s.avatar);
    const { code } = await a.request('room:create', { settings: settings({ seats: 5 }) });
    await b.request('room:join', { code });
    await a.request('room:add-bot', {});
    await c.request('room:join', { code });
    await a.until(() => a.room!.seats.length === 4);
    expect(new Set(faces()).size).toBe(4);
    // Whoever was here first keeps theirs.
    expect(faces()[0]).toBe('marco');

    // The computer gives way when a person picks its face, and is somebody else from then on.
    const bot = a.room!.seats.find((s) => s.bot)!;
    await b.http('PATCH', '/api/me', { avatar: bot.avatar });
    await a.until(() => a.room!.seats.find((s) => s.id === b.me.id)!.avatar === bot.avatar);
    expect(new Set(faces()).size).toBe(4);
    expect(a.room!.seats.find((s) => s.bot)!.name).not.toBe(bot.name);

    // A person does not: the other one keeps what they had.
    const mine = a.room!.seats.find((s) => s.id === c.me.id)!.avatar;
    await c.http('PATCH', '/api/me', { avatar: bot.avatar, name: 'גימל' });
    await a.until(() => a.room!.seats.some((s) => s.name === 'גימל'));
    expect(a.room!.seats.find((s) => s.id === c.me.id)!.avatar).toBe(mine);

    await a.request('room:start', {});
    await a.until(() => a.view);
    expect(new Set(a.view!.players.map((p) => p.avatar)).size).toBe(5);
    players.forEach((p) => p.close());
  });
});

describe('a running game', () => {
  it('is not lost by accident', async () => {
    const players = await table(server, 2);
    const [a] = players as [Player];
    expect(await a.ask('room:create', { settings: settings() })).toEqual({ ok: false, error: 'already-in-game' });
    expect(await a.ask('room:quick', { settings: settings() })).toEqual({ ok: false, error: 'already-in-game' });
    await a.request('room:quick', { settings: settings(), leaveCurrent: true });
    await a.until(() => a.room?.solo);
    players.forEach((p) => p.close());
  });
});

describe('the quick game', () => {
  const slow = { GAME_SPEED: '10' };

  it('passes the turn when the time is over, and refuses what comes too late', async () => {
    const own = await testServer(slow);
    const players = await table(own, 2, { turnSeconds: 40 });
    const me = activeOf(players);
    const other = othersOf(players)[0]!;
    const { turnEndsAt, now } = me.last!.clock;
    expect(turnEndsAt! - now).toBeGreaterThan(3_900);
    const turn = me.view!.turn.number;
    // Everybody has the same clock.
    expect(other.last!.clock.turnEndsAt).toBe(turnEndsAt);
    await me.act({ type: 'roll' });
    await me.until(() => me.view!.turn.phase !== 'roll');
    expect(me.last!.clock.turnEndsAt).toBe(turnEndsAt);
    await me.until(() => me.view!.turn.number === turn + 1, 'the next turn', 9_000);
    expect(me.view!.turn.player).toBe(other.me.id);
    expect(me.events.some((e) => e.type === 'time-up' && e.player === me.me.id)).toBe(true);
    expect(await me.act({ type: 'end-turn' })).toEqual({ ok: false, error: 'not-your-turn' });
    players.forEach((p) => p.close());
    await own.close();
  }, 30_000);

  it('goes on while a player is away', async () => {
    const own = await testServer(slow);
    const players = await table(own, 2, { turnSeconds: 40 });
    const me = activeOf(players);
    const other = othersOf(players)[0]!;
    me.close();
    await other.until(() => other.view!.turn.player === other.me.id, 'the turn after the absent player', 9_000);
    players.forEach((p) => p.close());
    await own.close();
  }, 30_000);
});

describe('the opening numbers', () => {
  const have = (p: Player, id: string) => {
    const { suppliers, stock } = p.view!.players.find((x) => x.id === id)!;
    return { numbers: Object.values(suppliers).flat().length, gifts: Object.values(stock).reduce((sum, n) => sum + n, 0) };
  };

  it('are chosen by one after the other, and give everybody one ingredient', async () => {
    const players = await table(server, 3, {}, false);
    const me = activeOf(players);
    const [other] = othersOf(players) as [Player];
    expect(me.view!.setup).toMatchObject({ step: 'take', hand: [] });
    expect(me.view!.setup!.open).toHaveLength(6);
    expect(other.view!.setup).toEqual(me.view!.setup);
    expect(await other.act({ type: 'take-number', slot: 0 })).toEqual({ ok: false, error: 'not-your-turn' });
    expect(await me.act({ type: 'roll' })).toEqual({ ok: false, error: 'choose-first' });
    await prepareAll(players);
    expect(me.view!.turn).toMatchObject({ number: 1, phase: 'roll', player: me.me.id });
    for (const p of players) expect(have(me, p.me.id)).toEqual({ numbers: 3, gifts: 1 });
    players.forEach((p) => p.close());
  });

  it('are chosen for whoever takes too long, and survive a restart', async () => {
    let own = await testServer({ GAME_SPEED: '10' });
    const players = await table(own, 2, { turnSeconds: 40 }, false);
    const me = activeOf(players);
    const other = othersOf(players)[0]!;
    await me.act({ type: 'take-number', slot: 2 });
    await Promise.all(players.map((p) => p.until(() => p.view!.setup!.hand.length === 1)));
    const { setup } = me.view!;
    own = await own.restart({ GAME_SPEED: '10' });
    for (const p of players) {
      p.close();
      p.server = own;
      p.view = null;
      await p.connect();
      await p.until(() => p.view);
    }
    expect(other.view!.setup).toEqual(setup);
    await other.until(() => other.view!.turn.player === other.me.id, 'the choice of the other', 9_000);
    expect(other.view!.setup).toMatchObject({ step: 'take', hand: [] });
    expect(have(other, me.me.id)).toEqual({ numbers: 3, gifts: 1 });
    await other.until(() => other.view!.turn.number === 1, 'the first turn', 9_000);
    expect(have(other, other.me.id)).toEqual({ numbers: 3, gifts: 1 });
    players.forEach((p) => p.close());
    await own.close();
  }, 40_000);
});

describe('after a game', () => {
  const finish = async (players: Player[]) => {
    const stop = players.map((p) => p.autoplay());
    await Promise.all(players.map((p) => p.until(() => p.room!.status === 'finished', 'the end', 60_000)));
    await Promise.all(stop.map((s) => s()));
  };

  it('the same people play again in the same room', async () => {
    const players = await table(server, 3);
    const [a, b, c] = players as [Player, Player, Player];
    const { code } = a.room!;
    const game = a.last!.gameId;
    await finish(players);
    await a.request('room:rematch', { again: true });
    await b.request('room:rematch', { again: true });
    await c.until(() => c.room!.seats.filter((s) => s.again).length === 2);
    expect(c.room!.status).toBe('finished');
    await c.request('room:rematch', { again: true });
    await Promise.all(players.map((p) => p.until(() => p.last!.gameId !== game && p.view!.status === 'playing', 'the new game')));
    expect(a.room).toMatchObject({ code, status: 'playing' });
    expect(a.view!.players.every((p) => p.served === null && p.stock)).toBe(true);
    await finish(players);
    players.forEach((p) => p.close());
  }, 90_000);

  it('nobody has to wait for somebody who has gone', async () => {
    const players = await table(server, 3);
    const [a, b, c] = players as [Player, Player, Player];
    await finish(players);
    c.close();
    await a.request('room:rematch', { again: true });
    await b.request('room:rematch', { again: true });
    await a.until(() => a.room!.status === 'playing');
    expect(a.view!.players.map((p) => p.id).toSorted()).toEqual([a.me.id, b.me.id].toSorted());
    players.forEach((p) => p.close());
  }, 70_000);
});

describe('a restart of the server', () => {
  it('brings back running games and waiting rooms', async () => {
    let own = await testServer();
    const players = await table(own, 3, { edition: 'expanded' });
    const stop = players.map((p) => p.autoplay());
    await players[0]!.until(() => players[0]!.view!.turn.round >= 3, 'a few rounds');
    await Promise.all(stop.map((s) => s()));
    const host = await Player.guest(own, 'ממתינה');
    const { code } = await host.request('room:create', { settings: settings() });
    // An answer arrives after everything the server had sent before it, so now everybody has the newest table.
    await Promise.all(players.map((p) => p.request('game:sync', {})));
    const before = players.map((p) => p.view!);
    own = await own.restart({ GAME_SPEED: '10' });
    // Whoever has the turn comes back last, and must not lose it because the others were quicker.
    const last = activeOf(players);
    for (const p of [host, ...othersOf(players), last]) {
      if (p === last) await new Promise((r) => setTimeout(r, 300));
      p.close();
      p.server = own;
      p.view = null;
      await p.connect();
      if (p !== host) await p.until(() => p.view, 'the game after the restart');
    }
    await Promise.all(players.map((p) => p.request('game:sync', {})));
    expect(players.map((p) => p.view)).toEqual(before);
    await host.until(() => host.room?.code === code);
    const again = players.map((p) => p.autoplay());
    await players[0]!.until(() => players[0]!.view!.status === 'finished', 'the end after the restart', 60_000);
    await Promise.all(again.map((s) => s()));
    await own.services.rooms.flushed();
    const { rows } = await own.services.db.query('select status, (select count(*)::int from game_players p where p.game_id = g.id and p.won) as winners from games g');
    expect(rows).toEqual([{ status: 'finished', winners: 1 }]);
    const { rows: users } = await own.services.db.query('select sum(games)::int as games, sum(wins)::int as wins from users');
    expect(users).toEqual([{ games: 3, wins: 1 }]);
    [...players, host].forEach((p) => p.close());
    await own.close();
  }, 80_000);

  it('gives a player with a turn timer enough time to come back', async () => {
    let own = await testServer({ GAME_SPEED: '10' });
    const players = await table(own, 2, { turnSeconds: 40 });
    const turn = players[0]!.view!.turn;
    await new Promise((r) => setTimeout(r, 3_000));
    own = await own.restart();
    for (const p of players) {
      p.close();
      p.server = own;
      p.last = null;
      await p.connect();
      await p.until(() => p.last);
    }
    const { clock, view } = players[1]!.last!;
    expect(view.turn).toEqual(turn);
    expect(clock.turnEndsAt! - clock.now).toBeGreaterThan(1_300);
    players.forEach((p) => p.close());
    await own.close();
  }, 30_000);
});
