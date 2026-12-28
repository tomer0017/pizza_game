import type { BotLevel } from './types.ts';

export interface BotSettings {
  /** Chance to overlook a good move, checked once for every kind of move in a turn. */
  oversight: number;
  /** Compares every purchase by what it brings over the rest of the game. */
  plansAhead: boolean;
  usesExchanges: boolean;
  /** Trade offers it starts in one turn. */
  tradeOffers: number;
  /** How much better a trade must be for the bot before it agrees. Negative accepts small losses. */
  tradeMargin: number;
  /** Looks at the other players before it plays a card against one of them. */
  picksTargets: boolean;
}

export const BOT_SETTINGS: Record<BotLevel, BotSettings> = {
  easy: { oversight: 0.45, plansAhead: false, usesExchanges: true, tradeOffers: 0, tradeMargin: -0.4, picksTargets: false },
  normal: { oversight: 0.1, plansAhead: false, usesExchanges: true, tradeOffers: 1, tradeMargin: 0.1, picksTargets: true },
  hard: { oversight: 0, plansAhead: true, usesExchanges: true, tradeOffers: 2, tradeMargin: 0.25, picksTargets: true },
};

/**
 * Milliseconds a bot waits before a move, on top of the time the table needs to show the previous one. Long enough to
 * follow, short enough that nobody waits for a computer.
 */
export const BOT_THINKS: Record<'roll' | 'seven' | 'add' | 'serve' | 'end-turn' | 'trade' | 'other', number> = {
  roll: 450,
  seven: 600,
  add: 40,
  serve: 350,
  'end-turn': 250,
  trade: 1200,
  other: 500,
};
