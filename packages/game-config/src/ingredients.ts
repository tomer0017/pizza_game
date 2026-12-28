import type { Edition } from './types.ts';

/**
 * Every ingredient in the game. The order here is the order in which they appear on every shelf.
 * `supply` is how many ingredient cards of the kind exist; the number is provisional (docs/RULES_PENDING.md).
 */
export const INGREDIENTS = [
  { id: 'dough', kind: 'base', edition: 'classic', supply: 24 },
  { id: 'sauce', kind: 'base', edition: 'classic', supply: 24 },
  { id: 'cheese', kind: 'base', edition: 'classic', supply: 24 },
  { id: 'onion', kind: 'topping', edition: 'classic', supply: 14 },
  { id: 'mushroom', kind: 'topping', edition: 'classic', supply: 14 },
  { id: 'olive', kind: 'topping', edition: 'classic', supply: 14 },
  { id: 'feta', kind: 'topping', edition: 'classic', supply: 14 },
  { id: 'chili', kind: 'topping', edition: 'classic', supply: 14 },
  { id: 'pineapple', kind: 'topping', edition: 'expanded', supply: 14 },
  { id: 'tuna', kind: 'topping', edition: 'expanded', supply: 14 },
  { id: 'artichoke', kind: 'topping', edition: 'expanded', supply: 14 },
  { id: 'sweetpotato', kind: 'topping', edition: 'expanded', supply: 14 },
] as const satisfies readonly { id: string; kind: 'base' | 'topping'; edition: Edition; supply: number }[];

export type IngredientId = (typeof INGREDIENTS)[number]['id'];
export const INGREDIENT_IDS: IngredientId[] = INGREDIENTS.map((i) => i.id);

/** The three ingredients of every pizza, in the order in which they go on it. */
export const BASE_INGREDIENTS = ['dough', 'sauce', 'cheese'] as const satisfies readonly IngredientId[];

export const isBase = (id: IngredientId): boolean => (BASE_INGREDIENTS as readonly string[]).includes(id);

export const ingredientsOf = (edition: Edition) =>
  INGREDIENTS.filter((i) => edition === 'expanded' || i.edition === 'classic');
