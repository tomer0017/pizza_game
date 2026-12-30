import type { BotLevel, IngredientId } from '@dough/game-config';
import type { RngState } from './rng.ts';

export type PlayerId = string;
/** Amounts by ingredient. A missing entry means none. */
export type Stock = Partial<Record<IngredientId, number>>;
/** The number cards on each supplier a player owns. An owned supplier without numbers has an empty list. */
export type Suppliers = Partial<Record<IngredientId, number[]>>;
export type OrderTarget = 'personal' | 'central';

export interface PlayerStats {
  pizzas: number;
  coinsEarned: number;
  ingredients: number;
  trades: number;
  cards: number;
}

export interface PlayerState {
  id: PlayerId;
  name: string;
  avatar: string;
  /** Set when a computer plays this seat. */
  bot: BotLevel | null;
  coins: number;
  stock: Stock;
  suppliers: Suppliers;
  /** The id of the personal customer. */
  order: string | null;
  /** Ids of unused action cards. Secret. */
  hand: string[];
  /** Ids of satisfied customers. Their number is the score. */
  served: string[];
  /** Turns this pizzeria still has to miss. */
  closed: number;
  stats: PlayerStats;
}

/** A pizza being made. Nothing leaves the shelf until it is served. */
export interface Draft {
  target: OrderTarget;
  customer: string;
  placed: IngredientId[];
}

export interface Trade {
  id: number;
  from: PlayerId;
  to: PlayerId;
  /** What `from` gives and gets, whoever proposed the current terms. */
  give: Stock;
  get: Stock;
  /** Who has to answer now. */
  awaiting: PlayerId;
  counters: number;
}

/** A card taken from the bank that the player may keep or give up. */
export type Choice =
  | { kind: 'number'; ingredient: IngredientId; current: number; offered: number }
  | { kind: 'customer'; current: string | null; offered: string };

/**
 * Before the first turn everybody, one after the other, puts a number on each of their base suppliers and takes a gift.
 * All of it lies open on the table.
 */
export interface Setup {
  /** The face-up numbers. A place whose number was taken stays empty. */
  open: (number | null)[];
  /** What the player whose turn it is has taken and not put on a supplier yet. */
  hand: number[];
  /** What everybody rolled to find out who begins. Only those who tied for the highest total rolled again. */
  rolls: Record<PlayerId, [number, number][]>;
}
/** `take`: a face-up number or one from the pile. `draw`: only from the pile. */
export type SetupStep = 'take' | 'draw' | 'place' | 'gift';

export type Phase = 'setup' | 'roll' | 'seven' | 'main' | 'choice';

export interface TurnState {
  /** Index in `players`, which is the order of play. */
  player: number;
  number: number;
  round: number;
  phase: Phase;
  dice: [number, number] | null;
  personalServed: number;
  centralServed: number;
  cardsPlayed: number;
  offersMade: number;
  cardsBought: string[];
}

export interface GameState {
  /** Goes up by one with every accepted action. */
  seq: number;
  rng: RngState;
  status: 'playing' | 'finished';
  players: PlayerState[];
  turn: TurnState;
  bank: { coins: number; stock: Stock; suppliers: Stock };
  numbers: { deck: number[]; market: number[]; discard: number[] };
  customers: { deck: string[]; discard: string[]; central: string | null };
  actions: { deck: string[]; discard: string[] };
  /** Null once the game itself has begun. Games saved by an earlier version do not have it. */
  setup?: Setup | null;
  draft: Draft | null;
  trade: Trade | null;
  choice: Choice | null;
  winner: PlayerId | null;
  endReason: 'customers' | 'rounds' | null;
}
