import type { Economy } from './types.ts';

/**
 * TEMPORARY BALANCE VALUES. Only the four starting coins, the "seven" reward and the exchange rates come from the
 * verified rules. Every price below is our own number, chosen with the simulations in tests/simulation, and must not
 * be shown as an official price list.
 */
export const ECONOMY: Economy = {
  startingCoins: 4, // verified
  // The box has 40 coins. Their face values are unknown; 20 ones, 10 fives and 10 tens make 170.
  coinValue: 170,
  supplierPrice: 4,
  numberPrice: 3,
  actionCardPrice: 3,
  sevenCoins: 1, // verified
  sevenIngredients: 1, // verified
  exchangeBase: 3, // verified
  exchangeTopping: 2, // verified
};
