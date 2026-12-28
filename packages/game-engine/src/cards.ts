import type { ActionKind, IngredientId } from '@dough/game-config';
import { isBase } from '@dough/game-config';
import { refuse, type CardPicks, type NumberRef } from './actions.ts';
import { amount, cardOf, change, playerById } from './lookup.ts';
import { randomInt } from './rng.ts';
import type { PlayerState } from './state.ts';
import { announce, checkVictory, customersLeft, drawCustomer, drawNumber, numbersLeft, returnToBank, takeFromBank, type Table } from './table.ts';

/** What the player has to point at, in the order in which the client asks for it. */
export type Pick = 'rival' | 'rival-ingredient' | 'rival-supplier' | 'rival-number' | 'own-number';

export interface CardRule {
  picks: Pick[];
  /** Ingredients of a rival that may be chosen. A card is only played against rivals with at least one. */
  targets?(t: Table, me: PlayerState, rival: PlayerState): IngredientId[];
  /** Whether a rival may be chosen at all, for cards that do not point at an ingredient. */
  allows?(t: Table, me: PlayerState, rival: PlayerState): boolean;
  /** Refuses when the card cannot be used now, whatever the player picks. */
  usable?(t: Table, me: PlayerState, card: string): void;
  play(t: Table, me: PlayerState, picks: Resolved, card: string): void;
}

/** The picks after they were checked against the table. */
export interface Resolved {
  rival: PlayerState;
  ingredient: IngredientId;
  mine: NumberRef;
  theirs: NumberRef;
}

const inStock = (player: PlayerState): IngredientId[] => (Object.keys(player.stock) as IngredientId[]).filter((id) => amount(player.stock, id) > 0);
const numbersOn = (player: PlayerState): NumberRef[] =>
  (Object.entries(player.suppliers) as [IngredientId, number[]][]).flatMap(([ingredient, numbers]) => numbers.map((number) => ({ ingredient, number })));

function replaceNumber(player: PlayerState, at: NumberRef, next: number): void {
  const numbers = player.suppliers[at.ingredient]!;
  numbers[numbers.indexOf(at.number)] = next;
}

/** Whether `next` would become the second card with the same number on one supplier, where the rules forbid that. */
export const isDuplicate = (t: Table, player: PlayerState, at: NumberRef, next: number): boolean =>
  !t.rules.turn.sameNumberTwiceOnSupplier && next !== at.number && (player.suppliers[at.ingredient] ?? []).includes(next);

/** One entry for every kind of card. Adding a kind means adding an entry here and its cards in game-config. */
export const CARD_RULES: Record<ActionKind, CardRule> = {
  'gain-ingredient': {
    picks: [],
    usable: (t, _me, card) => {
      if (amount(t.state.bank.stock, cardOf(t.rules, card).ingredient!) < 1) refuse('bank-empty');
    },
    play: (t, me, _picks, card) => {
      const ingredient = cardOf(t.rules, card).ingredient!;
      const given = takeFromBank(t, me, ingredient, t.rules.turn.gainAmount);
      announce(t, { type: 'ingredient-gained', player: me.id, ingredient, amount: given });
    },
  },
  'steal-ingredient': {
    picks: ['rival', 'rival-ingredient'],
    targets: (_t, _me, rival) => inStock(rival),
    play: (t, me, { rival, ingredient }) => {
      const taken = Math.min(t.rules.turn.stealAmount, amount(rival.stock, ingredient));
      change(rival.stock, ingredient, -taken);
      change(me.stock, ingredient, taken);
      announce(t, { type: 'ingredient-stolen', player: me.id, rival: rival.id, ingredient, amount: taken });
    },
  },
  'swap-number-rival': {
    picks: ['rival', 'rival-number', 'own-number'],
    allows: (_t, me, rival) => numbersOn(me).length > 0 && numbersOn(rival).length > 0,
    play: (t, me, { rival, mine, theirs }) => {
      if (isDuplicate(t, me, mine, theirs.number) || isDuplicate(t, rival, theirs, mine.number)) refuse('duplicate-number');
      replaceNumber(me, mine, theirs.number);
      replaceNumber(rival, theirs, mine.number);
      announce(t, { type: 'numbers-swapped', player: me.id, rival: rival.id, mine, theirs });
    },
  },
  'swap-customer-rival': {
    picks: ['rival'],
    allows: (_t, me, rival) => me.order !== null && rival.order !== null,
    play: (t, me, { rival }) => {
      const [mine, theirs] = [me.order, rival.order];
      [me.order, rival.order] = [theirs, mine];
      announce(t, { type: 'customers-swapped', player: me.id, rival: rival.id, mine, theirs });
    },
  },
  'swap-number-bank': {
    picks: ['own-number'],
    usable: (t, me) => {
      if (numbersLeft(t.state) < 1) refuse('bank-empty');
      if (!numbersOn(me).length) refuse('no-number');
    },
    play: (t, me, { mine }) => {
      const offered = drawNumber(t)!;
      t.state.choice = { kind: 'number', ingredient: mine.ingredient, current: mine.number, offered };
      t.state.turn.phase = 'choice';
      announce(t, { type: 'choice-offered', player: me.id, kind: 'number', ingredient: mine.ingredient, offered });
    },
  },
  'swap-customer-bank': {
    picks: [],
    usable: (t) => {
      if (customersLeft(t.state) < 1) refuse('bank-empty');
    },
    play: (t, me) => {
      const offered = drawCustomer(t)!;
      t.state.choice = { kind: 'customer', current: me.order, offered };
      t.state.turn.phase = 'choice';
      announce(t, { type: 'choice-offered', player: me.id, kind: 'customer', offered });
    },
  },
  expired: {
    picks: ['rival', 'rival-ingredient'],
    targets: (_t, _me, rival) => inStock(rival),
    play: (t, me, { rival, ingredient }) => {
      const limit = t.rules.turn.expiredAmount;
      const units = Math.min(limit === 'all' ? Infinity : limit, amount(rival.stock, ingredient));
      returnToBank(t, rival, ingredient, units);
      announce(t, { type: 'ingredient-expired', player: me.id, rival: rival.id, ingredient, amount: units });
    },
  },
  shutdown: {
    picks: ['rival'],
    allows: (_t, _me, rival) => rival.closed === 0,
    play: (t, me, { rival }) => {
      rival.closed = t.rules.turn.shutdownTurns;
      announce(t, { type: 'pizzeria-closed', player: me.id, rival: rival.id, turns: rival.closed });
    },
  },
  'happy-customer': {
    picks: [],
    usable: (t) => {
      if (customersLeft(t.state) < 1) refuse('bank-empty');
    },
    play: (t, me) => {
      const customer = drawCustomer(t)!;
      me.served.push(customer);
      announce(t, { type: 'happy-customer', player: me.id, customer });
      checkVictory(t, me);
    },
  },
  'steal-supplier': {
    picks: ['rival', 'rival-supplier'],
    targets: (t, me, rival) =>
      (Object.keys(rival.suppliers) as IngredientId[]).filter((id) => !(t.rules.turn.baseSuppliersProtected && isBase(id)) && !me.suppliers[id]),
    play: (t, me, { rival, ingredient }) => {
      const numbers = rival.suppliers[ingredient]!;
      delete rival.suppliers[ingredient];
      if (t.rules.turn.stealSupplierTakesNumbers) me.suppliers[ingredient] = numbers;
      else {
        me.suppliers[ingredient] = [];
        t.state.numbers.discard.push(...numbers);
      }
      announce(t, { type: 'supplier-stolen', player: me.id, rival: rival.id, ingredient, numbers: [...me.suppliers[ingredient]!] });
    },
  },
  'steal-card': {
    picks: ['rival'],
    allows: (_t, _me, rival) => rival.hand.length > 0,
    play: (t, me, { rival }) => {
      // The server's generator picks the card; the thief learns what it is only once it is theirs.
      const [card] = rival.hand.splice(randomInt(t.state.rng, rival.hand.length), 1);
      me.hand.push(card!);
      announce(t, { type: 'card-stolen', player: me.id, rival: rival.id, card: card! });
    },
  },
};

export const needsRival = (rule: CardRule): boolean => rule.picks.includes('rival');

/** Rivals against whom a card may be played right now. */
export const legalRivals = (t: Table, me: PlayerState, rule: CardRule): PlayerState[] =>
  t.state.players.filter((p) => p.id !== me.id && (rule.targets ? rule.targets(t, me, p).length > 0 : (rule.allows?.(t, me, p) ?? true)));

/** Checks everything the player picked and refuses anything that is not a legal target. */
export function resolvePicks(t: Table, me: PlayerState, rule: CardRule, picks: CardPicks): Resolved {
  const out = {} as Resolved;
  if (needsRival(rule)) {
    if (!legalRivals(t, me, rule).length) refuse('no-target');
    const rival = playerById(t.state, picks.rival ?? refuse('no-target'));
    if (rival.id === me.id) refuse('no-target');
    if (rule.allows && !rule.allows(t, me, rival)) refuse(rival.closed > 0 && rule === CARD_RULES.shutdown ? 'already-closed' : 'no-target');
    out.rival = rival;
  }
  if (rule.targets) {
    const ingredient = picks.ingredient ?? refuse('no-target');
    if (!rule.targets(t, me, out.rival).includes(ingredient))
      refuse(rule === CARD_RULES['steal-supplier'] && out.rival.suppliers[ingredient] ? (isBase(ingredient) ? 'protected' : 'already-owned') : 'no-target');
    out.ingredient = ingredient;
  }
  const owns = (player: PlayerState, ref: NumberRef | undefined): NumberRef => {
    if (!ref || !player.suppliers[ref.ingredient]?.includes(ref.number)) refuse('no-number');
    return { ingredient: ref.ingredient, number: ref.number };
  };
  if (rule.picks.includes('own-number')) out.mine = owns(me, picks.mine);
  if (rule.picks.includes('rival-number')) out.theirs = owns(out.rival, picks.theirs);
  return out;
}
