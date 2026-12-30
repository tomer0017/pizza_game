import type { ActionKind, IngredientId } from '@dough/game-config';
import type { NumberRef } from './actions.ts';
import type { OrderTarget, PlayerId, Stock } from './state.ts';

export interface Grant {
  player: PlayerId;
  ingredient: IngredientId;
  amount: number;
}

/**
 * Everything that can be seen happening at the table. The client animates these. Fields marked "owner only" are
 * removed for everybody else before an event leaves the server.
 */
export type GameEvent =
  | { type: 'game-started'; order: PlayerId[] }
  | { type: 'setup-turn'; player: PlayerId }
  | { type: 'number-taken'; player: PlayerId; number: number; slot: number | null }
  | { type: 'number-placed'; player: PlayerId; number: number; ingredient: IngredientId }
  | { type: 'gift-taken'; player: PlayerId; ingredient: IngredientId; amount: number }
  | { type: 'turn-started'; player: PlayerId; turn: number; round: number }
  | { type: 'turn-skipped'; player: PlayerId }
  | { type: 'dice-rolled'; player: PlayerId; dice: [number, number]; total: number }
  | { type: 'suppliers-paid'; total: number; grants: Grant[]; short: IngredientId[] }
  | { type: 'seven-taken'; player: PlayerId; take: 'coins' | IngredientId; amount: number }
  | { type: 'supplier-bought'; player: PlayerId; ingredient: IngredientId; number: number; price: number }
  | { type: 'number-bought'; player: PlayerId; ingredient: IngredientId; number: number; price: number }
  | { type: 'card-bought'; player: PlayerId; price: number; /** owner only */ card?: string }
  | { type: 'exchanged'; player: PlayerId; give: IngredientId; amount: number; get: IngredientId }
  | { type: 'trade-offered'; from: PlayerId; to: PlayerId; by: PlayerId; give: Stock; get: Stock }
  | { type: 'trade-countered'; from: PlayerId; to: PlayerId; by: PlayerId; give: Stock; get: Stock }
  | { type: 'trade-accepted'; from: PlayerId; to: PlayerId; give: Stock; get: Stock }
  | { type: 'trade-rejected'; from: PlayerId; to: PlayerId; by: PlayerId }
  | { type: 'trade-cancelled'; from: PlayerId; to: PlayerId; reason: 'withdrawn' | 'turn-ended' | 'goods-gone' }
  | { type: 'pizza-started'; player: PlayerId; target: OrderTarget; customer: string }
  | { type: 'ingredient-added'; player: PlayerId; ingredient: IngredientId; index: number }
  | { type: 'ingredients-removed'; player: PlayerId; ingredients: IngredientId[] }
  | { type: 'pizza-cleared'; player: PlayerId }
  | { type: 'pizza-served'; player: PlayerId; target: OrderTarget; customer: string; paid: number }
  | { type: 'customer-arrived'; player: PlayerId | null; customer: string }
  | { type: 'card-played'; player: PlayerId; card: string; kind: ActionKind; rival?: PlayerId; ingredient?: IngredientId }
  | { type: 'ingredient-gained'; player: PlayerId; ingredient: IngredientId; amount: number }
  | { type: 'ingredient-stolen'; player: PlayerId; rival: PlayerId; ingredient: IngredientId; amount: number }
  | { type: 'ingredient-expired'; player: PlayerId; rival: PlayerId; ingredient: IngredientId; amount: number }
  | { type: 'numbers-swapped'; player: PlayerId; rival: PlayerId; mine: NumberRef; theirs: NumberRef }
  | { type: 'customers-swapped'; player: PlayerId; rival: PlayerId; mine: string | null; theirs: string | null }
  | { type: 'pizzeria-closed'; player: PlayerId; rival: PlayerId; turns: number }
  | { type: 'happy-customer'; player: PlayerId; customer: string }
  | { type: 'supplier-stolen'; player: PlayerId; rival: PlayerId; ingredient: IngredientId; numbers: number[] }
  | { type: 'card-stolen'; player: PlayerId; rival: PlayerId; /** new owner only */ card?: string }
  | { type: 'choice-offered'; player: PlayerId; kind: 'number' | 'customer'; ingredient?: IngredientId; /** owner only */ offered?: number | string }
  | { type: 'choice-made'; player: PlayerId; kind: 'number' | 'customer'; kept: boolean; ingredient?: IngredientId; before?: number | string | null; after?: number | string }
  | { type: 'time-up'; player: PlayerId }
  | { type: 'seat-changed'; player: PlayerId; bot: boolean }
  | { type: 'game-finished'; winner: PlayerId; reason: 'customers' | 'rounds' };

export type GameEventType = GameEvent['type'];

/** Hides from `viewer` what only another player may know. */
export function eventFor(event: GameEvent, viewer: PlayerId | null): GameEvent {
  if ((event.type === 'card-bought' || event.type === 'card-stolen') && event.player !== viewer) {
    const { card: _hidden, ...rest } = event;
    return rest;
  }
  if (event.type === 'choice-offered' && event.player !== viewer) {
    const { offered: _hidden, ...rest } = event;
    return rest;
  }
  return event;
}
