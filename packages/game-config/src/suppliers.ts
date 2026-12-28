import type { IngredientId } from './ingredients.ts';
import { ingredientsOf } from './ingredients.ts';
import type { Edition } from './types.ts';

/** Two boards of every topping supplier: 10 in the classic edition (verified) and 18 in the expanded one. */
export const COPIES_PER_TOPPING = 2;

export const supplierCopies = (edition: Edition): Partial<Record<IngredientId, number>> =>
  Object.fromEntries(ingredientsOf(edition).filter((i) => i.kind === 'topping').map((i) => [i.id, COPIES_PER_TOPPING]));

/** Seven brings no ingredients, so it has no cards. Ten numbers with four cards each make the verified total of 40. */
export const NUMBERS = [2, 3, 4, 5, 6, 8, 9, 10, 11, 12] as const;
export const COPIES_PER_NUMBER = 4;

/** The expanded edition has almost twice as many suppliers, so it gets two more cards of every number. */
const EXPANDED_EXTRA_COPIES = 2;

export const numberDeck = (edition: Edition): number[] =>
  NUMBERS.flatMap((n) => Array<number>(COPIES_PER_NUMBER + (edition === 'expanded' ? EXPANDED_EXTRA_COPIES : 0)).fill(n));

/** Ways to roll a total with two dice, out of 36. */
export const waysToRoll = (total: number): number => (total < 2 || total > 12 ? 0 : 6 - Math.abs(7 - total));
export const chanceOf = (total: number): number => waysToRoll(total) / 36;
