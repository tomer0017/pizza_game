import { describe, expect, it } from 'vitest';
import { amount, customerOf, score } from '../src/index.ts';
import { TestTable } from './helpers.ts';

describe('making a pizza', () => {
  it('goes on in order: dough, sauce, cheese, toppings', () => {
    const t = new TestTable().start();
    const customer = t.customer(t.me, ['onion', 'mushroom']);
    t.stockFor(t.me, customer).do({ type: 'prepare', target: 'personal' });
    expect(t.refuses({ type: 'add', ingredient: 'sauce' })).toBe('wrong-order');
    expect(t.refuses({ type: 'add', ingredient: 'onion' })).toBe('wrong-order');
    t.do({ type: 'add', ingredient: 'dough' });
    expect(t.refuses({ type: 'add', ingredient: 'dough' })).toBe('already-placed');
    t.do({ type: 'add', ingredient: 'sauce' });
    t.do({ type: 'add', ingredient: 'cheese' });
    expect(t.refuses({ type: 'add', ingredient: 'olive' })).toBe('not-needed');
    t.do({ type: 'add', ingredient: 'mushroom' });
    expect(t.refuses({ type: 'serve' })).toBe('not-complete');
    t.do({ type: 'add', ingredient: 'onion' });
    t.do({ type: 'serve' });
    expect(score(t.me)).toBe(1);
  });

  it('is a draft: nothing leaves the shelf before it is served', () => {
    const t = new TestTable().start();
    t.give(t.me, { dough: 1, sauce: 1 }).do({ type: 'prepare', target: 'personal' });
    t.do({ type: 'add', ingredient: 'dough' });
    t.do({ type: 'add', ingredient: 'sauce' });
    expect(t.me.stock).toMatchObject({ dough: 1, sauce: 1 });
    t.do({ type: 'undo' });
    expect(t.state.draft!.placed).toEqual(['dough']);
    t.do({ type: 'clear' });
    expect(t.state.draft).toBeNull();
    expect(t.me.stock).toMatchObject({ dough: 1, sauce: 1 });
  });

  it('needs the ingredients to be on the shelf', () => {
    const t = new TestTable().start();
    t.do({ type: 'prepare', target: 'personal' });
    expect(t.refuses({ type: 'add', ingredient: 'dough' })).toBe('not-enough-ingredients');
    expect(t.refuses({ type: 'undo' })).toBe('no-draft');
  });

  it('loses what the shelf loses, with everything on top of it', () => {
    const t = new TestTable().start();
    const customer = t.customer(t.me, ['olive']);
    t.stockFor(t.me, customer).give(t.me, { sauce: 2 }).do({ type: 'prepare', target: 'personal' });
    for (const ingredient of ['dough', 'sauce', 'cheese', 'olive'] as const) t.do({ type: 'add', ingredient });
    t.do({ type: 'exchange', give: 'sauce', get: 'chili' });
    expect(t.find('ingredients-removed').ingredients).toEqual(['sauce', 'cheese', 'olive']);
    expect(t.state.draft!.placed).toEqual(['dough']);
    expect(t.refuses({ type: 'serve' })).toBe('not-complete');
  });

  it('starts over when the player turns to the other customer', () => {
    const t = new TestTable().start();
    t.give(t.me, { dough: 1 }).do({ type: 'prepare', target: 'personal' });
    t.do({ type: 'add', ingredient: 'dough' });
    t.do({ type: 'prepare', target: 'central' });
    expect(t.state.draft).toMatchObject({ target: 'central', placed: [] });
    expect(t.events.map((e) => e.type)).toEqual(['pizza-cleared', 'pizza-started']);
  });
});

describe('serving a customer', () => {
  it('takes the ingredients, pays, scores one point and brings the next customer', () => {
    const t = new TestTable().start();
    const customer = t.customer(t.me, ['feta', 'chili']);
    const coins = t.me.coins;
    const events = t.serve();
    expect(events.map((e) => e.type)).toEqual(['pizza-served', 'customer-arrived']);
    expect(t.me.coins).toBe(coins + customerOf(t.rules, customer).pays);
    expect(Object.values(t.me.stock).every((n) => n === 0)).toBe(true);
    expect(t.me.served).toEqual([customer]);
    expect(t.me.order).not.toBe(customer);
    expect(t.me.order).not.toBeNull();
  });

  it('is worth one point whatever the difficulty', () => {
    for (const toppings of [[], ['onion'], ['onion', 'mushroom', 'olive']] as const) {
      const t = new TestTable().start();
      t.customer(t.me, [...toppings]);
      t.serve();
      expect(score(t.me)).toBe(1);
    }
  });

  it('allows one own and one shared customer in a turn', () => {
    const t = new TestTable().start();
    t.serve('personal');
    expect(t.refuses({ type: 'prepare', target: 'personal' })).toBe('already-served');
    t.serve('central');
    expect(t.refuses({ type: 'prepare', target: 'central' })).toBe('already-served');
    expect(score(t.me)).toBe(2);
    const next = t.rival().id;
    t.do({ type: 'end-turn' });
    expect(t.me.id).toBe(next);
    t.start().serve('central');
  });

  it('keeps the shared customer for players who earned it, where the rules say so', () => {
    const t = new TestTable(3, 'classic', 'earned', { centralNeedsServed: 1 }).start();
    expect(t.refuses({ type: 'prepare', target: 'central' })).toBe('not-eligible');
    t.serve('personal');
    t.serve('central');
  });

  it('pays only what the bank still has', () => {
    const t = new TestTable().start();
    t.customer(t.me, ['feta', 'chili']);
    t.coins(t.rival(), t.state.bank.coins + t.rival().coins - 2);
    t.serve();
    expect(t.find('customer-arrived')).toBeDefined();
    expect(t.me.coins).toBe(6);
    expect(t.state.bank.coins).toBe(0);
  });

  it('wins the game with the tenth customer, at once and only once', () => {
    const t = new TestTable().start();
    t.score(t.me, 9).score(t.rival(), 9);
    const me = t.me.id;
    const events = t.serve();
    expect(events.at(-1)).toEqual({ type: 'game-finished', winner: me, reason: 'customers' });
    expect(t.state).toMatchObject({ status: 'finished', winner: me, draft: null, trade: null });
    for (const action of [{ type: 'end-turn' }, { type: 'buy-card' }, { type: 'roll' }] as const) expect(t.refuses(action, me)).toBe('game-over');
  });
});

describe('the shop', () => {
  it('sells a supplier together with the chosen number', () => {
    const t = new TestTable().start();
    const number = t.state.numbers.market[1]!;
    const others = [t.state.numbers.market[0], t.state.numbers.market[2]];
    t.do({ type: 'buy-supplier', ingredient: 'mushroom', slot: 1 });
    expect(t.me.suppliers.mushroom).toEqual([number]);
    expect(t.me.coins).toBe(4 - t.rules.economy.supplierPrice);
    expect(amount(t.me.stock, 'mushroom')).toBe(0);
    expect(t.state.bank.suppliers.mushroom).toBe(1);
    expect([t.state.numbers.market[0], t.state.numbers.market[2]]).toEqual(others);
    expect(t.state.numbers.market).toHaveLength(3);
    expect(t.coins(t.me, 20).refuses({ type: 'buy-supplier', ingredient: 'mushroom', slot: 0 })).toBe('already-owned');
  });

  it('runs out of suppliers', () => {
    const t = new TestTable(3).start();
    t.numbers(t.rival(1), 'olive', []).numbers(t.rival(2), 'olive', []).coins(t.me, 20);
    expect(t.refuses({ type: 'buy-supplier', ingredient: 'olive', slot: 0 })).toBe('sold-out');
    expect(t.refuses({ type: 'buy-supplier', ingredient: 'tuna', slot: 0 })).toBe('unknown-ingredient');
    expect(t.refuses({ type: 'buy-supplier', ingredient: 'onion', slot: 9 })).toBe('no-number');
  });

  it('sells numbers for suppliers the player owns, up to the limit', () => {
    const t = new TestTable().start();
    t.coins(t.me, 30).numbers(t.me, 'sauce', [6]);
    expect(t.refuses({ type: 'buy-number', ingredient: 'chili', slot: 0 })).toBe('not-owned');
    t.do({ type: 'buy-number', ingredient: 'sauce', slot: 0 });
    t.do({ type: 'buy-number', ingredient: 'sauce', slot: 0 });
    expect(t.me.suppliers.sauce).toHaveLength(3);
    expect(t.refuses({ type: 'buy-number', ingredient: 'sauce', slot: 0 })).toBe('supplier-full');
    expect(t.me.coins).toBe(30 - 2 * t.rules.economy.numberPrice);
  });

  it('can forbid the same number twice on one supplier', () => {
    const t = new TestTable(3, 'classic', 'twice', { sameNumberTwiceOnSupplier: false }).start();
    t.coins(t.me, 30).numbers(t.me, 'sauce', [t.state.numbers.market[0]!]);
    expect(t.refuses({ type: 'buy-number', ingredient: 'sauce', slot: t.state.numbers.market.indexOf(t.me.suppliers.sauce![0]!) })).toBe('duplicate-number');
  });

  it('sells hidden cards up to the size of a hand', () => {
    const t = new TestTable().start();
    t.coins(t.me, 40);
    for (let i = 0; i < t.rules.turn.handLimit; i++) t.do({ type: 'buy-card' });
    expect(t.refuses({ type: 'buy-card' })).toBe('hand-full');
    expect(new Set(t.me.hand).size).toBe(t.rules.turn.handLimit);
  });

  it('gives no credit', () => {
    const t = new TestTable().start();
    t.coins(t.me, 2);
    for (const action of [{ type: 'buy-card' }, { type: 'buy-supplier', ingredient: 'onion', slot: 0 }, { type: 'buy-number', ingredient: 'dough', slot: 0 }] as const)
      expect(t.refuses(action)).toBe('not-enough-coins');
  });

  it('shuffles used cards back in when a deck is empty', () => {
    const t = new TestTable().start();
    t.coins(t.me, 20);
    t.state.actions.discard.push(...t.state.actions.deck.splice(0));
    t.do({ type: 'buy-card' });
    expect(t.state.actions.discard).toEqual([]);
    expect(t.state.actions.deck).toHaveLength(74);
    t.rival().hand = t.state.actions.deck.splice(0, 5);
    t.rival(2).hand = t.state.actions.deck.splice(0, 5);
    const rest = t.state.actions.deck.splice(0);
    t.rules.actionCards = t.rules.actionCards.filter((c) => !rest.includes(c.id));
    expect(t.refuses({ type: 'buy-card' })).toBe('sold-out');
  });
});

describe('exchanging with the bank', () => {
  it('takes three of a base ingredient or two of a topping for one of choice', () => {
    const t = new TestTable().start();
    t.give(t.me, { dough: 3, olive: 2 });
    t.do({ type: 'exchange', give: 'dough', get: 'cheese' });
    t.do({ type: 'exchange', give: 'olive', get: 'sauce' });
    expect(t.me.stock).toMatchObject({ dough: 0, olive: 0, cheese: 1, sauce: 1 });
  });

  it('needs enough of one kind, a different kind back, and stock in the bank', () => {
    const t = new TestTable().start();
    t.give(t.me, { dough: 2, olive: 1, feta: 2 });
    expect(t.refuses({ type: 'exchange', give: 'dough', get: 'cheese' })).toBe('not-enough-ingredients');
    expect(t.refuses({ type: 'exchange', give: 'olive', get: 'cheese' })).toBe('not-enough-ingredients');
    expect(t.refuses({ type: 'exchange', give: 'feta', get: 'feta' })).toBe('same-ingredient');
    t.give(t.rival(), { chili: t.state.bank.stock.chili! });
    expect(t.refuses({ type: 'exchange', give: 'feta', get: 'chili' })).toBe('bank-empty');
  });
});

describe('trading', () => {
  const ready = () => {
    const t = new TestTable().start();
    t.give(t.me, { cheese: 2, onion: 1 }).give(t.rival(), { mushroom: 1, chili: 1 });
    return t;
  };
  const offer = (t: TestTable) => ({ type: 'offer', to: t.rival().id, give: { cheese: 1 }, get: { mushroom: 1 } }) as const;

  it('moves both sides at once when the other player agrees', () => {
    const t = ready();
    t.do(offer(t));
    expect(t.state.trade).toMatchObject({ awaiting: t.rival().id });
    t.do({ type: 'answer', accept: true }, t.rival().id);
    expect(t.me.stock).toMatchObject({ cheese: 1, mushroom: 1 });
    expect(t.rival().stock).toMatchObject({ cheese: 1, mushroom: 0 });
    expect(t.state.trade).toBeNull();
    expect(t.refuses({ type: 'answer', accept: true }, t.rival().id)).toBe('no-trade');
  });

  it('changes nothing when it is rejected or withdrawn', () => {
    const t = ready();
    t.do(offer(t));
    t.do({ type: 'answer', accept: false }, t.rival().id);
    t.do(offer(t));
    t.do({ type: 'cancel-trade' });
    expect(t.me.stock).toMatchObject({ cheese: 2, onion: 1 });
    expect(t.refuses({ type: 'cancel-trade' })).toBe('no-trade');
  });

  it('can be answered with another proposal', () => {
    const t = ready();
    t.do(offer(t));
    t.do({ type: 'counter', give: { mushroom: 1 }, get: { cheese: 2 } }, t.rival().id);
    expect(t.state.trade).toMatchObject({ give: { cheese: 2 }, get: { mushroom: 1 }, awaiting: t.me.id });
    expect(t.refuses({ type: 'answer', accept: true }, t.rival().id)).toBe('not-your-turn');
    t.do({ type: 'answer', accept: true });
    expect(t.me.stock).toMatchObject({ cheese: 0, mushroom: 1 });
    expect(t.rival().stock).toMatchObject({ cheese: 2 });
  });

  it('stops after a few proposals back and forth', () => {
    const t = ready();
    t.do(offer(t));
    t.do({ type: 'counter', give: { chili: 1 }, get: { cheese: 1 } }, t.rival().id);
    t.do({ type: 'counter', give: { onion: 1 }, get: { chili: 1 } });
    expect(t.refuses({ type: 'counter', give: { chili: 1 }, get: { cheese: 1 } }, t.rival().id)).toBe('trade-limit');
  });

  it('refuses offers that nobody can fulfil', () => {
    const t = ready();
    const to = t.rival().id;
    expect(t.refuses({ type: 'offer', to, give: { cheese: 3 }, get: { mushroom: 1 } })).toBe('not-enough-ingredients');
    expect(t.refuses({ type: 'offer', to, give: { cheese: 1 }, get: { mushroom: 2 } })).toBe('rival-lacks');
    expect(t.refuses({ type: 'offer', to, give: {}, get: { mushroom: 1 } })).toBe('empty-trade');
    expect(t.refuses({ type: 'offer', to, give: { cheese: 1 }, get: {} })).toBe('empty-trade');
    expect(t.refuses({ type: 'offer', to, give: { cheese: -1 }, get: { mushroom: 1 } })).toBe('empty-trade');
    expect(t.refuses({ type: 'offer', to, give: { cheese: 0.5 }, get: { mushroom: 1 } })).toBe('empty-trade');
    expect(t.refuses({ type: 'offer', to: t.me.id, give: { cheese: 1 }, get: { onion: 1 } })).toBe('unknown-player');
    expect(t.refuses({ type: 'offer', to, give: { cheese: 1 }, get: { cheese: 1 } })).toBe('same-ingredient');
  });

  it('allows one open offer at a time and a few in a turn', () => {
    const t = ready();
    for (let i = 0; i < t.rules.turn.tradeOffersPerTurn; i++) {
      t.do(offer(t));
      expect(t.refuses(offer(t))).toBe('trade-open');
      t.do({ type: 'answer', accept: false }, t.rival().id);
    }
    expect(t.refuses(offer(t))).toBe('trade-limit');
  });

  it('falls through when the goods are gone, and with the end of the turn', () => {
    const t = ready();
    t.do(offer(t));
    t.give(t.me, { cheese: 1 }).do({ type: 'exchange', give: 'cheese', get: 'dough' });
    expect(t.find('trade-cancelled').reason).toBe('goods-gone');
    t.do({ type: 'offer', to: t.rival().id, give: { dough: 1 }, get: { mushroom: 1 } });
    t.do({ type: 'end-turn' });
    expect(t.find('trade-cancelled').reason).toBe('turn-ended');
  });

  it('is nobody else’s business', () => {
    const t = ready();
    t.do(offer(t));
    expect(t.refuses({ type: 'answer', accept: true }, t.rival(2).id)).toBe('no-trade');
  });
});
