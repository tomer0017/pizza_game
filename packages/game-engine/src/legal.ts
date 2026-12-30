import { type IngredientId, type Ruleset } from '@dough/game-config';
import { RuleError, type RuleErrorCode } from './actions.ts';
import { cardTiming, eligibility, nextToPlace } from './apply.ts';
import { CARD_RULES, legalRivals, needsRival, type Pick } from './cards.ts';
import { activePlayer, amount, cardOf, customerOf, exchangeRate, lookup, missingFor, recipeOf } from './lookup.ts';
import type { GameState, OrderTarget, PlayerId, PlayerState } from './state.ts';
import { cardsLeft, type Table } from './table.ts';

/** Null means allowed; anything else is the reason why not, ready to be explained to the player. */
type Verdict = RuleErrorCode | null;

export interface LegalCard {
  blocked: Verdict;
  picks: Pick[];
  /** Who may be chosen, and which of their ingredients or suppliers. */
  rivals: { id: PlayerId; ingredients: IngredientId[] }[];
}

/** Everything a player may do at this moment. The client shows this and holds no rules of its own. */
export interface Legal {
  yourTurn: boolean;
  /** Something to choose before the first turn; `setup` of the view says what. */
  setup: boolean;
  roll: boolean;
  seven: boolean;
  choose: boolean;
  endTurn: boolean;
  /** Whether each customer may be served this turn, and what is still missing on the shelf. */
  orders: Record<OrderTarget, { blocked: Verdict; missing: IngredientId[] }>;
  /** Ingredients that can go on the pizza now. */
  add: IngredientId[];
  serve: boolean;
  exchange: IngredientId[];
  shop: {
    suppliers: { ingredient: IngredientId; left: number; blocked: Verdict }[];
    numbers: { ingredient: IngredientId; blocked: Verdict }[];
    card: Verdict;
  };
  cards: Record<string, LegalCard>;
  trade: { offer: Verdict; answer: boolean; counter: boolean; cancel: boolean };
}

export function legalFor(rules: Ruleset, state: GameState, id: PlayerId): Legal {
  const me = state.players.find((p) => p.id === id)!;
  const { turn, draft, trade } = state;
  const playing = state.status === 'playing';
  const yourTurn = playing && activePlayer(state).id === id;
  const main = yourTurn && turn.phase === 'main';
  const waiting: Verdict = main ? null : !playing ? 'game-over' : !yourTurn ? 'not-your-turn' : turn.phase === 'roll' ? 'roll-first' : 'choose-first';
  const order = (target: OrderTarget) => {
    const customer = target === 'personal' ? me.order : state.customers.central;
    return {
      blocked: waiting ?? eligibility(rules, state, me, target),
      missing: customer ? missingFor(me.stock, recipeOf(customerOf(rules, customer))) : [],
    };
  };
  const placeable = main && draft ? nextToPlace(rules, draft) : [];
  const { ingredients } = lookup(rules);
  return {
    yourTurn,
    setup: yourTurn && turn.phase === 'setup',
    roll: yourTurn && turn.phase === 'roll',
    seven: yourTurn && turn.phase === 'seven',
    choose: yourTurn && turn.phase === 'choice',
    endTurn: main,
    orders: { personal: order('personal'), central: order('central') },
    add: placeable.filter((i) => amount(me.stock, i) > 0),
    serve: main && draft !== null && placeable.length === 0 && eligibility(rules, state, me, draft.target) === null,
    exchange: main ? ingredients.filter((i) => amount(me.stock, i) >= exchangeRate(rules, i)) : [],
    shop: {
      suppliers: rules.ingredients
        .filter((i) => i.kind === 'topping')
        .map(({ id: ingredient }) => ({ ingredient, left: amount(state.bank.suppliers, ingredient), blocked: waiting ?? supplierVerdict(rules, state, me, ingredient) })),
      numbers: ingredients.filter((i) => me.suppliers[i]).map((ingredient) => ({ ingredient, blocked: waiting ?? numberVerdict(rules, state, me, ingredient) })),
      card: waiting ?? cardVerdict(rules, state, me),
    },
    cards: Object.fromEntries(me.hand.map((card) => [card, legalCard(rules, state, me, card, waiting)])),
    trade: {
      offer: waiting ?? (trade ? 'trade-open' : turn.offersMade >= rules.turn.tradeOffersPerTurn ? 'trade-limit' : null),
      answer: playing && trade?.awaiting === id,
      counter: playing && trade?.awaiting === id && trade.counters < rules.turn.tradeCounterLimit,
      cancel: main && trade !== null,
    },
  };
}

function supplierVerdict({ economy }: Ruleset, state: GameState, me: PlayerState, id: IngredientId): Verdict {
  if (me.suppliers[id]) return 'already-owned';
  if (amount(state.bank.suppliers, id) < 1) return 'sold-out';
  if (!state.numbers.market.length) return 'no-number';
  return me.coins < economy.supplierPrice ? 'not-enough-coins' : null;
}

function numberVerdict({ economy, turn }: Ruleset, state: GameState, me: PlayerState, id: IngredientId): Verdict {
  if (me.suppliers[id]!.length >= turn.numbersPerSupplier) return 'supplier-full';
  if (!state.numbers.market.length) return 'no-number';
  return me.coins < economy.numberPrice ? 'not-enough-coins' : null;
}

function cardVerdict({ economy, turn }: Ruleset, state: GameState, me: PlayerState): Verdict {
  if (cardsLeft(state) < 1) return 'sold-out';
  if (me.hand.length >= turn.handLimit) return 'hand-full';
  return me.coins < economy.actionCardPrice ? 'not-enough-coins' : null;
}

function legalCard(rules: Ruleset, state: GameState, me: PlayerState, card: string, waiting: Verdict): LegalCard {
  const rule = CARD_RULES[cardOf(rules, card).kind];
  const t: Table = { rules, state, events: [] };
  // Sorted, because a saved game comes back from the database with its ingredients in another order.
  const rivals = needsRival(rule) ? legalRivals(t, me, rule).map((r) => ({ id: r.id, ingredients: (rule.targets?.(t, me, r) ?? []).toSorted() })) : [];
  let blocked: Verdict = waiting ?? cardTiming(rules, state, card);
  if (!blocked) {
    try {
      rule.usable?.(t, me, card);
      if (needsRival(rule) && !rivals.length) blocked = 'no-target';
    } catch (error) {
      if (!(error instanceof RuleError)) throw error;
      blocked = error.code;
    }
  }
  return { blocked, picks: rule.picks, rivals };
}
