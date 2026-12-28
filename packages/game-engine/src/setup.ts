import { BASE_INGREDIENTS, waysToRoll, type BotLevel, type IngredientId, type Ruleset } from '@dough/game-config';
import type { GameEvent } from './events.ts';
import { customerOf } from './lookup.ts';
import { seedRng, shuffle } from './rng.ts';
import type { GameState, PlayerId, PlayerState, Stock } from './state.ts';
import { drawCustomer, fillMarket, payFromBank, type Table } from './table.ts';

export interface PlayerSetup {
  id: PlayerId;
  name: string;
  avatar: string;
  bot: BotLevel | null;
}

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 5;

/** Ways to roll a number, for each of the three base suppliers in a balanced start: a likely, an average and a less likely one. */
const BALANCED_START = [5, 4, 3];

export function createGame(rules: Ruleset, players: PlayerSetup[], seed: string): { state: GameState; events: GameEvent[] } {
  if (players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) throw new Error(`cannot start a game with ${players.length} players`);
  if (new Set(players.map((p) => p.id)).size !== players.length) throw new Error('player ids must be unique');
  const rng = seedRng(seed);
  const state: GameState = {
    seq: 0,
    rng,
    status: 'playing',
    // A fair draw decides who sits where in the order of play, and so who starts.
    players: shuffle(rng, [...players]).map(seat),
    turn: { player: 0, number: 1, round: 1, phase: 'roll', dice: null, personalServed: 0, centralServed: 0, cardsPlayed: 0, offersMade: 0, cardsBought: [] },
    bank: {
      coins: rules.economy.coinValue,
      stock: Object.fromEntries(rules.ingredients.map((i) => [i.id, i.supply])) as Stock,
      suppliers: { ...rules.supplierCopies },
    },
    numbers: { deck: shuffle(rng, [...rules.numbers]), market: [], discard: [] },
    customers: { deck: shuffle(rng, rules.customers.map((c) => c.id)), discard: [], central: null },
    actions: { deck: shuffle(rng, rules.actionCards.map((c) => c.id)), discard: [] },
    draft: null,
    trade: null,
    choice: null,
    winner: null,
    endReason: null,
  };
  const t: Table = { rules, state, events: [] };
  for (const player of state.players) {
    payFromBank(t, player, rules.economy.startingCoins);
    player.order = firstCustomer(t);
    dealNumbers(t, player);
  }
  fillMarket(t);
  state.customers.central = drawCustomer(t);
  const first = state.players[0]!;
  t.events.push({ type: 'game-started', order: state.players.map((p) => p.id) }, { type: 'turn-started', player: first.id, turn: 1, round: 1 });
  return { state, events: t.events };
}

const seat = (setup: PlayerSetup): PlayerState => ({
  ...setup,
  coins: 0,
  stock: {},
  suppliers: {},
  order: null,
  hand: [],
  served: [],
  closed: 0,
  stats: { pizzas: 0, coinsEarned: 0, ingredients: 0, trades: 0, cards: 0 },
});

/** Everybody starts with an easy customer who wants no toppings. */
function firstCustomer({ rules, state }: Table): string | null {
  const { deck } = state.customers;
  const at = deck.findLastIndex((id) => customerOf(rules, id).toppings.length === 0);
  return (at < 0 ? deck.pop() : deck.splice(at, 1)[0]) ?? null;
}

function dealNumbers({ rules, state }: Table, player: PlayerState): void {
  const { deck } = state.numbers;
  const take = (ways: number): number => {
    const at = rules.turn.startingNumbers === 'balanced' ? deck.findLastIndex((n) => waysToRoll(n) === ways) : -1;
    return at < 0 ? deck.pop()! : deck.splice(at, 1)[0]!;
  };
  const numbers = shuffle(state.rng, BALANCED_START.map(take));
  BASE_INGREDIENTS.forEach((id: IngredientId, i) => {
    player.suppliers[id] = [numbers[i]!];
  });
}
