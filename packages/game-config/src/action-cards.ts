import type { IngredientId } from './ingredients.ts';
import type { ActionCard, ActionKind, Edition } from './types.ts';

/**
 * The surprise deck. Its size (75) and its kinds of cards are verified, and so are the two "steal a supplier" cards and
 * the single "steal a hidden card" of the expanded edition. The other quantities are provisional.
 */
export const CLASSIC_GAINS: [IngredientId, number][] = [
  ['dough', 5], ['sauce', 5], ['cheese', 5], ['onion', 3], ['mushroom', 3], ['olive', 3], ['feta', 3], ['chili', 3],
];

export const CLASSIC_COUNTS: [Exclude<ActionKind, 'gain-ingredient' | 'steal-supplier' | 'steal-card'>, number][] = [
  ['steal-ingredient', 12],
  ['swap-number-rival', 5],
  ['swap-customer-rival', 5],
  ['swap-number-bank', 6],
  ['swap-customer-bank', 6],
  ['expired', 4],
  ['shutdown', 4],
  ['happy-customer', 3],
];

export const EXPANDED_GAINS: [IngredientId, number][] = [['pineapple', 3], ['tuna', 3], ['artichoke', 3], ['sweetpotato', 3]];
export const EXPANDED_COUNTS: [ActionKind, number][] = [['steal-supplier', 2], ['steal-card', 1]];

export const actionDeck = (edition: Edition): ActionCard[] => {
  const gains = [...CLASSIC_GAINS, ...(edition === 'expanded' ? EXPANDED_GAINS : [])];
  const counts: [ActionKind, number][] = [...CLASSIC_COUNTS, ...(edition === 'expanded' ? EXPANDED_COUNTS : [])];
  const cards: Omit<ActionCard, 'id'>[] = [
    ...gains.flatMap(([ingredient, n]) => Array.from({ length: n }, () => ({ kind: 'gain-ingredient' as const, ingredient }))),
    ...counts.flatMap(([kind, n]) => Array.from({ length: n }, () => ({ kind }))),
  ];
  return cards.map((c, i) => ({ id: `a${String(i + 1).padStart(2, '0')}`, ...c }));
};
