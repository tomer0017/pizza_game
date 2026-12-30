import type { IngredientId } from './ingredients.ts';

export type Edition = 'classic' | 'expanded';
export type Difficulty = 'easy' | 'medium' | 'hard';
export type BotLevel = 'easy' | 'normal' | 'hard';

/** One card of the customer deck. `toppings` are what the pizza needs on top of dough, sauce and cheese. */
export interface CustomerCard {
  id: string;
  character: string;
  toppings: IngredientId[];
  pays: number;
  difficulty: Difficulty;
}

export const ACTION_KINDS = [
  'gain-ingredient',
  'steal-ingredient',
  'swap-number-rival',
  'swap-customer-rival',
  'swap-number-bank',
  'swap-customer-bank',
  'expired',
  'shutdown',
  'happy-customer',
  'steal-supplier',
  'steal-card',
] as const;
export type ActionKind = (typeof ACTION_KINDS)[number];

/** One card of the surprise deck. Only `gain-ingredient` cards carry an ingredient. */
export interface ActionCard {
  id: string;
  kind: ActionKind;
  ingredient?: IngredientId;
}

export interface Economy {
  startingCoins: number;
  /** Face value of all the coins together: the players' and the bank's. */
  coinValue: number;
  supplierPrice: number;
  numberPrice: number;
  actionCardPrice: number;
  /** What the active player may take after rolling a seven. */
  sevenCoins: number;
  sevenIngredients: number;
  /** How many identical ingredients the bank takes for one of the player's choice. */
  exchangeBase: number;
  exchangeTopping: number;
}

export interface TurnRules {
  customersToWin: number;
  /** Units that one number card brings when its number is rolled, on a base supplier and on a topping supplier. */
  yieldBase: number;
  yieldTopping: number;
  personalServesPerTurn: number;
  centralServesPerTurn: number;
  /** Customers a player must have served before the shared customer may be served. */
  centralNeedsServed: number;
  actionCardsPerTurn: number;
  playCardOnTurnBought: boolean;
  handLimit: number;
  numbersPerSupplier: number;
  sameNumberTwiceOnSupplier: boolean;
  suppliersPerTopping: number;
  /** Face-up number cards to choose from in the shop. */
  numberMarketSize: number;
  /** Face-up numbers replaced whenever a turn begins, so that the ones nobody wants do not block the shop. */
  marketTurnover: number;
  tradeOffersPerTurn: number;
  tradeCounterLimit: number;
  /** What a card that closes a pizzeria does to its owner. */
  shutdownTurns: number;
  /** `all` returns every unit of the chosen ingredient, a number caps it. */
  expiredAmount: number | 'all';
  gainAmount: number;
  stealAmount: number;
  stealSupplierTakesNumbers: boolean;
  baseSuppliersProtected: boolean;
  /** Face-up numbers to choose from before the game: one for every player and this many more. */
  openNumbersExtra: number;
  /** Units of one base ingredient of their choice that everybody starts with. */
  startingGift: number;
  /** What an absent player gets for a seven when the time is up. */
  sevenDefault: 'coins' | 'ingredient';
  /** A last safety net against a game that never ends: most customers wins after this many rounds. */
  maxRounds: number;
}

/** Everything a game needs to know about its rules. A running game keeps its own copy. */
export interface Ruleset {
  id: Edition;
  version: string;
  ingredients: { id: IngredientId; kind: 'base' | 'topping'; supply: number }[];
  /** Boards of each topping supplier in the shop. */
  supplierCopies: Partial<Record<IngredientId, number>>;
  /** The deck of number cards. */
  numbers: number[];
  customers: CustomerCard[];
  actionCards: ActionCard[];
  economy: Economy;
  turn: TurnRules;
}
