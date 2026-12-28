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

/** Milliseconds between the visible steps of a bot, so that people can follow but never have to wait long. */
export const BOT_PACING = {
  beforeRoll: 700,
  afterRoll: 2100,
  perIngredient: 330,
  beforeServe: 650,
  afterServe: 1500,
  action: 900,
  tradeAnswer: 1500,
  endTurn: 450,
};
