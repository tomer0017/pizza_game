import type { PlayerPublic } from '@dough/game-engine';

/** The final order: most customers first, then most coins, then the order of play. */
export const ranking = (players: PlayerPublic[]): PlayerPublic[] => [...players].sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || b.coins - a.coins);
