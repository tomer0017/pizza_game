import { BOT_SETTINGS, rulesetFor, type BotLevel, type Edition, type Ruleset } from '@dough/game-config';
import { brokenInvariants, createGame, decide, newMemory, nextUint, performAction, score, seedRng, viewFor, waysOf, type GameState } from './engine.ts';

export interface GameSpec {
  edition: Edition;
  levels: BotLevel[];
  seed: string;
  showScores: boolean;
  /** Tries other balance values without touching the real configuration. */
  tweak?: (rules: Ruleset) => void;
}

export interface GameReport {
  spec: Omit<GameSpec, 'tweak'>;
  rounds: number;
  turns: number;
  actions: number;
  winnerSeat: number;
  winnerLevel: BotLevel;
  scores: number[];
  reason: GameState['endReason'];
  firstServeRound: number;
  kinds: Record<string, number>;
  /** Production of each seat at the start, in ways out of 36. */
  start: number[];
  shortages: number;
  bankLow: number;
  problems: string[];
}

/** No real game comes close to this many actions; reaching it means that something loops. */
const ACTION_LIMIT = 20_000;

export function playGame(spec: GameSpec): GameReport {
  const rules = structuredClone(rulesetFor(spec.edition));
  spec.tweak?.(rules);
  const { state } = createGame(rules, spec.levels.map((level, i) => ({ id: `p${i}`, name: `p${i}`, avatar: '', bot: level })), spec.seed);
  const dice = seedRng(`${spec.seed}/bots`);
  const random = () => nextUint(dice) / 0x1_0000_0000;
  const memories = new Map(state.players.map((p) => [p.id, newMemory()]));
  const kinds: Record<string, number> = {};
  const problems: string[] = [];
  let start: number[] = [];
  let actions = 0;
  let firstServeRound = 0;
  let shortages = 0;
  let bankLow = state.bank.coins;
  while (state.status === 'playing') {
    if (++actions > ACTION_LIMIT) {
      problems.push(`still running after ${ACTION_LIMIT} actions`);
      break;
    }
    const actor = state.trade ? state.players.find((p) => p.id === state.trade!.awaiting)! : state.players[state.turn.player]!;
    const action = decide(rules, viewFor(rules, state, actor.id, { showScores: spec.showScores }), BOT_SETTINGS[actor.bot!], memories.get(actor.id)!, random);
    if (!action) {
      problems.push(`${actor.id} has nothing to do in phase ${state.turn.phase}`);
      break;
    }
    kinds[action.type] = (kinds[action.type] ?? 0) + 1;
    const seq = state.seq;
    // A bot that proposes an illegal action is a bug, so the error is not caught here.
    const events = performAction(rules, state, actor.id, action);
    if (state.seq !== seq + 1) problems.push('the sequence number did not go up by one');
    for (const e of events) {
      if (e.type === 'turn-started' && e.turn === 1) start = state.players.map((p) => Object.values(p.suppliers).flat().reduce((sum, n) => sum + waysOf(n), 0));
      if (e.type === 'suppliers-paid' && e.short.length) shortages++;
      if (e.type === 'pizza-served' && !firstServeRound) firstServeRound = state.turn.round;
      if (e.type === 'card-played') kinds[`card:${e.kind}`] = (kinds[`card:${e.kind}`] ?? 0) + 1;
      if (e.type === 'trade-accepted') kinds['trade:accepted'] = (kinds['trade:accepted'] ?? 0) + 1;
    }
    bankLow = Math.min(bankLow, state.bank.coins);
    problems.push(...brokenInvariants(rules, state));
    if (problems.length) break;
  }
  const winnerSeat = state.players.findIndex((p) => p.id === state.winner);
  const { tweak: _tweak, ...plain } = spec;
  return {
    spec: plain, rounds: state.turn.round, turns: state.turn.number, actions, winnerSeat, winnerLevel: state.players[winnerSeat]?.bot ?? 'easy',
    scores: state.players.map(score), reason: state.endReason, firstServeRound, kinds, start, shortages, bankLow, problems,
  };
}
