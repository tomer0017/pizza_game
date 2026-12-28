import { BASE_INGREDIENTS, isBase, waysToRoll, type ActionCard, type CustomerCard, type IngredientId, type Ruleset } from '@dough/game-config';
import { refuse } from './actions.ts';
import type { GameState, PlayerId, PlayerState, Stock } from './state.ts';

interface Tables {
  customers: Map<string, CustomerCard>;
  cards: Map<string, ActionCard>;
  ingredients: IngredientId[];
}
const tables = new WeakMap<Ruleset, Tables>();

export function lookup(rules: Ruleset): Tables {
  let found = tables.get(rules);
  if (!found) {
    found = {
      customers: new Map(rules.customers.map((c) => [c.id, c])),
      cards: new Map(rules.actionCards.map((c) => [c.id, c])),
      ingredients: rules.ingredients.map((i) => i.id),
    };
    tables.set(rules, found);
  }
  return found;
}

export const customerOf = (rules: Ruleset, id: string): CustomerCard => lookup(rules).customers.get(id) ?? refuse('no-customer');
export const cardOf = (rules: Ruleset, id: string): ActionCard => lookup(rules).cards.get(id) ?? refuse('unknown-card');

export const amount = (stock: Stock, id: IngredientId): number => stock[id] ?? 0;
export const stockTotal = (stock: Stock): number => Object.values(stock).reduce((sum, n) => sum + n, 0);
export const entries = (stock: Stock): [IngredientId, number][] =>
  (Object.entries(stock) as [IngredientId, number][]).filter(([, n]) => n > 0);

export function change(stock: Stock, id: IngredientId, by: number): void {
  const next = amount(stock, id) + by;
  if (next < 0) throw new Error(`stock of ${id} would become ${next}`);
  stock[id] = next;
}

/** All that a customer's pizza needs, in the order in which it goes on. Every ingredient is needed once. */
export const recipeOf = (customer: Pick<CustomerCard, 'toppings'>): IngredientId[] => [...BASE_INGREDIENTS, ...customer.toppings];

export const missingFor = (stock: Stock, recipe: IngredientId[]): IngredientId[] => recipe.filter((id) => amount(stock, id) < 1);

export const exchangeRate = (rules: Ruleset, id: IngredientId): number =>
  isBase(id) ? rules.economy.exchangeBase : rules.economy.exchangeTopping;

export const yieldOf = (rules: Ruleset, id: IngredientId): number => (isBase(id) ? rules.turn.yieldBase : rules.turn.yieldTopping);

/** Units of an ingredient a player can expect from one roll of the dice, by anybody. */
export const ratePerRoll = (rules: Ruleset, id: IngredientId, numbers: number[] | undefined): number =>
  (numbers ?? []).reduce((sum, n) => sum + waysToRoll(n), 0) * (yieldOf(rules, id) / 36);

export const activePlayer = (state: GameState): PlayerState => state.players[state.turn.player]!;
export const playerById = (state: GameState, id: PlayerId): PlayerState =>
  state.players.find((p) => p.id === id) ?? refuse('unknown-player');
export const score = (player: PlayerState): number => player.served.length;
