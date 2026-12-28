import { z } from 'zod';

export const TURN_SECONDS = [40, 60, 120] as const;

/** What the host decides before a game. Locked as soon as the game starts. */
export const roomSettings = z.strictObject({
  edition: z.enum(['classic', 'expanded']),
  /** Chairs at the table, people and computer players together. */
  seats: z.int().min(2).max(5),
  trading: z.boolean(),
  /** The quick game: seconds for each turn, or 0 without a timer. */
  turnSeconds: z.union([z.literal(0), z.literal(40), z.literal(60), z.literal(120)]),
  showScores: z.boolean(),
  fillWithBots: z.boolean(),
  botLevel: z.enum(['easy', 'normal', 'hard']),
});
export type RoomSettings = z.infer<typeof roomSettings>;

export const DEFAULT_SETTINGS: RoomSettings = {
  edition: 'classic',
  seats: 4,
  trading: true,
  turnSeconds: 0,
  showScores: false,
  fillWithBots: true,
  botLevel: 'normal',
};
