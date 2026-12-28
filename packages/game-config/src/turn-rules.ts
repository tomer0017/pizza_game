import type { TurnRules } from './types.ts';

/** What a player may do in a turn. Only the ten customers are verified; the rest waits in docs/RULES_PENDING.md. */
export const TURN_RULES: TurnRules = {
  customersToWin: 10, // verified
  yieldBase: 2,
  yieldTopping: 1,
  personalServesPerTurn: 1,
  centralServesPerTurn: 1,
  centralNeedsServed: 0,
  actionCardsPerTurn: 2,
  playCardOnTurnBought: true,
  handLimit: 5,
  numbersPerSupplier: 3,
  sameNumberTwiceOnSupplier: true,
  suppliersPerTopping: 1,
  numberMarketSize: 3,
  marketTurnover: 1,
  tradeOffersPerTurn: 3,
  tradeCounterLimit: 2,
  shutdownTurns: 1,
  expiredAmount: 'all',
  gainAmount: 1,
  stealAmount: 1,
  stealSupplierTakesNumbers: true,
  baseSuppliersProtected: true,
  startingNumbers: 'balanced',
  sevenDefault: 'ingredient',
  maxRounds: 200,
};
