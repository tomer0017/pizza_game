import { CLASSIC_RULES, EXPANDED_RULES, isBase, waysToRoll } from '@dough/game-config';
import { describe, expect, it } from 'vitest';
import { amount, applyAction, brokenInvariants, createGame, customerOf, score, seedRng, timeUp, viewFor } from '../src/index.ts';
import { TestTable } from './helpers.ts';

describe('the box', () => {
  it('holds the verified number of components', () => {
    expect(CLASSIC_RULES.customers).toHaveLength(55);
    expect(CLASSIC_RULES.actionCards).toHaveLength(75);
    expect(CLASSIC_RULES.numbers).toHaveLength(40);
    expect(CLASSIC_RULES.ingredients).toHaveLength(8);
    expect(Object.values(CLASSIC_RULES.supplierCopies).reduce((a, b) => a + b, 0)).toBe(10);
    expect(EXPANDED_RULES.ingredients).toHaveLength(12);
    expect(Object.values(EXPANDED_RULES.supplierCopies).reduce((a, b) => a + b, 0)).toBe(18);
    expect(EXPANDED_RULES.actionCards.filter((c) => c.kind === 'steal-supplier')).toHaveLength(2);
    expect(EXPANDED_RULES.actionCards.filter((c) => c.kind === 'steal-card')).toHaveLength(1);
    expect(CLASSIC_RULES.actionCards.some((c) => c.kind === 'steal-supplier' || c.kind === 'steal-card')).toBe(false);
  });

  it('has no cards for the number seven', () => {
    expect(CLASSIC_RULES.numbers).not.toContain(7);
  });

  it('asks for the new toppings only in the expanded edition', () => {
    const fresh = ['pineapple', 'tuna', 'artichoke', 'sweetpotato'];
    expect(CLASSIC_RULES.customers.some((c) => c.toppings.some((t) => fresh.includes(t)))).toBe(false);
    expect(EXPANDED_RULES.customers.filter((c) => c.toppings.some((t) => fresh.includes(t))).length).toBeGreaterThan(20);
  });
});

describe('the start of a game', () => {
  it.each([2, 3, 4, 5])('deals the same equipment to each of %i players', (count) => {
    for (const edition of ['classic', 'expanded'] as const) {
      const t = new TestTable(count, edition, `deal-${count}`);
      expect(brokenInvariants(t.rules, t.state)).toEqual([]);
      expect(t.state.players).toHaveLength(count);
      for (const p of t.state.players) {
        expect(p.coins).toBe(4);
        expect(Object.keys(p.suppliers).sort()).toEqual(['cheese', 'dough', 'sauce']);
        const numbers = Object.values(p.suppliers).flat();
        expect(numbers).toHaveLength(3);
        expect(numbers.map(waysToRoll).sort()).toEqual([3, 4, 5]);
        expect(customerOf(t.rules, p.order!).toppings).toEqual([]);
        expect(p.hand).toEqual([]);
        expect(score(p)).toBe(0);
      }
      expect(t.state.customers.central).not.toBeNull();
      expect(t.state.numbers.market).toHaveLength(3);
    }
  });

  it('refuses a table that is too small or too large', () => {
    const seats = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: '', avatar: '', bot: null }));
    expect(() => createGame(CLASSIC_RULES, seats(1), 's')).toThrow();
    expect(() => createGame(CLASSIC_RULES, seats(6), 's')).toThrow();
    expect(() => createGame(CLASSIC_RULES, [...seats(2), ...seats(1)], 's')).toThrow();
  });

  it('draws the order of play fairly', () => {
    const first = { p0: 0, p1: 0, p2: 0, p3: 0 } as Record<string, number>;
    for (let i = 0; i < 2000; i++) first[new TestTable(4, 'classic', `order-${i}`).me.id]! += 1;
    for (const wins of Object.values(first)) expect(wins).toBeGreaterThan(420);
  });

  it('replaces the oldest number in the shop at the start of every turn', () => {
    const t = new TestTable(3).start();
    const [, second, third] = t.state.numbers.market;
    t.do({ type: 'end-turn' });
    expect(t.state.numbers.market).toHaveLength(3);
    expect(t.state.numbers.market.slice(0, 2)).toEqual([second, third]);
    // The numbers stay where they are for as long as the turn lasts.
    const now = [...t.state.numbers.market];
    t.rig(1, 1).do({ type: 'roll' });
    expect(t.state.numbers.market).toEqual(now);
  });

  it('is the same game for the same seed and the same actions', () => {
    const play = () => {
      const t = new TestTable(3, 'expanded', 'same');
      for (let i = 0; i < 12; i++) {
        t.do({ type: 'roll' });
        if (t.state.turn.phase === 'seven') t.do({ type: 'seven', take: 'coins' });
        t.do({ type: 'end-turn' });
      }
      return t.state;
    };
    expect(play()).toEqual(play());
    expect(new TestTable(3, 'expanded', 'other').state).not.toEqual(new TestTable(3, 'expanded', 'same').state);
  });
});

describe('the dice', () => {
  it('deliver to every player with the number, whoever rolled', () => {
    const t = new TestTable(3);
    const [me, a, b] = [t.me, t.rival(1), t.rival(2)];
    for (const p of [me, a, b]) for (const id of ['dough', 'sauce', 'cheese'] as const) t.numbers(p, id, []);
    t.numbers(a, 'sauce', [6]).numbers(b, 'mushroom', [6]).numbers(b, 'cheese', [8]);
    t.rig(2, 4).do({ type: 'roll' });
    expect(t.find('dice-rolled')).toMatchObject({ dice: [2, 4], total: 6, player: me.id });
    const [meNow, aNow, bNow] = [me, a, b].map((p) => t.state.players.find((q) => q.id === p.id)!);
    expect(amount(aNow!.stock, 'sauce')).toBe(t.rules.turn.yieldBase);
    expect(amount(bNow!.stock, 'mushroom')).toBe(t.rules.turn.yieldTopping);
    expect(amount(bNow!.stock, 'cheese')).toBe(0);
    expect(Object.values(meNow!.stock).every((n) => n === 0)).toBe(true);
    expect(t.find('suppliers-paid').grants).toHaveLength(2);
  });

  it('pay once for every card with the number', () => {
    const t = new TestTable(2);
    for (const id of ['dough', 'sauce', 'cheese'] as const) t.numbers(t.rival(), id, []);
    t.numbers(t.me, 'dough', [6, 6, 8]).numbers(t.me, 'sauce', []).numbers(t.me, 'cheese', []);
    t.rig(3, 3).do({ type: 'roll' });
    expect(amount(t.me.stock, 'dough')).toBe(2 * t.rules.turn.yieldBase);
  });

  it('are rolled exactly once, and before anything else', () => {
    const t = new TestTable();
    expect(t.refuses({ type: 'end-turn' })).toBe('roll-first');
    expect(t.refuses({ type: 'buy-card' })).toBe('roll-first');
    expect(t.refuses({ type: 'prepare', target: 'personal' })).toBe('roll-first');
    t.start();
    expect(t.refuses({ type: 'roll' })).toBe('already-rolled');
  });

  it('serve the players in turn when the bank runs out of an ingredient', () => {
    const t = new TestTable(3);
    const [me, a, b] = [t.me, t.rival(1), t.rival(2)];
    for (const p of [me, a, b]) for (const id of ['dough', 'sauce', 'cheese'] as const) t.numbers(p, id, id === 'dough' ? [6] : []);
    t.give(b, { dough: t.rules.ingredients.find((i) => i.id === 'dough')!.supply - 3 });
    t.rig(1, 5).do({ type: 'roll' });
    expect(t.find('suppliers-paid')).toMatchObject({ short: ['dough'], grants: [{ player: me.id, amount: 2 }, { player: a.id, amount: 1 }] });
    expect(t.state.bank.stock.dough).toBe(0);
  });

  it('roll every total about as often as real dice', () => {
    const t = new TestTable(2, 'classic', 'odds');
    const totals: Record<number, number> = {};
    const rolls = 7200;
    for (let i = 0; i < rolls; i++) {
      const result = applyAction(t.rules, { ...t.state, rng: seedRng(`odds-${i}`) }, t.me.id, { type: 'roll' });
      if (!result.ok) throw new Error(result.error);
      const [a, b] = result.state.turn.dice!;
      totals[a + b] = (totals[a + b] ?? 0) + 1;
    }
    for (let total = 2; total <= 12; total++) {
      const expected = (rolls * waysToRoll(total)) / 36;
      expect(Math.abs(totals[total]! - expected)).toBeLessThan(5 * Math.sqrt(expected));
    }
  });
});

describe('a seven', () => {
  const seven = () => {
    const t = new TestTable();
    t.rig(3, 4).do({ type: 'roll' });
    return t;
  };

  it('gives one coin or one ingredient of choice, and nothing from suppliers', () => {
    const coins = seven();
    expect(coins.events.map((e) => e.type)).toEqual(['dice-rolled']);
    coins.do({ type: 'seven', take: 'coins' });
    expect(coins.me.coins).toBe(5);
    const goods = seven();
    goods.do({ type: 'seven', take: 'feta' });
    expect(goods.me.stock.feta).toBe(1);
    expect(goods.me.coins).toBe(4);
  });

  it('has to be answered before the turn goes on, and only once', () => {
    const t = seven();
    expect(t.refuses({ type: 'end-turn' })).toBe('choose-first');
    expect(t.refuses({ type: 'buy-card' })).toBe('choose-first');
    t.do({ type: 'seven', take: 'coins' });
    expect(t.refuses({ type: 'seven', take: 'coins' })).toBe('nothing-to-choose');
  });

  it('offers only ingredients of this edition that the bank still has', () => {
    const t = seven();
    expect(t.refuses({ type: 'seven', take: 'tuna' })).toBe('unknown-ingredient');
    t.give(t.rival(), { olive: t.state.bank.stock.olive! });
    expect(t.refuses({ type: 'seven', take: 'olive' })).toBe('bank-empty');
  });

  it('asks nothing when the bank has neither coins nor ingredients left', () => {
    const t = new TestTable();
    const rival = t.rival();
    t.give(rival, t.state.bank.stock).coins(rival, rival.coins + t.state.bank.coins);
    t.rig(3, 4).do({ type: 'roll' });
    expect(t.state.turn.phase).toBe('main');
    t.do({ type: 'end-turn' });
    t.rig(3, 4);
    expect(timeUp(t.rules, t.state).ok).toBe(true);
  });
});

describe('turns', () => {
  it('go round the table and count the rounds', () => {
    const t = new TestTable(3);
    const order = t.state.players.map((p) => p.id);
    for (let i = 0; i < 6; i++) {
      expect(t.me.id).toBe(order[i % 3]);
      expect(t.state.turn.round).toBe(Math.floor(i / 3) + 1);
      t.start().do({ type: 'end-turn' });
    }
  });

  it('belong to one player', () => {
    const t = new TestTable();
    expect(t.refuses({ type: 'roll' }, t.rival().id)).toBe('not-your-turn');
    expect(t.refuses({ type: 'roll' }, 'nobody')).toBe('unknown-player');
    t.start();
    for (const action of [{ type: 'end-turn' }, { type: 'buy-card' }, { type: 'prepare', target: 'central' }] as const) expect(t.refuses(action, t.rival().id)).toBe('not-your-turn');
  });

  it('skip a closed pizzeria once', () => {
    const t = new TestTable(3).start();
    const [closed, after] = [t.rival(1).id, t.rival(2).id];
    t.rival(1).closed = 1;
    t.do({ type: 'end-turn' });
    expect(t.find('turn-skipped').player).toBe(closed);
    expect(t.me.id).toBe(after);
    t.start().do({ type: 'end-turn' });
    t.start().do({ type: 'end-turn' });
    expect(t.me.id).toBe(closed);
  });

  it('come back to the same player when everybody else is closed', () => {
    const t = new TestTable(2).start();
    const me = t.me.id;
    t.rival().closed = 1;
    t.do({ type: 'end-turn' });
    expect(t.me.id).toBe(me);
  });

  it('end the game after the last allowed round, with the best score', () => {
    const t = new TestTable(2, 'classic', 'long', { maxRounds: 1 });
    t.score(t.rival(), 3);
    const best = t.rival().id;
    t.start().do({ type: 'end-turn' });
    t.start().do({ type: 'end-turn' });
    expect(t.state).toMatchObject({ status: 'finished', winner: best, endReason: 'rounds' });
  });
});

describe('when the time is up', () => {
  it('still rolls the dice, answers a seven and passes the turn', () => {
    for (let i = 0; i < 60; i++) {
      const t = new TestTable(3, 'classic', `late-${i}`);
      const before = t.me.id;
      const result = timeUp(t.rules, t.state);
      if (!result.ok) throw new Error(result.error);
      expect(brokenInvariants(t.rules, result.state)).toEqual([]);
      expect(result.events.map((e) => e.type)).toContain('dice-rolled');
      expect(result.state.turn).toMatchObject({ phase: 'roll', number: 2 });
      expect(result.state.players[result.state.turn.player]!.id).not.toBe(before);
    }
  });

  it('gives a missing ingredient for a seven nobody answered', () => {
    const t = new TestTable();
    t.rig(1, 6).do({ type: 'roll' });
    t.give(t.me, { dough: 1 });
    const result = timeUp(t.rules, t.state);
    if (!result.ok) throw new Error(result.error);
    expect(result.events.find((e) => e.type === 'seven-taken')).toMatchObject({ take: 'sauce' });
  });

  it('cancels an open trade and returns an unfinished pizza without losing ingredients', () => {
    const t = new TestTable().start();
    t.give(t.me, { dough: 1, onion: 1 }).give(t.rival(), { chili: 1 });
    t.do({ type: 'prepare', target: 'personal' });
    t.do({ type: 'add', ingredient: 'dough' });
    t.do({ type: 'offer', to: t.rival().id, give: { onion: 1 }, get: { chili: 1 } });
    const me = t.me.id;
    const result = timeUp(t.rules, t.state);
    if (!result.ok) throw new Error(result.error);
    expect(result.state).toMatchObject({ trade: null, draft: null });
    expect(result.state.players.find((p) => p.id === me)!.stock).toMatchObject({ dough: 1, onion: 1 });
    expect(result.events.map((e) => e.type)).toEqual(expect.arrayContaining(['time-up', 'trade-cancelled', 'pizza-cleared', 'turn-started']));
  });

  it('gives up a card from the bank that nobody chose', () => {
    const t = new TestTable().start();
    const card = t.card(t.me, 'swap-customer-bank');
    const order = t.me.order;
    t.do({ type: 'play', card, picks: {} });
    const me = t.me.id;
    const result = timeUp(t.rules, t.state);
    if (!result.ok) throw new Error(result.error);
    expect(result.state.choice).toBeNull();
    expect(result.state.players.find((p) => p.id === me)!.order).toBe(order);
    expect(brokenInvariants(t.rules, result.state)).toEqual([]);
  });

  it('does nothing to a finished game', () => {
    const t = new TestTable().start();
    t.score(t.me, 9).serve();
    expect(timeUp(t.rules, t.state)).toEqual({ ok: false, error: 'game-over' });
  });
});

describe('legal moves', () => {
  it('match what the engine really accepts', () => {
    const t = new TestTable(3).start();
    t.coins(t.me, 3).give(t.me, { cheese: 3, dough: 1 });
    const { legal } = viewFor(t.rules, t.state, t.me.id, { showScores: false });
    expect(legal).toMatchObject({ yourTurn: true, roll: false, endTurn: true, exchange: ['cheese'], orders: { personal: { blocked: null, missing: ['sauce'] } } });
    for (const s of legal.shop.suppliers) expect(s.blocked).toBe('not-enough-coins');
    for (const s of legal.shop.numbers) {
      expect(s.blocked).toBeNull();
      expect(applyAction(t.rules, t.state, t.me.id, { type: 'buy-number', ingredient: s.ingredient, slot: 0 }).ok).toBe(true);
      expect(isBase(s.ingredient)).toBe(true);
    }
    const waiting = viewFor(t.rules, t.state, t.rival().id, { showScores: false }).legal;
    expect(waiting).toMatchObject({ yourTurn: false, roll: false, endTurn: false, serve: false, exchange: [], add: [] });
    expect(waiting.shop.card).toBe('not-your-turn');
  });
});
