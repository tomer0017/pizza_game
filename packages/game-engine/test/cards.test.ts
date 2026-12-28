import { ACTION_KINDS, waysToRoll, type ActionKind } from '@dough/game-config';
import { describe, expect, it } from 'vitest';
import { CARD_RULES, amount, applyAction, customerOf, eventFor, score, viewFor } from '../src/index.ts';
import { TestTable } from './helpers.ts';

describe('action cards', () => {
  it('have one definition for every kind in the decks', () => {
    expect(Object.keys(CARD_RULES).sort()).toEqual([...ACTION_KINDS].sort());
  });

  it('bring their ingredient, which was no stock before', () => {
    const t = new TestTable().start();
    const card = t.card(t.me, 'gain-ingredient', 'olive');
    expect(amount(t.me.stock, 'olive')).toBe(0);
    t.do({ type: 'play', card, picks: {} });
    expect(amount(t.me.stock, 'olive')).toBe(1);
    expect(t.me.hand).toEqual([]);
    expect(t.state.actions.discard).toEqual([card]);
  });

  it('steal an ingredient a rival really has', () => {
    const t = new TestTable().start();
    t.give(t.rival(), { feta: 1 });
    const card = t.card(t.me, 'steal-ingredient');
    expect(t.refuses({ type: 'play', card, picks: { rival: t.rival().id, ingredient: 'chili' } })).toBe('no-target');
    expect(t.refuses({ type: 'play', card, picks: { rival: t.rival(2).id, ingredient: 'feta' } })).toBe('no-target');
    expect(t.refuses({ type: 'play', card, picks: { rival: t.me.id, ingredient: 'feta' } })).toBe('no-target');
    expect(t.refuses({ type: 'play', card, picks: {} })).toBe('no-target');
    t.do({ type: 'play', card, picks: { rival: t.rival().id, ingredient: 'feta' } });
    expect(amount(t.me.stock, 'feta')).toBe(1);
    expect(amount(t.rival().stock, 'feta')).toBe(0);
  });

  it('cannot steal an ingredient that is still inside a hidden card', () => {
    const t = new TestTable().start();
    t.card(t.rival(), 'gain-ingredient', 'feta');
    const card = t.card(t.me, 'steal-ingredient');
    expect(t.refuses({ type: 'play', card, picks: { rival: t.rival().id, ingredient: 'feta' } })).toBe('no-target');
  });

  it('swap numbers with a rival', () => {
    const t = new TestTable().start();
    t.numbers(t.me, 'dough', [2]).numbers(t.rival(), 'cheese', [6]);
    const card = t.card(t.me, 'swap-number-rival');
    const picks = { rival: t.rival().id, mine: { ingredient: 'dough', number: 2 }, theirs: { ingredient: 'cheese', number: 6 } } as const;
    expect(t.refuses({ type: 'play', card, picks: { ...picks, theirs: { ingredient: 'cheese', number: 8 } } })).toBe('no-number');
    expect(t.refuses({ type: 'play', card, picks: { ...picks, mine: undefined } })).toBe('no-number');
    t.do({ type: 'play', card, picks });
    expect(t.me.suppliers.dough).toEqual([6]);
    expect(t.rival().suppliers.cheese).toEqual([2]);
  });

  it('swap customers with a rival and drop the pizza for the old one', () => {
    const t = new TestTable().start();
    t.give(t.me, { dough: 1 }).do({ type: 'prepare', target: 'personal' });
    t.do({ type: 'add', ingredient: 'dough' });
    const [mine, theirs] = [t.me.order, t.rival().order];
    t.do({ type: 'play', card: t.card(t.me, 'swap-customer-rival'), picks: { rival: t.rival().id } });
    expect([t.me.order, t.rival().order]).toEqual([theirs, mine]);
    expect(t.state.draft).toBeNull();
    expect(amount(t.me.stock, 'dough')).toBe(1);
  });

  it.each([true, false])('offer a number from the bank that may be kept (%s)', (keep) => {
    const t = new TestTable().start();
    t.numbers(t.me, 'sauce', [12]);
    const card = t.card(t.me, 'swap-number-bank');
    t.do({ type: 'play', card, picks: { mine: { ingredient: 'sauce', number: 12 } } });
    const offered = (t.state.choice as { offered: number }).offered;
    expect(t.refuses({ type: 'end-turn' })).toBe('choose-first');
    t.do({ type: 'choose', keep });
    expect(t.me.suppliers.sauce).toEqual([keep ? offered : 12]);
    expect(t.state.numbers.discard.at(-1)).toBe(keep ? 12 : offered);
    // The card is used up either way.
    expect(t.me.hand).toEqual([]);
    expect(t.state.actions.discard).toEqual([card]);
  });

  it.each([true, false])('offer a customer from the bank who may be kept (%s)', (keep) => {
    const t = new TestTable().start();
    const before = t.me.order;
    t.do({ type: 'play', card: t.card(t.me, 'swap-customer-bank'), picks: {} });
    const offered = (t.state.choice as { offered: string }).offered;
    t.do({ type: 'choose', keep });
    expect(t.me.order).toBe(keep ? offered : before);
    expect(t.state.customers.discard).toEqual([keep ? before : offered]);
  });

  it('let the ingredients of a rival expire', () => {
    const t = new TestTable().start();
    t.give(t.rival(), { cheese: 4, onion: 1 });
    const bank = t.state.bank.stock.cheese!;
    t.do({ type: 'play', card: t.card(t.me, 'expired'), picks: { rival: t.rival().id, ingredient: 'cheese' } });
    expect(t.rival().stock).toMatchObject({ cheese: 0, onion: 1 });
    expect(t.state.bank.stock.cheese).toBe(bank + 4);
  });

  it('close a pizzeria for one turn, and not twice', () => {
    const t = new TestTable(3).start();
    const first = t.card(t.me, 'shutdown');
    const second = t.card(t.me, 'shutdown');
    t.do({ type: 'play', card: first, picks: { rival: t.rival().id } });
    expect(t.refuses({ type: 'play', card: second, picks: { rival: t.rival().id } })).toBe('already-closed');
    const after = t.rival(2).id;
    t.do({ type: 'end-turn' });
    expect(t.me.id).toBe(after);
  });

  it('bring a happy customer, and with it the victory', () => {
    const t = new TestTable().start();
    t.score(t.me, 9);
    const me = t.me.id;
    t.do({ type: 'play', card: t.card(t.me, 'happy-customer'), picks: {} });
    expect(t.state).toMatchObject({ status: 'finished', winner: me });
    expect(score(t.state.players.find((p) => p.id === me)!)).toBe(10);
  });

  it('are limited in number and belong to their owner', () => {
    const t = new TestTable().start();
    const mine = [0, 1, 2].map(() => t.card(t.me, 'gain-ingredient'));
    const theirs = t.card(t.rival(), 'gain-ingredient');
    expect(t.refuses({ type: 'play', card: theirs, picks: {} })).toBe('unknown-card');
    t.do({ type: 'play', card: mine[0]!, picks: {} });
    t.do({ type: 'play', card: mine[1]!, picks: {} });
    expect(t.refuses({ type: 'play', card: mine[2]!, picks: {} })).toBe('card-limit');
    expect(t.refuses({ type: 'play', card: mine[0]!, picks: {} })).toBe('unknown-card');
  });

  it('can be kept back on the turn they were bought, where the rules say so', () => {
    const t = new TestTable(3, 'classic', 'fresh', { playCardOnTurnBought: false }).start();
    t.coins(t.me, 20).do({ type: 'buy-card' });
    expect(t.refuses({ type: 'play', card: t.me.hand[0]!, picks: {} })).toBe('card-too-new');
  });
});

describe('the cards of the expanded edition', () => {
  const table = () => new TestTable(3, 'expanded').start();

  it('steal a topping supplier with its numbers but not its stock', () => {
    const t = table();
    t.numbers(t.rival(), 'tuna', [6, 9]).give(t.rival(), { tuna: 3 });
    t.do({ type: 'play', card: t.card(t.me, 'steal-supplier'), picks: { rival: t.rival().id, ingredient: 'tuna' } });
    expect(t.me.suppliers.tuna).toEqual([6, 9]);
    expect(t.rival().suppliers.tuna).toBeUndefined();
    expect(amount(t.rival().stock, 'tuna')).toBe(3);
    expect(amount(t.me.stock, 'tuna')).toBe(0);
  });

  it('protect base suppliers and suppliers the thief already has', () => {
    const t = table();
    t.numbers(t.rival(), 'tuna', [6]).numbers(t.me, 'olive', [5]).numbers(t.rival(), 'olive', [8]);
    const card = t.card(t.me, 'steal-supplier');
    expect(t.refuses({ type: 'play', card, picks: { rival: t.rival().id, ingredient: 'cheese' } })).toBe('protected');
    expect(t.refuses({ type: 'play', card, picks: { rival: t.rival().id, ingredient: 'olive' } })).toBe('already-owned');
    expect(t.refuses({ type: 'play', card, picks: { rival: t.rival().id, ingredient: 'onion' } })).toBe('no-target');
  });

  it('steal a hidden card that only its new owner may see', () => {
    const t = table();
    const secrets = [t.card(t.rival(), 'shutdown'), t.card(t.rival(), 'happy-customer')];
    const card = t.card(t.me, 'steal-card');
    expect(t.refuses({ type: 'play', card, picks: { rival: t.rival(2).id } })).toBe('no-target');
    t.do({ type: 'play', card, picks: { rival: t.rival().id } });
    expect(t.me.hand).toHaveLength(1);
    expect(t.rival().hand).toHaveLength(1);
    expect(new Set([...t.me.hand, ...t.rival().hand])).toEqual(new Set(secrets));
    const event = t.find('card-stolen');
    expect(eventFor(event, t.me.id)).toHaveProperty('card', t.me.hand[0]);
    expect(eventFor(event, t.rival().id)).not.toHaveProperty('card');
    expect(eventFor(event, t.rival(2).id)).not.toHaveProperty('card');
  });
});

describe('secrets', () => {
  it('never leave the engine in a view or an event', () => {
    const t = new TestTable(4, 'expanded').start();
    for (const kind of ['shutdown', 'happy-customer', 'steal-card'] as ActionKind[]) t.card(t.rival(), kind);
    t.score(t.rival(), 4).coins(t.me, 20).do({ type: 'buy-card' });
    const bought = t.find('card-bought').card!;
    for (const viewer of t.state.players) {
      const view = viewFor(t.rules, t.state, viewer.id, { showScores: false });
      const text = JSON.stringify(view);
      for (const p of t.state.players) if (p.id !== viewer.id) for (const id of p.hand) expect(text).not.toContain(`"${id}"`);
      expect(text).not.toContain('"rng"');
      expect(text).not.toContain('"deck"');
      expect(view.hand).toEqual(viewer.hand);
      for (const p of view.players) expect(p.score === null).toBe(p.id !== viewer.id);
      if (viewer.id !== t.me.id) expect(JSON.stringify(t.events.map((e) => eventFor(e, viewer.id)))).not.toContain(bought);
    }
    expect(viewFor(t.rules, t.state, t.me.id, { showScores: true }).players.every((p) => p.score !== null)).toBe(true);
  });

  it('include a card from the bank that waits for a decision', () => {
    const t = new TestTable(3).start();
    t.do({ type: 'play', card: t.card(t.me, 'swap-customer-bank'), picks: {} });
    const offered = t.find('choice-offered').offered as string;
    expect(viewFor(t.rules, t.state, t.me.id, { showScores: false }).choice).toMatchObject({ offered });
    const other = viewFor(t.rules, t.state, t.rival().id, { showScores: false });
    expect(other.choice).toBeNull();
    expect(JSON.stringify(other)).not.toContain(`"${offered}"`);
    expect(eventFor(t.find('choice-offered'), t.rival().id)).not.toHaveProperty('offered');
    t.do({ type: 'choose', keep: false });
    expect(JSON.stringify(t.events)).not.toContain(offered);
  });

  it('are revealed at the end of the game', () => {
    const t = new TestTable().start();
    t.score(t.me, 9).score(t.rival(), 5).serve();
    const view = viewFor(t.rules, t.state, t.rival(2).id, { showScores: false });
    expect(view.players.map((p) => p.score).sort()).toEqual([0, 10, 5].sort());
    expect(view.players.every((p) => p.stats !== null)).toBe(true);
  });
});

describe('a running game', () => {
  it('keeps its own rules when the configuration changes', () => {
    const t = new TestTable().start();
    const saved = structuredClone(t.rules);
    saved.economy.actionCardPrice = 1;
    t.coins(t.me, 1);
    expect(applyAction(t.rules, t.state, t.me.id, { type: 'buy-card' }).ok).toBe(false);
    expect(applyAction(saved, t.state, t.me.id, { type: 'buy-card' }).ok).toBe(true);
  });

  it('survives being written down and read again', () => {
    const t = new TestTable(3, 'expanded').start();
    const copy = JSON.parse(JSON.stringify(t.state));
    expect(applyAction(t.rules, copy, t.me.id, { type: 'end-turn' })).toEqual(applyAction(t.rules, t.state, t.me.id, { type: 'end-turn' }));
    expect(waysToRoll(7)).toBe(6);
    expect(customerOf(t.rules, t.me.order!).pays).toBeGreaterThan(0);
  });
});
