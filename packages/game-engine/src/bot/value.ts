import { isBase, type IngredientId, type Ruleset } from '@dough/game-config';
import { amount, customerOf, lookup, ratePerRoll, recipeOf } from '../lookup.ts';
import type { Stock } from '../state.ts';
import type { GameView, PlayerPublic } from '../view.ts';

/** How often an order asks for each ingredient, over the whole customer deck. */
const demands = new WeakMap<Ruleset, Stock>();
export function demandOf(rules: Ruleset): Stock {
  let found = demands.get(rules);
  if (!found) {
    found = {};
    for (const customer of rules.customers) for (const id of recipeOf(customer)) found[id] = (found[id] ?? 0) + 1 / rules.customers.length;
    demands.set(rules, found);
  }
  return found;
}

/** What a player gets now and then without a supplier: sevens, trades and cards. Keeps the numbers below finite. */
const WINDFALL = 0.035;

export const recipes = (rules: Ruleset, view: GameView, player: PlayerPublic): IngredientId[][] =>
  [player.order, view.central].filter((id): id is string => id !== null).map((id) => recipeOf(customerOf(rules, id)));

/** What one more unit of an ingredient is worth to a player who has `have` of them. */
export function worthOfNext(rules: Ruleset, view: GameView, player: PlayerPublic, stock: Stock, id: IngredientId): number {
  const have = amount(stock, id);
  const orders = recipes(rules, view, player);
  const wantedBy = orders.filter((recipe) => recipe.includes(id));
  const rate = ratePerRoll(rules, id, player.suppliers[id]);
  const rarity = Math.min(0.9, 0.05 / (rate + 0.03));
  if (have < wantedBy.length) {
    const finishes = have === 0 && wantedBy.some((recipe) => recipe.every((other) => other === id || amount(stock, other) > 0));
    return 1 + rarity + (finishes ? 1.3 : 0);
  }
  const spare = have - wantedBy.length;
  return (isBase(id) ? 0.5 : 0.32) * (0.6 + rarity) * 0.55 ** spare;
}

/** The gain, for one player, of giving one bundle and getting another. */
export function tradeGain(rules: Ruleset, view: GameView, player: PlayerPublic, give: Stock, get: Stock): number {
  const stock = { ...player.stock };
  let gain = 0;
  for (const [id, units] of Object.entries(give) as [IngredientId, number][])
    for (let i = 0; i < units; i++) {
      stock[id] = amount(stock, id) - 1;
      gain -= worthOfNext(rules, view, player, stock, id);
    }
  for (const [id, units] of Object.entries(get) as [IngredientId, number][])
    for (let i = 0; i < units; i++) {
      gain += worthOfNext(rules, view, player, stock, id);
      stock[id] = amount(stock, id) + 1;
    }
  return gain;
}

/** Whether a player could serve somebody with this shelf. */
export const canFinish = (rules: Ruleset, view: GameView, player: PlayerPublic, stock: Stock): boolean =>
  recipes(rules, view, player).some((recipe) => recipe.every((id) => amount(stock, id) > 0));

/**
 * How much faster pizzas come out with another number on a supplier. The logarithm makes the scarcest ingredient of
 * every pizza the most valuable one to improve.
 */
export function gainOfNumber(rules: Ruleset, view: GameView, player: PlayerPublic, id: IngredientId, number: number): number {
  const rate = ratePerRoll(rules, id, player.suppliers[id]);
  const extra = ratePerRoll(rules, id, [number]);
  const wantedNow = recipes(rules, view, player).some((recipe) => recipe.includes(id)) && amount(player.stock, id) < 1;
  return (amount(demandOf(rules), id) + (wantedNow && !isBase(id) ? 0.15 : 0)) * Math.log((rate + extra + WINDFALL) / (rate + WINDFALL));
}

/** A rough picture of how dangerous a rival is, from public information only. */
export function threatOf(rules: Ruleset, view: GameView, player: PlayerPublic): number {
  const production = lookup(rules).ingredients.reduce((sum, id) => sum + ratePerRoll(rules, id, player.suppliers[id]) * (isBase(id) ? 0.5 : 1), 0);
  const ready = canFinish(rules, view, player, player.stock) ? 0.5 : 0;
  return production * 2 + ready + player.coins * 0.03 + (player.score ?? 0) * 0.35;
}
