import { randomUUID } from 'node:crypto';
import { BOT_SETTINGS, BOT_THINKS, type BotLevel, type Ruleset } from '@dough/game-config';
import {
  activePlayer,
  applyAction,
  changeSeat,
  createGame,
  decide,
  eventFor,
  newMemory,
  playerById,
  timeUp,
  viewFor,
  type ApplyResult,
  type BotMemory,
  type GameAction,
  type GameEvent,
  type GameState,
  type PlayerId,
  type PlayerSetup,
} from '@dough/game-engine';
import { showTimeOf, type Clock, type GameUpdate, type Reply, type RoomSettings } from '@dough/shared';
import type { Log } from '../log.ts';

/** The clock of a turn starts a moment after the turn itself, so that the last animation is not on the player's time. */
const TURN_LEAD = 1_200;
/** An offer that nobody answers is turned down after this time. */
const TRADE_ANSWER = 30_000;
/** Without a turn timer, others wait this long for somebody who lost the connection. Then their turns pass by themselves. */
const ABSENT_AFTER = 45_000;
/** With a turn timer the game goes on while everybody is away, but not forever. */
const ALONE_AFTER = 180_000;
/** After an interruption, nobody comes back to a turn with less time than this. */
const FRESH_START = 15_000;
const REMEMBERED_ACTIONS = 200;

/** Everything beside the state of the game that has to survive a restart. */
export interface GameRuntime {
  /** Milliseconds left in the turn, or null without a timer. */
  turnLeft: number | null;
  answered: [string, Reply<{ seq: number }>][];
  memories: Record<PlayerId, BotMemory>;
}

export interface SavedGame {
  id: string;
  rules: Ruleset;
  settings: RoomSettings;
  state: GameState;
  runtime: GameRuntime;
}

/** What a game needs from the world around it. */
export interface Surroundings {
  send(player: PlayerId, update: GameUpdate): void;
  connected(player: PlayerId): boolean;
  changed(game: GameSession): void;
  finished(game: GameSession): void;
  log: Log;
  /** 1 in reality; tests run faster. */
  speed: number;
}

/**
 * One running game. It owns the state: every change goes through here, one after the other, and each player gets only
 * their own view of the result.
 */
export class GameSession {
  readonly id: string;
  readonly rules: Ruleset;
  readonly settings: RoomSettings;
  private current: GameState;
  private readonly around: Surroundings;
  private readonly answered: Map<string, Reply<{ seq: number }>>;
  private readonly memories: Map<PlayerId, BotMemory>;
  /** Since when the others have been waiting for somebody who is not here. */
  private readonly leftAt = new Map<PlayerId, number>();
  private turnEndsAt: number | null = null;
  private tradeEndsAt: number | null = null;
  /** While nobody is there the clock stands still, with this much time left. */
  private frozen: { turnLeft: number | null; since: number } | null;
  private stopped = false;
  private stepTimer: NodeJS.Timeout | undefined;
  private clockTimer: NodeJS.Timeout | undefined;
  private tradeTimer: NodeJS.Timeout | undefined;
  private presenceTimer: NodeJS.Timeout | undefined;

  private constructor(saved: SavedGame, around: Surroundings) {
    this.id = saved.id;
    this.rules = saved.rules;
    this.settings = saved.settings;
    this.current = saved.state;
    this.around = around;
    this.answered = new Map(saved.runtime.answered);
    this.memories = new Map(Object.entries(saved.runtime.memories));
    this.frozen = { turnLeft: saved.runtime.turnLeft, since: Date.now() };
  }

  static start(rules: Ruleset, settings: RoomSettings, players: PlayerSetup[], around: Surroundings): GameSession {
    // The room can switch trading off; the engine then refuses every offer, and the computer players do not try.
    const own = structuredClone(rules);
    if (!settings.trading) own.turn.tradeOffersPerTurn = 0;
    const { state, events } = createGame(own, players, randomUUID() + randomUUID());
    const game = new GameSession({ id: randomUUID(), rules: own, settings, state, runtime: { turnLeft: null, answered: [], memories: {} } }, around);
    game.frozen = null;
    game.startTurnClock(showTimeOf(events));
    around.changed(game);
    for (const p of state.players) game.synchronise(p.id, events);
    for (const p of game.missing()) game.leftAt.set(p.id, Date.now());
    game.next(events);
    game.watchPresence();
    return game;
  }

  /** Continues a game from the database. The clock waits until somebody is back at the table. */
  static resume(saved: SavedGame, around: Surroundings): GameSession {
    return new GameSession(saved, around);
  }

  get state(): Readonly<GameState> {
    return this.current;
  }

  get over(): boolean {
    return this.current.status === 'finished';
  }

  save(): SavedGame {
    const turnLeft = this.frozen ? this.frozen.turnLeft : this.turnEndsAt === null ? null : Math.max(0, this.turnEndsAt - Date.now());
    return { id: this.id, rules: this.rules, settings: this.settings, state: this.current, runtime: { turnLeft, answered: [...this.answered], memories: Object.fromEntries(this.memories) } };
  }

  /** Carries out what a person asks for. The same request twice is done once and answered twice. */
  act(player: PlayerId, actionId: string, action: GameAction): Reply<{ seq: number }> {
    const key = `${player}/${actionId}`;
    const before = this.answered.get(key);
    if (before) return before;
    const reply = this.perform(player, action);
    this.answered.set(key, reply);
    if (this.answered.size > REMEMBERED_ACTIONS) this.answered.delete(this.answered.keys().next().value!);
    return reply;
  }

  private perform(player: PlayerId, action: GameAction): Reply<{ seq: number }> {
    // The rule for a request that arrives together with the end of the time: at the deadline the turn is over, whichever
    // of the two this process looks at first.
    if (this.turnEndsAt !== null && Date.now() >= this.turnEndsAt && !this.over) {
      const late = activePlayer(this.current).id === player;
      this.expire();
      if (late) return { ok: false, error: 'time-up' };
    }
    const result = applyAction(this.rules, this.current, player, action);
    if (!result.ok) return { ok: false, error: result.error };
    this.commit(result);
    return { ok: true, data: { seq: this.current.seq } };
  }

  /** A person leaves for good; the computer takes the chair. */
  replaceByBot(player: PlayerId, level: BotLevel): void {
    if (this.over || playerById(this.current, player).bot) return;
    this.commit({ ok: true, ...changeSeat(this.current, player, level) });
  }

  /** Sends one player everything they may know, for example after a reload. */
  synchronise(player: PlayerId, events: GameEvent[] = []): void {
    this.around.send(player, { ...this.updateFor(player, events), rules: this.rules, sync: true });
  }

  /** Somebody came or went. */
  presenceChanged(player: PlayerId): void {
    if (this.around.connected(player)) this.leftAt.delete(player);
    else if (!this.leftAt.has(player)) this.leftAt.set(player, Date.now());
    if (this.over || this.stopped) return;
    if (this.anyoneHere()) {
      if (this.frozen) this.thaw();
      this.next([]);
    }
    this.watchPresence();
  }

  stop(): void {
    this.stopped = true;
    for (const t of [this.stepTimer, this.clockTimer, this.tradeTimer, this.presenceTimer]) clearTimeout(t);
  }

  // ---------------------------------------------------------- after every change

  private commit({ state, events }: Extract<ApplyResult, { ok: true }>): void {
    const trade = this.current.trade;
    this.current = state;
    if (events.some((e) => e.type === 'turn-started' || e.type === 'setup-turn')) this.startTurnClock();
    if (state.trade?.id !== trade?.id || state.trade?.counters !== trade?.counters) this.startTradeClock();
    if (state.status === 'finished') {
      this.stopClocks();
    }
    this.around.changed(this);
    for (const p of state.players) if (!p.bot) this.around.send(p.id, this.updateFor(p.id, events));
    if (state.status === 'finished') this.around.finished(this);
    else this.next(events);
  }

  private updateFor(player: PlayerId, events: GameEvent[]): GameUpdate {
    return {
      gameId: this.id,
      events: events.map((e) => eventFor(e, player)),
      view: viewFor(this.rules, this.current, player, { showScores: this.settings.showScores }),
      clock: this.clock(),
      sync: false,
    };
  }

  private clock(): Clock {
    return { now: Date.now(), turnEndsAt: this.turnEndsAt, tradeEndsAt: this.tradeEndsAt };
  }

  // ---------------------------------------------------------- time

  private after(ms: number, work: () => void): NodeJS.Timeout {
    return setTimeout(() => {
      if (!this.stopped) work();
    }, ms).unref();
  }

  private startTurnClock(lead = 0): void {
    clearTimeout(this.clockTimer);
    if (!this.settings.turnSeconds) return;
    this.runTurnClock((this.settings.turnSeconds * 1000 + TURN_LEAD + lead) / this.around.speed);
  }

  private runTurnClock(ms: number): void {
    this.turnEndsAt = Date.now() + ms;
    this.clockTimer = this.after(ms, () => this.expire());
  }

  /** The time is over: open offers and unfinished pizzas are dropped without a loss, and the turn passes. */
  private expire(): void {
    clearTimeout(this.clockTimer);
    this.turnEndsAt = null;
    const result = timeUp(this.rules, this.current);
    if (result.ok) this.commit(result);
  }

  private startTradeClock(): void {
    clearTimeout(this.tradeTimer);
    this.tradeEndsAt = null;
    if (!this.current.trade) return;
    const ms = TRADE_ANSWER / this.around.speed;
    this.tradeEndsAt = Date.now() + ms;
    this.tradeTimer = this.after(ms, () => {
      const trade = this.current.trade;
      if (!trade) return;
      const result = applyAction(this.rules, this.current, trade.awaiting, { type: 'answer', accept: false });
      if (result.ok) this.commit(result);
    });
  }

  private stopClocks(): void {
    for (const t of [this.stepTimer, this.clockTimer, this.tradeTimer]) clearTimeout(t);
    this.turnEndsAt = this.tradeEndsAt = null;
  }

  // ---------------------------------------------------------- who is at the table

  private people() {
    return this.current.players.filter((p) => !p.bot);
  }

  private missing() {
    return this.people().filter((p) => !this.around.connected(p.id));
  }

  private anyoneHere(): boolean {
    return this.people().some((p) => this.around.connected(p.id));
  }

  private isAbsent(player: PlayerId): boolean {
    if (this.around.connected(player) || this.settings.turnSeconds) return false;
    const now = Date.now();
    return this.anyoneHere() && now - (this.leftAt.get(player) ?? now) >= ABSENT_AFTER / this.around.speed;
  }

  private watchPresence(): void {
    clearTimeout(this.presenceTimer);
    const gone = this.missing();
    if (!gone.length) return;
    if (this.anyoneHere()) {
      // Look again when the first of them has been away long enough to count as absent.
      const now = Date.now();
      const waits = gone.map((p) => (this.leftAt.get(p.id) ?? now) + ABSENT_AFTER / this.around.speed - now).filter((ms) => ms > 0);
      if (waits.length) this.presenceTimer = this.after(Math.min(...waits) + 20, () => { this.next([]); this.watchPresence(); });
    } else if (!this.settings.turnSeconds) this.freeze();
    else this.presenceTimer = this.after(ALONE_AFTER / this.around.speed, () => !this.anyoneHere() && this.freeze());
  }

  private freeze(): void {
    if (this.frozen || this.over) return;
    this.frozen = { turnLeft: this.turnEndsAt === null ? null : Math.max(0, this.turnEndsAt - Date.now()), since: Date.now() };
    this.stopClocks();
    this.around.changed(this);
  }

  private thaw(): void {
    const { turnLeft, since } = this.frozen!;
    this.frozen = null;
    // The time in which nobody was there to wait does not count against those who come back later.
    for (const p of this.missing()) this.leftAt.set(p.id, Date.now() - Math.max(0, since - (this.leftAt.get(p.id) ?? since)));
    if (turnLeft !== null) this.runTurnClock(Math.max(turnLeft, FRESH_START / this.around.speed));
    this.startTradeClock();
  }

  // ---------------------------------------------------------- computer players

  /** Whoever has to act now, if that is not a person who is here. */
  private actor(): { id: PlayerId; bot: BotLevel | null } | null {
    if (this.over || this.frozen) return null;
    const p = this.current.trade ? playerById(this.current, this.current.trade.awaiting) : activePlayer(this.current);
    return p.bot || this.isAbsent(p.id) ? { id: p.id, bot: p.bot } : null;
  }

  /** Plans the next move of a computer player, once the table has shown what just happened. */
  private next(events: GameEvent[]): void {
    clearTimeout(this.stepTimer);
    const actor = this.actor();
    if (!actor) return;
    const { phase } = this.current.turn;
    const draft = this.current.draft;
    const thinks = this.current.trade ? BOT_THINKS.trade : phase === 'setup' ? BOT_THINKS.setup : phase === 'roll' ? BOT_THINKS.roll : phase === 'seven' ? BOT_THINKS.seven : draft ? BOT_THINKS.add : BOT_THINKS.other;
    this.stepTimer = this.after((showTimeOf(events) + thinks) / this.around.speed, () => this.step());
  }

  private step(): void {
    const actor = this.actor();
    if (!actor) return;
    let result: ApplyResult | null = null;
    if (actor.bot) {
      const memory = this.memories.get(actor.id) ?? newMemory();
      this.memories.set(actor.id, memory);
      // A bot sees what a person in this chair would see, and asks the engine like everybody else.
      const view = viewFor(this.rules, this.current, actor.id, { showScores: this.settings.showScores });
      const action = decide(this.rules, view, BOT_SETTINGS[actor.bot], memory, Math.random);
      result = action && applyAction(this.rules, this.current, actor.id, action);
      if (!result?.ok) this.around.log.error({ game: this.id, action, error: result?.error }, 'a computer player had no legal move');
    }
    if (!result?.ok) {
      result = this.current.trade ? applyAction(this.rules, this.current, actor.id, { type: 'answer', accept: false }) : timeUp(this.rules, this.current);
    }
    if (result.ok) this.commit(result);
  }
}
