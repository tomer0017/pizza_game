import type { IngredientId } from './ingredients.ts';
import type { CustomerCard, Difficulty, Edition } from './types.ts';

/**
 * The customer decks. The size of the classic deck (55) is verified; what each card asks for and pays is a
 * provisional balance decision (docs/RULES_PENDING.md). Every customer is worth one point, whatever the difficulty.
 */

/** What a customer pays, by the number of toppings on the order. */
export const PAYMENT_BY_TOPPINGS = [3, 4, 6, 8] as const;

export const difficultyOf = (toppings: number): Difficulty => (toppings === 0 ? 'easy' : toppings <= 2 ? 'medium' : 'hard');

/** The people of the district. The client has a portrait and a name for each one. */
export const CHARACTERS = [
  'boy', 'girl', 'teen', 'student', 'grandma', 'grandpa', 'tourist', 'business', 'artist', 'chef', 'surfer', 'professor',
  'musician', 'gardener', 'runner', 'diva', 'detective', 'baker', 'sailor', 'pilot', 'gamer', 'florist', 'twin', 'magician',
] as const;
export type CharacterId = (typeof CHARACTERS)[number];

const CLASSIC: IngredientId[] = ['onion', 'mushroom', 'olive', 'feta', 'chili'];
const EXTRA: IngredientId[] = ['pineapple', 'tuna', 'artichoke', 'sweetpotato'];

const combinations = (items: IngredientId[], size: number): IngredientId[][] =>
  size === 0 ? [[]] : items.flatMap((item, i) => combinations(items.slice(i + 1), size - 1).map((rest) => [item, ...rest]));

const repeat = (orders: IngredientId[][], times: number): IngredientId[][] => Array.from({ length: times }, () => orders).flat();

/** 10 plain pizzas, 3 of every single topping, 2 of every pair and 1 of every trio: 10 + 15 + 20 + 10 = 55. */
const CLASSIC_ORDERS: IngredientId[][] = [
  ...repeat([[]], 10),
  ...repeat(combinations(CLASSIC, 1), 3),
  ...repeat(combinations(CLASSIC, 2), 2),
  ...combinations(CLASSIC, 3),
];

/** 32 more customers for the expanded edition, each with at least one of the new toppings. */
const EXPANDED_ORDERS: IngredientId[][] = [
  ...repeat(combinations(EXTRA, 1), 2),
  ...combinations(EXTRA, 2),
  ['pineapple', 'olive'], ['pineapple', 'chili'], ['pineapple', 'onion'],
  ['tuna', 'onion'], ['tuna', 'olive'], ['tuna', 'mushroom'],
  ['artichoke', 'feta'], ['artichoke', 'olive'], ['artichoke', 'mushroom'],
  ['sweetpotato', 'feta'], ['sweetpotato', 'onion'], ['sweetpotato', 'chili'],
  ['tuna', 'onion', 'olive'], ['pineapple', 'feta', 'chili'], ['artichoke', 'mushroom', 'feta'],
  ['sweetpotato', 'feta', 'onion'], ['tuna', 'artichoke', 'olive'], ['pineapple', 'sweetpotato', 'chili'],
];

const card = (prefix: string, offset: number) => (toppings: IngredientId[], i: number): CustomerCard => ({
  id: `${prefix}${String(i + 1).padStart(2, '0')}`,
  // Neighbouring cards ask for similar pizzas; a step of 7 keeps similar orders on different faces.
  character: CHARACTERS[(i * 7 + offset) % CHARACTERS.length]!,
  toppings,
  pays: PAYMENT_BY_TOPPINGS[toppings.length] ?? 8,
  difficulty: difficultyOf(toppings.length),
});

export const customerDeck = (edition: Edition): CustomerCard[] => [
  ...CLASSIC_ORDERS.map(card('c', 0)),
  ...(edition === 'expanded' ? EXPANDED_ORDERS.map(card('x', 5)) : []),
];
