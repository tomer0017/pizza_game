import { actionDeck } from './action-cards.ts';
import { customerDeck } from './customers.ts';
import { ECONOMY } from './economy.ts';
import { ingredientsOf } from './ingredients.ts';
import { numberDeck, supplierCopies } from './suppliers.ts';
import { TURN_RULES } from './turn-rules.ts';
import type { Edition, Ruleset } from './types.ts';

/**
 * Raise this whenever a rule or a balance value changes. A game copies its whole ruleset when it starts, so games
 * that are already running keep the rules they started with.
 */
export const RULES_VERSION = '1.1.0';

export const buildRuleset = (edition: Edition): Ruleset => ({
  id: edition,
  version: RULES_VERSION,
  ingredients: ingredientsOf(edition).map(({ id, kind, supply }) => ({ id, kind, supply })),
  supplierCopies: supplierCopies(edition),
  numbers: numberDeck(edition),
  customers: customerDeck(edition),
  actionCards: actionDeck(edition),
  economy: { ...ECONOMY },
  turn: { ...TURN_RULES },
});

export const CLASSIC_RULES: Ruleset = buildRuleset('classic');
export const EXPANDED_RULES: Ruleset = buildRuleset('expanded');
export const rulesetFor = (edition: Edition): Ruleset => (edition === 'expanded' ? EXPANDED_RULES : CLASSIC_RULES);
