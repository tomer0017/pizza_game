import { BOT_SETTINGS, type BotLevel, type Edition } from '@dough/game-config';
import { describe, expect, it } from 'vitest';
import { applyAction, brokenInvariants, createGame, decide, newMemory, nextUint, seedRng, viewFor } from '../src/index.ts';

function play(edition: Edition, levels: BotLevel[], seed: string) {
  const { rules, state: first } = setup(edition, levels, seed);
  let state = first;
  const rng = seedRng(`${seed}/bots`);
  const memories = new Map(state.players.map((p) => [p.id, newMemory()]));
  let actions = 0;
  while (state.status === 'playing') {
    const actor = state.trade ? state.trade.awaiting : state.players[state.turn.player]!.id;
    const bot = state.players.find((p) => p.id === actor)!.bot!;
    const action = decide(rules, viewFor(rules, state, actor, { showScores: false }), BOT_SETTINGS[bot], memories.get(actor)!, () => nextUint(rng) / 2 ** 32);
    if (!action || ++actions > 5000) throw new Error(`${seed} is stuck after ${actions} actions`);
    const result = applyAction(rules, state, actor, action);
    if (!result.ok) throw new Error(`${bot} bot tried an illegal ${action.type}: ${result.error}`);
    expect(brokenInvariants(rules, result.state)).toEqual([]);
    state = result.state;
  }
  return state;
}

function setup(edition: Edition, levels: BotLevel[], seed: string) {
  const rules = edition === 'classic' ? CLASSIC : EXPANDED;
  return { rules, state: createGame(rules, levels.map((bot, i) => ({ id: `p${i}`, name: '', avatar: '', bot })), seed).state };
}
import { CLASSIC_RULES as CLASSIC, EXPANDED_RULES as EXPANDED } from '@dough/game-config';

describe('computer players', () => {
  it.each([2, 3, 4, 5])('finish complete games of %i with legal moves only', (count) => {
    for (const edition of ['classic', 'expanded'] as const)
      for (const level of ['easy', 'normal', 'hard'] as const) {
        const end = play(edition, Array<BotLevel>(count).fill(level), `${edition}-${level}-${count}`);
        expect(end.endReason).toBe('customers');
      }
  });

  it('play better on a higher level', () => {
    const wins: Record<BotLevel, number> = { easy: 0, normal: 0, hard: 0 };
    for (let i = 0; i < 60; i++) {
      const levels = (['easy', 'normal', 'hard'] as const).map((_, k, all) => all[(k + i) % 3]!);
      const end = play('classic', levels, `levels-${i}`);
      wins[end.players.find((p) => p.id === end.winner)!.bot!] += 1;
    }
    expect(wins.easy).toBeLessThan(wins.normal);
    expect(wins.easy).toBeLessThan(wins.hard);
  });

  it('have nothing to do when it is not their turn', () => {
    const { rules, state } = setup('classic', ['hard', 'hard'], 'idle');
    const waiting = state.players[1]!.id;
    expect(decide(rules, viewFor(rules, state, waiting, { showScores: false }), BOT_SETTINGS.hard, newMemory(), () => 0.5)).toBeNull();
  });
});
