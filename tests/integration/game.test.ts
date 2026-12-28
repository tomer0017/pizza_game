import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { recipeOf, type GameEvent, type GameView, type Stock } from '@dough/game-engine';
import { activeOf, othersOf, Player, settings, table, testServer, type TestServer } from './helpers.ts';

let server: TestServer;
beforeAll(async () => {
  server = await testServer();
});
afterAll(() => server.close());

/** What everybody at the table can see, so it has to be the same in every view. */
const shared = (v: GameView) => ({
  seq: v.seq,
  turn: v.turn,
  central: v.central,
  market: v.market,
  bank: v.bank,
  draft: v.draft,
  trade: v.trade,
  players: v.players.map(({ id, coins, stock, suppliers, order, closed, cards }) => ({ id, coins, stock, suppliers, order, closed, cards })),
});
const open = (e: GameEvent) => {
  const { card: _c, offered: _o, ...rest } = e as GameEvent & { card?: string; offered?: unknown };
  return e.type === 'card-played' ? e : rest;
};

describe('a real game between people', () => {
  for (const [people, edition] of [[2, 'classic'], [3, 'expanded'], [4, 'classic'], [5, 'expanded']] as const) {
    it(`runs to victory with ${people} players (${edition})`, async () => {
      const players = await table(server, people, { edition });
      const stop = players.map((p) => p.autoplay());
      await Promise.all(players.map((p) => p.until(() => p.view!.status === 'finished' && p.room!.status === 'finished', 'the end', 60_000)));
      await Promise.all(stop.map((s) => s()));
      const [first] = players as [Player];
      const winner = first.view!.players.find((p) => p.id === first.view!.winner)!;
      expect(winner.score).toBe(10);
      expect(first.view!.players.filter((p) => p.score === 10)).toHaveLength(1);
      for (const p of players) {
        // Everybody saw the same game, move by move.
        expect(shared(p.view!)).toEqual(shared(first.view!));
        expect(p.events.map(open)).toEqual(first.events.map(open));
        const seqs = p.updates.filter((u) => !u.sync).map((u) => u.view.seq);
        expect(seqs).toEqual(seqs.map((_, i) => seqs[0]! + i));
        // The end reveals the customers and the numbers behind the game.
        expect(p.view!.players.every((x) => x.served!.length === x.score && x.stats)).toBe(true);
      }
      players.forEach((p) => p.close());
    }, 70_000);
  }

  it('mixes people and computer players', async () => {
    const players = await table(server, 2, { seats: 5, fillWithBots: true, botLevel: 'hard' });
    expect(players[0]!.view!.players.filter((p) => p.bot === 'hard')).toHaveLength(3);
    const stop = players.map((p) => p.autoplay());
    await Promise.all(players.map((p) => p.until(() => p.view!.status === 'finished', 'the end', 60_000)));
    await Promise.all(stop.map((s) => s()));
    expect(players[1]!.view!.winner).toBe(players[0]!.view!.winner);
    players.forEach((p) => p.close());
  }, 70_000);
});

describe('against the computer', () => {
  it('starts at once and lets the computer players take their turns', async () => {
    const p = await Player.guest(server, 'סולו');
    const room = await p.request('room:quick', { settings: settings({ seats: 4 }) });
    expect(room).toMatchObject({ solo: true, status: 'playing' });
    await p.until(() => p.view?.turn.player === p.me.id, 'my turn');
    expect(p.view!.players.map((x) => x.bot).filter(Boolean)).toHaveLength(3);
    const stop = p.autoplay();
    await p.until(() => p.view!.status === 'finished', 'the end', 60_000);
    await stop();
    p.close();
  }, 70_000);
});

describe('requests of a player', () => {
  it('are carried out once, however often they arrive', async () => {
    const players = await table(server, 2);
    const me = activeOf(players);
    const { seq } = me.view!;
    const [a, b, c] = await Promise.all([me.act({ type: 'roll' }, 'same-action'), me.act({ type: 'roll' }, 'same-action'), me.act({ type: 'roll' }, 'same-action')]);
    expect(a).toEqual({ ok: true, data: { seq: seq + 1 } });
    expect(b).toEqual(a);
    expect(c).toEqual(a);
    await me.until(() => me.view!.seq === seq + 1);
    expect(me.events.filter((e) => e.type === 'dice-rolled')).toHaveLength(1);
    players.forEach((p) => p.close());
  });

  it('are refused out of turn, and nobody notices', async () => {
    const players = await table(server, 3);
    const [other] = othersOf(players) as [Player];
    const { seq } = other.view!;
    for (const action of [{ type: 'roll' }, { type: 'end-turn' }, { type: 'serve' }, { type: 'buy-card' }] as const) {
      expect(await other.act(action)).toEqual({ ok: false, error: 'not-your-turn' });
    }
    expect(activeOf(players).view!.seq).toBe(seq);
    players.forEach((p) => p.close());
  });

  it('that arrive together are put in one order', async () => {
    const players = await table(server, 5, { edition: 'expanded' });
    const before = players[0]!.view!.seq;
    const replies = await Promise.all(players.flatMap((p) => [p.act({ type: 'roll' }), p.act({ type: 'roll' })]));
    expect(replies.filter((r) => r.ok)).toHaveLength(1);
    await Promise.all(players.map((p) => p.until(() => p.view!.seq === before + 1)));
    players.forEach((p) => p.close());
  });

  it('cannot invent ingredients or coins', async () => {
    const players = await table(server, 2);
    const me = activeOf(players);
    await me.act({ type: 'roll' });
    await me.until(() => me.view!.turn.phase !== 'roll');
    if (me.view!.turn.phase === 'seven') await me.act({ type: 'seven', take: 'coins' });
    const cheat = async (action: unknown) => (await me.act(action as never)) as { ok: boolean; error?: string };
    expect(await cheat({ type: 'exchange', give: 'olive', get: 'dough' })).toMatchObject({ ok: false });
    expect(await cheat({ type: 'offer', to: othersOf(players)[0]!.me.id, give: { olive: 5 }, get: { dough: 1 } })).toMatchObject({ ok: false });
    expect(await cheat({ type: 'offer', to: othersOf(players)[0]!.me.id, give: { dough: -5 }, get: { cheese: 1 } })).toEqual({ ok: false, error: 'bad-request' });
    expect(await cheat({ type: 'offer', to: othersOf(players)[0]!.me.id, give: { dough: 0.5 }, get: { cheese: 1 } })).toEqual({ ok: false, error: 'bad-request' });
    expect(await cheat({ type: 'add-coins', amount: 100 })).toEqual({ ok: false, error: 'bad-request' });
    expect(await cheat({ type: 'roll', dice: [6, 6] })).toEqual({ ok: false, error: 'bad-request' });
    players.forEach((p) => p.close());
  });
});

describe('trading between people', () => {
  const total = (view: GameView): Stock => {
    const sum: Stock = {};
    for (const p of view.players) for (const [k, n] of Object.entries(p.stock)) sum[k as keyof Stock] = (sum[k as keyof Stock] ?? 0) + n;
    return sum;
  };

  it('moves the goods once, for both sides at the same moment', async () => {
    const players = await table(server, 2);
    const [a, b] = players as [Player, Player];
    // Turn by turn, until the active player and the other one each own something to swap.
    for (let turn = 0; ; turn++) {
      expect(turn, 'nobody ever had anything to trade').toBeLessThan(200);
      const me = activeOf(players);
      const other = othersOf(players)[0]!;
      await me.act({ type: 'roll' });
      await me.until(() => me.view!.turn.phase !== 'roll');
      if (me.view!.turn.phase === 'seven') await me.act({ type: 'seven', take: 'coins' });
      await me.until(() => me.view!.turn.phase === 'main');
      const stock = (p: Player) => me.view!.players.find((x) => x.id === p.me.id)!.stock;
      const give = (Object.keys(stock(me)) as (keyof Stock)[]).find((k) => stock(me)[k]! > 0);
      const get = (Object.keys(stock(other)) as (keyof Stock)[]).find((k) => stock(other)[k]! > 0 && k !== give);
      if (!give || !get) {
        const { number } = me.view!.turn;
        await me.act({ type: 'end-turn' });
        await Promise.all([a, b].map((p) => p.until(() => p.view!.turn.number === number + 1)));
        continue;
      }
      const before = total(me.view!);
      const mine = { ...stock(me) };
      expect(await me.act({ type: 'offer', to: other.me.id, give: { [give]: 1 }, get: { [get]: 1 } })).toMatchObject({ ok: true });
      await other.until(() => other.view!.trade?.awaiting === other.me.id, 'the offer');
      // Two windows, or a double tap: only one answer counts.
      const answers = await Promise.all([other.act({ type: 'answer', accept: true }), other.act({ type: 'answer', accept: true })]);
      expect(answers.filter((r) => r.ok)).toHaveLength(1);
      await me.until(() => !me.view!.trade);
      expect(total(me.view!)).toEqual(before);
      expect(stock(me)[give]).toBe(mine[give]! - 1);
      expect(stock(me)[get]).toBe((mine[get] ?? 0) + 1);
      break;
    }
    players.forEach((p) => p.close());
  });

  it('can be switched off for a room', async () => {
    const players = await table(server, 3, { trading: false });
    const me = activeOf(players);
    await me.act({ type: 'roll' });
    await me.until(() => me.view!.turn.phase !== 'roll');
    if (me.view!.turn.phase === 'seven') await me.act({ type: 'seven', take: 'coins' });
    const mine = me.view!.players.find((p) => p.id === me.me.id)!.stock;
    const [give] = Object.entries(mine).find(([, n]) => n > 0) ?? ['dough'];
    expect(await me.act({ type: 'offer', to: othersOf(players)[0]!.me.id, give: { [give]: 1 }, get: { cheese: 1 } })).toEqual({ ok: false, error: 'trade-limit' });
    const stop = players.map((p) => p.autoplay());
    await players[0]!.until(() => players[0]!.view!.status === 'finished', 'the end', 60_000);
    await Promise.all(stop.map((s) => s()));
    expect(players[0]!.events.some((e) => e.type.startsWith('trade-'))).toBe(false);
    players.forEach((p) => p.close());
  }, 70_000);
});

describe('secrets', () => {
  it('never reach another player, in any message of a whole game', async () => {
    const players = await table(server, 3, { edition: 'expanded' });
    const stop = players.map((p) => p.autoplay());
    const own = new Map(players.map((p) => [p.me.id, new Set<string>()]));
    await Promise.all(players.map((p) => p.until(() => {
      p.view!.hand.forEach((c) => own.get(p.me.id)!.add(c));
      return p.view!.status === 'finished';
    }, 'the end', 60_000)));
    await Promise.all(stop.map((s) => s()));
    for (const p of players) {
      const shown = new Set<string>();
      for (const { events, view, sync } of p.updates) {
        for (const e of events) if (e.type === 'card-played') shown.add(e.card);
        if (view.status === 'finished') break;
        // The full rules list every card of the box, but not where any of them is.
        const text = JSON.stringify({ events, view });
        for (const [id, cards] of own) {
          if (id === p.me.id) continue;
          for (const card of cards) if (!own.get(p.me.id)!.has(card) && !shown.has(card)) expect(text.includes(`"${card}"`), `${card} was leaked (sync: ${sync})`).toBe(false);
        }
        expect(text).not.toMatch(/"(rng|deck|discard|hand)":\[?"?[^\]"]*"?.*"served":\["/);
        for (const rival of view.players) {
          expect(rival.score === null).toBe(rival.id !== p.me.id);
          expect(rival).not.toHaveProperty('hand');
        }
        expect(view).not.toHaveProperty('rng');
        expect(view).not.toHaveProperty('customers');
        expect(view).not.toHaveProperty('actions');
        expect(view).not.toHaveProperty('numbers');
      }
    }
    players.forEach((p) => p.close());
  }, 70_000);

  it('shows scores when the host wants it', async () => {
    const players = await table(server, 2, { showScores: true });
    expect(players[0]!.view!.players.map((p) => p.score)).toEqual([0, 0]);
    players.forEach((p) => p.close());
  });
});

describe('losing the connection', () => {
  it('and coming back shows the game exactly as it is', async () => {
    const players = await table(server, 3);
    const [a, b, c] = players as [Player, Player, Player];
    const stop = [b.autoplay(), c.autoplay()];
    a.close();
    await b.until(() => b.room!.seats.find((s) => s.id === a.me.id)!.connected === false, 'the news that a player is gone');
    a.updates.length = 0;
    await a.connect();
    // The first message; on a slow machine others may have come after it by now.
    await a.until(() => a.updates.length > 0, 'the state after coming back');
    expect(a.updates[0]!.sync).toBe(true);
    expect(a.updates[0]!.rules!.customers.length).toBe(55);
    await b.until(() => b.room!.seats.find((s) => s.id === a.me.id)!.connected, 'the news that a player is back');
    const again = a.autoplay();
    await a.until(() => a.view!.status === 'finished', 'the end', 60_000);
    await Promise.all([...stop, again].map((s) => s()));
    players.forEach((p) => p.close());
  }, 70_000);

  it('does not stop the others for long', async () => {
    const players = await table(server, 3);
    const [a, b, c] = players as [Player, Player, Player];
    a.close();
    const stop = [b.autoplay(), c.autoplay()];
    await b.until(() => b.view!.status === 'finished', 'the end without the third player', 60_000);
    // Nobody plays for somebody who is only away: no purchases, no pizzas.
    expect(b.events.some((e) => (e.type === 'pizza-served' || e.type === 'supplier-bought') && e.player === a.me.id)).toBe(false);
    expect(b.view!.players.find((p) => p.id === a.me.id)!.bot).toBe(null);
    await Promise.all(stop.map((s) => s()));
    players.forEach((p) => p.close());
  }, 70_000);

  it('counts the time away only while somebody is waiting', async () => {
    const slow = await testServer({ GAME_SPEED: '20' });
    const players = await table(slow, 2);
    const [away, back] = [activeOf(players), othersOf(players)[0]!];
    away.close();
    back.close();
    // Longer than the others would wait (45 seconds at normal speed), but nobody is there.
    await new Promise((r) => setTimeout(r, 2_600));
    back.last = null;
    await back.connect();
    const at = Date.now();
    await back.until(() => back.last?.sync && back.view!.turn.player === away.me.id, 'the same turn as before');
    await back.until(() => back.view!.turn.player === back.me.id, 'the turn passing after a fair wait');
    expect(Date.now() - at).toBeGreaterThan(1_800);
    back.close();
    await slow.close();
  }, 30_000);

  it('keeps several windows of one player in step', async () => {
    const players = await table(server, 2);
    const me = activeOf(players);
    const second = new Player(server);
    second.me = me.me;
    me.cookies.forEach((v, k) => second.cookies.set(k, v));
    await second.connect();
    await second.until(() => second.view);
    await me.act({ type: 'roll' });
    await second.until(() => second.view!.turn.phase !== 'roll');
    expect(second.view).toEqual(me.view);
    // Closing one window is not leaving.
    second.close();
    const other = othersOf(players)[0]!;
    expect(other.room!.seats.every((s) => s.connected)).toBe(true);
    players.forEach((p) => p.close());
  });

  it('for good hands the chair to the computer', async () => {
    const players = await table(server, 3);
    const [a, b, c] = players as [Player, Player, Player];
    await a.request('room:leave', {});
    await b.until(() => b.view!.players.find((p) => p.id === a.me.id)!.bot, 'the computer in the empty chair');
    expect(a.room).toBe(null);
    expect(b.room!.hostId).not.toBe(a.me.id);
    // Whoever left can start something else right away.
    await expect(a.request('room:create', { settings: settings() })).resolves.toMatchObject({ status: 'lobby' });
    const stop = [b.autoplay(), c.autoplay()];
    await b.until(() => b.view!.status === 'finished', 'the end', 60_000);
    await Promise.all(stop.map((s) => s()));
    players.forEach((p) => p.close());
  }, 70_000);
});

describe('making a pizza', () => {
  it('is visible to everybody, ingredient by ingredient', async () => {
    const players = await table(server, 3);
    const stop = players.map((p) => p.autoplay());
    const watcher = players[0]!;
    await watcher.until(() => watcher.events.some((e) => e.type === 'pizza-served' && e.player !== watcher.me.id), 'a pizza of somebody else', 30_000);
    await Promise.all(stop.map((s) => s()));
    const served = watcher.events.findIndex((e) => e.type === 'pizza-served' && e.player !== watcher.me.id);
    const event = watcher.events[served] as Extract<GameEvent, { type: 'pizza-served' }>;
    const start = watcher.events.slice(0, served).findLastIndex((e) => e.type === 'pizza-started' && e.player === event.player);
    const added = watcher.events.slice(start, served).flatMap((e) => (e.type === 'ingredient-added' ? [e.ingredient] : []));
    expect(added.slice(0, 3)).toEqual(['dough', 'sauce', 'cheese']);
    expect(added.toSorted()).toEqual(recipeOf(watcher.rules.customers.find((c) => c.id === event.customer)!).toSorted());
    players.forEach((p) => p.close());
  }, 40_000);
});
