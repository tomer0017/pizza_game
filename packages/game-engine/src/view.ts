import type { BotLevel, IngredientId, Ruleset } from '@dough/game-config';
import { legalFor, type Legal } from './legal.ts';
import { activePlayer, score } from './lookup.ts';
import { setupStep } from './setup.ts';
import type { Choice, Draft, GameState, Phase, PlayerId, PlayerStats, Setup, SetupStep, Stock, Suppliers, Trade } from './state.ts';
import { cardsLeft, customersLeft, numbersLeft } from './table.ts';

export interface PlayerPublic {
  id: PlayerId;
  name: string;
  avatar: string;
  bot: BotLevel | null;
  coins: number;
  stock: Stock;
  suppliers: Suppliers;
  order: string | null;
  closed: number;
  /** How many hidden cards this player holds; never which ones. */
  cards: number;
  /** Satisfied customers, or null while the room keeps the rivals' scores secret. */
  score: number | null;
  /** The satisfied customers themselves, shown when the game is over. */
  served: string[] | null;
  stats: PlayerStats | null;
}

/** What one player is allowed to know. This, and never the full state, is what leaves the server. */
export interface GameView {
  seq: number;
  status: 'playing' | 'finished';
  you: PlayerId;
  /** In the order of play. */
  players: PlayerPublic[];
  turn: { player: PlayerId; number: number; round: number; phase: Phase; dice: [number, number] | null };
  /** The preparation, which everybody can watch. Null as soon as the game itself has begun. */
  setup: (Setup & { step: SetupStep }) | null;
  central: string | null;
  market: number[];
  bank: { coins: number; stock: Stock; suppliers: Stock; cards: number; numbers: number; customers: number };
  draft: Draft | null;
  trade: Trade | null;
  /** The card that waits for the player's decision; only its owner can see it. */
  choice: Choice | null;
  hand: string[];
  legal: Legal;
  winner: PlayerId | null;
  endReason: 'customers' | 'rounds' | null;
}

export interface ViewOptions {
  showScores: boolean;
}

export function viewFor(rules: Ruleset, state: GameState, viewer: PlayerId, options: ViewOptions): GameView {
  const me = state.players.find((p) => p.id === viewer);
  if (!me) throw new Error('only a player of this game has a view of it');
  const over = state.status === 'finished';
  const { turn, bank } = state;
  return {
    seq: state.seq,
    status: state.status,
    you: viewer,
    players: state.players.map((p) => {
      const open = over || options.showScores || p.id === viewer;
      return {
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        bot: p.bot,
        coins: p.coins,
        stock: p.stock,
        suppliers: p.suppliers,
        order: p.order,
        closed: p.closed,
        cards: p.hand.length,
        score: open ? score(p) : null,
        served: over ? p.served : null,
        stats: over ? p.stats : null,
      };
    }),
    turn: { player: activePlayer(state).id, number: turn.number, round: turn.round, phase: turn.phase, dice: turn.dice },
    setup: state.setup ? { ...state.setup, step: setupStep(activePlayer(state).suppliers, state.setup.hand) } : null,
    central: state.customers.central,
    market: state.numbers.market,
    bank: { coins: bank.coins, stock: bank.stock, suppliers: bank.suppliers, cards: cardsLeft(state), numbers: numbersLeft(state), customers: customersLeft(state) },
    draft: state.draft,
    trade: state.trade,
    choice: activePlayer(state).id === viewer ? state.choice : null,
    hand: me.hand,
    legal: legalFor(rules, state, viewer),
    winner: state.winner,
    endReason: state.endReason,
  };
}

export const ownedSuppliers = (player: Pick<PlayerPublic, 'suppliers'>): IngredientId[] => Object.keys(player.suppliers) as IngredientId[];
