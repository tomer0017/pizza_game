import { randomUUID } from 'node:crypto';
import { BOT_SETTINGS, type ActionKind, type Ruleset } from '@dough/game-config';
import { activePlayer, applyAction, createGame, dealOut, decide, newMemory, viewFor, type GameState, type GameView } from '@dough/game-engine';
import type { Room, Rooms } from '../../apps/server/src/rooms/rooms.ts';
import { GameSession, type Surroundings } from '../../apps/server/src/rooms/game.ts';

const mayBake = (v: GameView) => v.legal.yourTurn && v.turn.phase === 'main' && !v.draft && !v.legal.orders.personal.blocked && !v.legal.orders.personal.missing.length;

/** Moments of a game that a test can ask for, seen by one player. */
const MOMENTS = {
  /** My turn, dice rolled, something in my hand. */
  main: (v: GameView) => v.legal.yourTurn && v.turn.phase === 'main' && !v.draft && v.hand.length > 0,
  roll: (v: GameView) => v.legal.roll,
  seven: (v: GameView) => v.legal.seven,
  /** I have everything for a pizza. */
  bake: mayBake,
  /** A rival is in the middle of a pizza. */
  watch: (v: GameView) => !v.legal.yourTurn && (v.draft?.placed.length ?? 0) >= 3,
  /** Something to swap at the bank. */
  exchange: (v: GameView) => v.legal.yourTurn && v.turn.phase === 'main' && !v.draft && v.legal.exchange.length > 0,
  hand: (v: GameView) => v.legal.yourTurn && v.turn.phase === 'main' && !v.draft && v.hand.length >= 3,
  /** One customer away from winning, with the pizza for it. */
  lastPizza: (v: GameView) => mayBake(v) && v.players.find((p) => p.id === v.you)!.score === 9,
} satisfies Record<string, (view: GameView) => boolean>;
export type Moment = keyof typeof MOMENTS;

/** The parts of the rooms that only they themselves use otherwise. */
interface Inside {
  surroundings(room: Room): Surroundings;
  changed(room: Room): void;
  saveGame(room: Room, game: GameSession): void;
}

export interface Wish {
  moment: Moment;
  /** Not before this turn. */
  from?: number;
  /** Cards this player should hold and be able to play; they come out of the deck. */
  hand?: ActionKind[];
  /** What this player has to spend. */
  coins?: number;
  /**
   * The fullest table there can be: three long numbers at every supplier, two digits everywhere, everybody closed, and
   * this many kinds of ingredients on every shelf.
   */
  full?: number;
}

/** Exchanges the hand of a player for certain cards from the deck. */
function handOf(state: GameState, rules: Ruleset, userId: string, kinds: ActionKind[]): GameState {
  if (!kinds.length) return state;
  const next = structuredClone(state);
  const me = next.players.find((p) => p.id === userId)!;
  next.actions.deck.push(...me.hand.splice(0));
  for (const kind of kinds) {
    const at = next.actions.deck.findIndex((id) => rules.actionCards.find((c) => c.id === id)!.kind === kind);
    me.hand.push(...next.actions.deck.splice(at, 1));
  }
  return next;
}

function overfill(state: GameState, rules: Ruleset, kinds: number): GameState {
  const next = structuredClone(state);
  for (const p of next.players) {
    for (const [i, { id }] of rules.ingredients.entries()) {
      p.stock[id] = i < kinds ? 12 : 0;
      p.suppliers[id] = [10, 11, 12];
    }
    p.coins = 48;
    p.closed = 1;
  }
  return next;
}

/** The people at the table go on with this state of the game. */
function putOnTable(rooms: Rooms, room: Room, state: GameState): void {
  const inside = rooms as unknown as Inside;
  const { rules, settings } = room.game!;
  room.game!.stop();
  const around = inside.surroundings(room);
  const turnLeft = settings.turnSeconds ? (settings.turnSeconds * 1000) / around.speed : null;
  room.game = GameSession.resume({ id: randomUUID(), rules, settings, state, runtime: { turnLeft, answered: [], memories: {} } }, around);
  room.gameId = room.game.id;
  room.seats = state.players.map((p) => room.seats.find((s) => s.id === p.id)!);
  inside.changed(room);
  inside.saveGame(room, room.game);
  for (const s of room.seats) if (!s.bot) rooms.connected(s.id);
}

/** Chooses the opening numbers for everybody, for tests that are not about them. */
export function deal(rooms: Rooms, code: string): void {
  const room = rooms.find(code)!;
  if (room.game!.state.setup) putOnTable(rooms, room, dealOut(room.game!.rules, room.game!.state as GameState).state);
}

/** Lets computer heads play this room's game up to a certain moment and then hands it to the people at the table. */
export function prepare(rooms: Rooms, code: string, userId: string, { moment, from = 1, hand = [], coins, full = 0 }: Wish): GameState {
  const room = rooms.find(code)!;
  const { rules, id } = room.game!;
  const setup = room.seats.map(({ id, name, avatar, bot }) => ({ id, name, avatar, bot }));
  for (let attempt = 0; attempt < 400; attempt++) {
    let { state } = createGame(rules, setup, `${moment}-${attempt}`);
    const memories = new Map(setup.map((p) => [p.id, newMemory()]));
    let found = false;
    for (let i = 0; i < 6000 && state.status === 'playing'; i++) {
      if (state.turn.number >= from && MOMENTS[moment](viewFor(rules, state, userId, { showScores: true }))) {
        const dealt = handOf(state, rules, userId, hand);
        const { cards } = viewFor(rules, dealt, userId, { showScores: true }).legal;
        found = !hand.length || Object.values(cards).every((c) => !c.blocked);
        if (found) {
          state = dealt;
          break;
        }
      }
      const actor = state.trade ? state.trade.awaiting : activePlayer(state).id;
      const action = decide(rules, viewFor(rules, state, actor, { showScores: true }), BOT_SETTINGS.hard, memories.get(actor)!, () => 0.4)!;
      const result = applyAction(rules, state, actor, action);
      if (!result.ok) throw new Error(result.error);
      state = result.state;
    }
    if (!found) continue;
    if (coins !== undefined) {
      state = structuredClone(state);
      state.players.find((p) => p.id === userId)!.coins = coins;
    }
    if (full) state = overfill(state, rules, full);
    putOnTable(rooms, room, state);
    return state;
  }
  throw new Error(`no game with the moment "${moment}" for ${id}`);
}
