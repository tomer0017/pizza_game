import type { IngredientId, Ruleset } from '@dough/game-config';
import type { GameAction, GameView, PlayerId } from '@dough/game-engine';
import { BOT_NAMES, type AvatarId } from '@dough/shared';
import { create } from 'zustand';
import { usePrefs } from '../lib/prefs.ts';
import { words } from '../i18n/index.ts';

export type Panel = { kind: 'shop' } | { kind: 'bank' } | { kind: 'trade'; with?: PlayerId } | { kind: 'hand' } | { kind: 'rival'; id: PlayerId } | { kind: 'menu' } | { kind: 'orders' };

/** The thing in the middle of the table that everybody should look at. */
export type Spot =
  | { kind: 'card'; card: string; by: PlayerId; rival?: PlayerId; ingredient?: IngredientId }
  | { kind: 'banner'; text: string; tone: 'mine' | 'other' | 'start' }
  | null;

export interface TableState {
  gameId: string | null;
  rules: Ruleset | null;
  /** What the screen shows. It follows the server's view as the animations go on. */
  view: GameView | null;
  /** The server's clock minus ours, and when things end on the server's clock. */
  skew: number;
  turnEndsAt: number | null;
  tradeEndsAt: number | null;
  /** What is still in the air: added to the numbers on the screen until it lands. Keys like `id/coins`. */
  air: Record<string, number>;
  dice: { values: [number, number] | null; rolling: boolean; /** Goes up with every roll. */ roll: number };
  /** The number that was just rolled; its suppliers glow. */
  lit: number | null;
  /** Things that were just changed and flash for a moment. */
  flash: Record<string, number>;
  spot: Spot;
  caption: string;
  /** The pizza that is being carried to its customer. */
  serving: { player: PlayerId; target: 'personal' | 'central' } | null;
  happy: string | null;
  panel: Panel | null;
  /** An action of this player that the table has not shown yet. */
  waiting: boolean;
  intro: boolean;
}

export const emptyTable: TableState = {
  gameId: null, rules: null, view: null, skew: 0, turnEndsAt: null, tradeEndsAt: null, air: {}, dice: { values: null, rolling: false, roll: 0 }, lit: null, flash: {}, spot: null, caption: '', serving: null, happy: null, panel: null,
  waiting: false, intro: false,
};
export const useTable = create<TableState>(() => emptyTable);

export const openPanel = (panel: Panel | null): void => useTable.setState({ panel });

/** Windows for doing something on one's own turn. The others are for looking and may stay open while the table goes on. */
const FOR_ACTING: readonly Panel['kind'][] = ['shop', 'bank', 'trade', 'orders'];

/**
 * The window that stays when the turn passes. Whoever is asked to do something needs the table, so then only the menu
 * stays: it must never disappear under a finger that is about to leave the game or to turn the sound off.
 */
export const staysOpen = (panel: Panel | null, mine: boolean): Panel | null => (panel && (mine ? panel.kind === 'menu' : !FOR_ACTING.includes(panel.kind)) ? panel : null);

export const nameOf = (player: { name: string; avatar: string; bot: unknown }, locale = usePrefs.getState().locale): string => {
  const known = BOT_NAMES[player.avatar as AvatarId];
  // Computer players are called by their name in the language of whoever looks at them.
  return player.bot && known && Object.values(known).includes(player.name) ? known[locale] : player.name;
};
/** A player's name as the local player reads it. */
export function who(id: PlayerId): string {
  const { view } = useTable.getState();
  if (!view) return '';
  if (id === view.you) return words().common.you;
  const player = view.players.find((p) => p.id === id);
  return player ? nameOf(player) : '';
}

export type Act = (action: GameAction) => Promise<boolean>;
