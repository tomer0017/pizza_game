import type { IngredientId, Ruleset } from '@dough/game-config';
import type { GameEvent } from './events.ts';
import { amount, change, score } from './lookup.ts';
import { shuffle } from './rng.ts';
import type { GameState, PlayerState } from './state.ts';

/** What every rule works on: the rules of this game, its state, and the list of things that just happened. */
export interface Table {
  rules: Ruleset;
  state: GameState;
  events: GameEvent[];
}

export const announce = (t: Table, event: GameEvent): void => void t.events.push(event);

// ---- decks: an empty deck is made of its discard pile again

export function drawNumber({ state }: Table): number | undefined {
  const { numbers, rng } = state;
  if (!numbers.deck.length) numbers.deck = shuffle(rng, numbers.discard.splice(0));
  return numbers.deck.pop();
}

export function drawCustomer({ state }: Table): string | null {
  const { customers, rng } = state;
  if (!customers.deck.length) customers.deck = shuffle(rng, customers.discard.splice(0));
  return customers.deck.pop() ?? null;
}

export function drawCard({ state }: Table): string | undefined {
  const { actions, rng } = state;
  if (!actions.deck.length) actions.deck = shuffle(rng, actions.discard.splice(0));
  return actions.deck.pop();
}

export const cardsLeft = (state: GameState): number => state.actions.deck.length + state.actions.discard.length;
export const customersLeft = (state: GameState): number => state.customers.deck.length + state.customers.discard.length;
export const numbersLeft = (state: GameState): number => state.numbers.deck.length + state.numbers.discard.length;

/** Takes a face-up number and puts a new one in its place, so the other cards stay where they were. */
export function takeFromMarket(t: Table, slot: number): number | undefined {
  const { market } = t.state.numbers;
  const number = market[slot];
  if (number === undefined) return undefined;
  const next = drawNumber(t);
  if (next === undefined) market.splice(slot, 1);
  else market[slot] = next;
  return number;
}

export function fillMarket(t: Table): void {
  const { market } = t.state.numbers;
  while (market.length < t.rules.turn.numberMarketSize) {
    const next = drawNumber(t);
    if (next === undefined) return;
    market.push(next);
  }
}

/** Puts the numbers that have been on show the longest away and reveals new ones. */
export function refreshMarket(t: Table): void {
  const { market, discard } = t.state.numbers;
  const going = Math.min(t.rules.turn.marketTurnover, numbersLeft(t.state));
  discard.push(...market.splice(0, going));
  fillMarket(t);
}

// ---- coins and ingredients never appear from nowhere: they move between a player and the bank

/** Pays as much of `coins` as the bank still has and returns what was really paid. */
export function payFromBank({ state }: Table, player: PlayerState, coins: number): number {
  const paid = Math.min(coins, state.bank.coins);
  state.bank.coins -= paid;
  player.coins += paid;
  return paid;
}

export function payToBank({ state }: Table, player: PlayerState, coins: number): void {
  if (player.coins < coins) throw new Error('payment was not checked');
  player.coins -= coins;
  state.bank.coins += coins;
}

export function takeFromBank({ state }: Table, player: PlayerState, id: IngredientId, wanted: number): number {
  const given = Math.min(wanted, amount(state.bank.stock, id));
  if (given > 0) {
    change(state.bank.stock, id, -given);
    change(player.stock, id, given);
    player.stats.ingredients += given;
  }
  return given;
}

export function returnToBank({ state }: Table, player: PlayerState, id: IngredientId, units: number): void {
  change(player.stock, id, -units);
  change(state.bank.stock, id, units);
}

// ---- the end

export function finish(t: Table, winner: PlayerState, reason: 'customers' | 'rounds'): void {
  const { state } = t;
  state.status = 'finished';
  state.winner = winner.id;
  state.endReason = reason;
  state.draft = null;
  state.trade = null;
  state.choice = null;
  announce(t, { type: 'game-finished', winner: winner.id, reason });
}

/** Ends the game the moment somebody has enough satisfied customers. Nobody has to claim the victory. */
export function checkVictory(t: Table, player: PlayerState): void {
  if (t.state.status === 'playing' && score(player) >= t.rules.turn.customersToWin) finish(t, player, 'customers');
}
