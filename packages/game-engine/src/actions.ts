import type { IngredientId } from '@dough/game-config';
import type { OrderTarget, PlayerId, Stock } from './state.ts';

/** One number card on one supplier. */
export interface NumberRef {
  ingredient: IngredientId;
  number: number;
}

/** What a card needs to know before it can be played; each card uses only some of these. */
export interface CardPicks {
  rival?: PlayerId;
  ingredient?: IngredientId;
  mine?: NumberRef;
  theirs?: NumberRef;
}

export type GameAction =
  /** The place of a face-up number, or null for one from the face-down pile. */
  | { type: 'take-number'; slot: number | null }
  | { type: 'place-number'; number: number; ingredient: IngredientId }
  | { type: 'take-gift'; ingredient: IngredientId }
  | { type: 'roll' }
  | { type: 'seven'; take: 'coins' | IngredientId }
  | { type: 'buy-supplier'; ingredient: IngredientId; slot: number }
  | { type: 'buy-number'; ingredient: IngredientId; slot: number }
  | { type: 'buy-card' }
  | { type: 'exchange'; give: IngredientId; get: IngredientId }
  | { type: 'offer'; to: PlayerId; give: Stock; get: Stock }
  | { type: 'answer'; accept: boolean }
  | { type: 'counter'; give: Stock; get: Stock }
  | { type: 'cancel-trade' }
  | { type: 'prepare'; target: OrderTarget }
  | { type: 'add'; ingredient: IngredientId }
  | { type: 'undo' }
  | { type: 'clear' }
  | { type: 'serve' }
  | { type: 'play'; card: string; picks: CardPicks }
  | { type: 'choose'; keep: boolean }
  | { type: 'end-turn' };

export type RuleErrorCode =
  | 'game-over'
  | 'not-your-turn'
  | 'roll-first'
  | 'already-rolled'
  | 'choose-first'
  | 'nothing-to-choose'
  | 'not-enough-coins'
  | 'bank-empty'
  | 'sold-out'
  | 'already-owned'
  | 'not-owned'
  | 'supplier-full'
  | 'duplicate-number'
  | 'no-number'
  | 'hand-full'
  | 'not-enough-ingredients'
  | 'same-ingredient'
  | 'unknown-ingredient'
  | 'unknown-player'
  | 'unknown-card'
  | 'empty-trade'
  | 'trade-open'
  | 'no-trade'
  | 'trade-limit'
  | 'rival-lacks'
  | 'already-served'
  | 'not-eligible'
  | 'no-customer'
  | 'no-draft'
  | 'not-needed'
  | 'already-placed'
  | 'wrong-order'
  | 'not-complete'
  | 'card-limit'
  | 'card-too-new'
  | 'no-target'
  | 'already-closed'
  | 'protected';

/** Thrown inside the engine, before anything has changed, when an action breaks a rule. */
export class RuleError extends Error {
  readonly code: RuleErrorCode;
  constructor(code: RuleErrorCode) {
    super(code);
    this.name = 'RuleError';
    this.code = code;
  }
}

export function refuse(code: RuleErrorCode): never {
  throw new RuleError(code);
}
