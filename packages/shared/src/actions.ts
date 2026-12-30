import { z } from 'zod';
import type { IngredientId } from '@dough/game-config';
import { INGREDIENT_IDS } from '@dough/game-config';
import type { GameAction } from '@dough/game-engine';

const ingredient = z.enum(INGREDIENT_IDS as [IngredientId, ...IngredientId[]]);
const player = z.string().min(1).max(64);
const slot = z.int().min(0).max(20);
const amount = z.int().min(1).max(50);
const stock = z.partialRecord(ingredient, amount);
const numberRef = z.strictObject({ ingredient, number: z.int().min(2).max(12) });
const target = z.enum(['personal', 'central']);

/** Checks the shape of a request. Whether it is allowed is for the engine to decide. */
export const gameAction = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('take-number'), slot: slot.nullable() }),
  z.strictObject({ type: z.literal('place-number'), number: z.int().min(2).max(12), ingredient }),
  z.strictObject({ type: z.literal('take-gift'), ingredient }),
  z.strictObject({ type: z.literal('roll') }),
  z.strictObject({ type: z.literal('seven'), take: z.union([z.literal('coins'), ingredient]) }),
  z.strictObject({ type: z.literal('buy-supplier'), ingredient, slot }),
  z.strictObject({ type: z.literal('buy-number'), ingredient, slot }),
  z.strictObject({ type: z.literal('buy-card') }),
  z.strictObject({ type: z.literal('exchange'), give: ingredient, get: ingredient }),
  z.strictObject({ type: z.literal('offer'), to: player, give: stock, get: stock }),
  z.strictObject({ type: z.literal('answer'), accept: z.boolean() }),
  z.strictObject({ type: z.literal('counter'), give: stock, get: stock }),
  z.strictObject({ type: z.literal('cancel-trade') }),
  z.strictObject({ type: z.literal('prepare'), target }),
  z.strictObject({ type: z.literal('add'), ingredient }),
  z.strictObject({ type: z.literal('undo') }),
  z.strictObject({ type: z.literal('clear') }),
  z.strictObject({ type: z.literal('serve') }),
  z.strictObject({
    type: z.literal('play'),
    card: z.string().min(1).max(64),
    picks: z.strictObject({ rival: player, ingredient, mine: numberRef, theirs: numberRef }).partial(),
  }),
  z.strictObject({ type: z.literal('choose'), keep: z.boolean() }),
  z.strictObject({ type: z.literal('end-turn') }),
]);

// Fails to compile when the schema and the engine disagree about an action.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
export const schemaMatchesEngine: Same<z.infer<typeof gameAction>, GameAction> = true;
