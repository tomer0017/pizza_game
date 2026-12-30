import { CLASSIC_RULES as RULES, rulesetFor } from '@dough/game-config';
import { describe, expect, it } from 'vitest';
import { activePlayer, applyAction, brokenInvariants, createGame, timeUp, viewFor, type GameAction, type GameState, type RuleErrorCode } from '../src/index.ts';

const seats = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: '', avatar: '', bot: null }));
const begin = (n = 4, seed = 'setup', rules = RULES) => createGame(rules, seats(n), seed).state;
const meOf = (s: GameState) => activePlayer(s);
function act(state: GameState, action: GameAction, player = meOf(state).id): GameState {
  const result = applyAction(RULES, state, player, action);
  if (!result.ok) throw new Error(`${action.type} was refused: ${result.error}`);
  expect(brokenInvariants(RULES, result.state)).toEqual([]);
  return result.state;
}
function refusal(state: GameState, action: GameAction, player = meOf(state).id): RuleErrorCode | null {
  const result = applyAction(RULES, state, player, action);
  return result.ok ? null : result.error;
}
const total = (dice: [number, number] | undefined) => (dice ? dice[0] + dice[1] : 0);

describe('before the first turn', () => {
  it.each([2, 3, 4, 5])('three more numbers than the %i players lie face up', (n) => {
    for (const edition of ['classic', 'expanded'] as const) {
      const rules = rulesetFor(edition);
      const state = begin(n, 'open', rules);
      expect(state.setup!.open).toHaveLength(n + 3);
      expect(state.players.every((p) => p.coins === 4 && Object.values(p.stock).every((x) => !x) && Object.values(p.suppliers).flat().length === 0)).toBe(true);
      expect(brokenInvariants(rules, state)).toEqual([]);
    }
  });

  it('whoever rolls the highest total begins, and a tie is rolled again by those who tied', () => {
    let ties = 0;
    for (let i = 0; i < 300; i++) {
      const state = begin(4, `rolls-${i}`);
      const { rolls } = state.setup!;
      const first = state.players[0]!.id;
      let left = Object.keys(rolls);
      for (let round = 0; left.length > 1; round++) {
        const top = Math.max(...left.map((id) => total(rolls[id]![round])));
        left = left.filter((id) => total(rolls[id]![round]) === top);
        if (left.length > 1) ties++;
      }
      expect(left).toEqual([first]);
    }
    expect(ties).toBeGreaterThan(10);
  });

  it('one face-up number, two from the pile, and one base ingredient as a gift', () => {
    let s = begin();
    const [me, next] = s.players;
    const wanted = s.setup!.open[2]!;
    expect(refusal(s, { type: 'roll' })).toBe('choose-first');
    expect(refusal(s, { type: 'take-gift', ingredient: 'dough' })).toBe('choose-first');
    expect(refusal(s, { type: 'take-number', slot: 0 }, next!.id)).toBe('not-your-turn');
    s = act(s, { type: 'take-number', slot: 2 });
    expect(s.setup).toMatchObject({ hand: [wanted] });
    expect(s.setup!.open[2]).toBeNull();
    // It has to find its place before anything else is taken.
    expect(refusal(s, { type: 'take-number', slot: null })).toBe('choose-first');
    s = act(s, { type: 'place-number', number: wanted, ingredient: 'cheese' });
    // A second face-up number is not allowed, and a number that lies cannot be moved.
    expect(refusal(s, { type: 'take-number', slot: 0 })).toBe('no-number');
    expect(refusal(s, { type: 'place-number', number: wanted, ingredient: 'dough' })).toBe('nothing-to-choose');
    s = act(s, { type: 'take-number', slot: null });
    s = act(s, { type: 'take-number', slot: null });
    expect(s.setup!.hand).toHaveLength(2);
    const [a, b] = s.setup!.hand as [number, number];
    expect(refusal(s, { type: 'place-number', number: a, ingredient: 'cheese' })).toBe('supplier-full');
    expect(refusal(s, { type: 'place-number', number: 7, ingredient: 'dough' })).toBe('no-number');
    s = act(s, { type: 'place-number', number: b, ingredient: 'dough' });
    // The last one goes to the only supplier left.
    expect(meOf(s)).toMatchObject({ id: me!.id, suppliers: { cheese: [wanted], dough: [b], sauce: [a] } });
    expect(refusal(s, { type: 'take-gift', ingredient: 'olive' })).toBe('unknown-ingredient');
    s = act(s, { type: 'take-gift', ingredient: 'sauce' });
    expect(s.players[0]!.stock).toEqual({ sauce: 1 });
    expect(meOf(s).id).toBe(next!.id);
    expect(s.turn.phase).toBe('setup');
  });

  it('all three numbers may come from the pile', () => {
    let s = begin();
    s = act(s, { type: 'take-number', slot: null });
    s = act(s, { type: 'place-number', number: s.setup!.hand[0]!, ingredient: 'dough' });
    expect(refusal(s, { type: 'take-number', slot: 0 })).toBe('no-number');
    expect(s.setup!.open.every((n) => n !== null)).toBe(true);
  });

  it('ends with three numbers and one ingredient for everybody, and the highest roll begins', () => {
    for (let i = 0; i < 40; i++) {
      let s = begin(2 + (i % 4), `end-${i}`);
      const first = meOf(s).id;
      // Nobody decides anything in time.
      for (let k = 0; s.setup; k++) {
        expect(k).toBeLessThan(5);
        const result = timeUp(RULES, s);
        if (!result.ok) throw new Error(result.error);
        s = result.state;
        expect(brokenInvariants(RULES, s)).toEqual([]);
      }
      expect(s.turn).toMatchObject({ phase: 'roll', number: 1, round: 1, player: 0 });
      expect(meOf(s).id).toBe(first);
      expect(s.numbers.market).toHaveLength(3);
      for (const p of s.players) {
        expect(Object.values(p.suppliers).map((n) => n.length)).toEqual([1, 1, 1]);
        expect(Object.values(p.stock).reduce((x, n) => x + n, 0)).toBe(1);
      }
    }
  });

  it('is open to everybody, and only the player whose turn it is may choose', () => {
    const s = begin();
    const [me, other] = s.players;
    const mine = viewFor(RULES, s, me!.id, { showScores: false });
    const theirs = viewFor(RULES, s, other!.id, { showScores: false });
    expect(mine.setup).toEqual(theirs.setup);
    expect(mine.setup!.step).toBe('take');
    expect([mine.legal.setup, theirs.legal.setup]).toEqual([true, false]);
    // The pile is face down for everybody.
    expect(JSON.stringify(mine)).not.toContain('"deck"');
  });
});
