/**
 * Plays complete games between computer players and checks every rule of conservation after every action.
 *   npm run simulate -- [--games 1200] [--seed name] [--json file] [--set turn.yieldPerNumber=1 economy.numberPrice=3 ...]
 */
import { availableParallelism } from 'node:os';
import { writeFileSync } from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import type { BotLevel, Edition, Ruleset } from '@dough/game-config';
import { playGame, type GameReport, type GameSpec } from './play.ts';

type Job = Omit<GameSpec, 'tweak'>;

function tweakFrom(sets: string[]): ((rules: Ruleset) => void) | undefined {
  if (!sets.length) return undefined;
  return (rules) => {
    for (const set of sets) {
      const [path, value] = set.split('=') as [string, string];
      const [group, key] = path.split('.') as [string, string];
      (rules as unknown as Record<string, Record<string, unknown>>)[group]![key] = JSON.parse(value);
    }
  };
}

if (!isMainThread) {
  const { jobs, sets } = workerData as { jobs: Job[]; sets: string[] };
  const tweak = tweakFrom(sets);
  const reports: GameReport[] = [];
  for (const job of jobs) {
    try {
      reports.push(playGame({ ...job, tweak }));
    } catch (error) {
      reports.push({ spec: job, problems: [`crashed: ${(error as Error).stack}`] } as unknown as GameReport);
    }
  }
  parentPort!.postMessage(reports);
} else {
  const argv = process.argv.slice(2);
  const option = (name: string, fallback: string) => (argv.includes(`--${name}`) ? argv[argv.indexOf(`--${name}`) + 1]! : fallback);
  const games = Number(option('games', '1200'));
  const seed = option('seed', 'district');
  const sets = argv.includes('--set') ? argv.slice(argv.indexOf('--set') + 1).filter((a) => a.includes('=')) : [];

  // Every number of players in both editions, with equal bots and with every mix of levels.
  const mixes: BotLevel[] = ['easy', 'normal', 'hard'];
  const jobs: Job[] = Array.from({ length: games }, (_, i) => {
    const count = 2 + (i % 4);
    const edition: Edition = Math.floor(i / 4) % 2 ? 'expanded' : 'classic';
    const style = Math.floor(i / 8) % 4;
    const levels = Array.from({ length: count }, (_x, seat) => (style < 3 ? mixes[style]! : mixes[(seat + Math.floor(i / 32)) % 3]!));
    return { edition, levels, seed: `${seed}-${i}`, showScores: i % 2 === 0 };
  });

  const started = Date.now();
  const threads = Math.max(1, Math.min(6, availableParallelism() - 2));
  const parts = await Promise.all(
    Array.from({ length: threads }, (_, w) =>
      new Promise<GameReport[]>((resolve, reject) => {
        const worker = new Worker(new URL(import.meta.url), { workerData: { jobs: jobs.filter((_j, i) => i % threads === w), sets } });
        worker.once('message', resolve);
        worker.once('error', reject);
      }),
    ),
  );
  const reports = parts.flat();
  const bad = reports.filter((r) => r.problems.length);
  const good = reports.filter((r) => !r.problems.length);
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);
  const quantile = (xs: number[], q: number) => [...xs].sort((a, b) => a - b)[Math.floor(q * (xs.length - 1))] ?? 0;
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

  console.log(`${reports.length} games in ${((Date.now() - started) / 1000).toFixed(1)}s on ${threads} threads; ${bad.length} with problems; ${good.reduce((s, r) => s + r.actions, 0)} actions checked`);
  for (const r of bad.slice(0, 5)) console.log('PROBLEM', JSON.stringify(r.spec), r.problems.slice(0, 3));
  console.log('ended by', Object.entries(Object.groupBy(good, (r) => r.reason ?? 'none')).map(([k, v]) => `${k}: ${v!.length}`).join(', '));

  const rows: Record<string, unknown>[] = [];
  for (const edition of ['classic', 'expanded'] as const)
    for (const count of [2, 3, 4, 5]) {
      const set = good.filter((r) => r.spec.edition === edition && r.spec.levels.length === count);
      const normal = set.filter((r) => r.spec.levels.every((l) => l === 'normal'));
      const equal = set.filter((r) => new Set(r.spec.levels).size === 1);
      rows.push({
        edition, players: count, games: set.length,
        rounds: mean(set.map((r) => r.rounds)).toFixed(1), 'p10–p90': `${quantile(set.map((r) => r.rounds), 0.1)}–${quantile(set.map((r) => r.rounds), 0.9)}`,
        'normal rounds': mean(normal.map((r) => r.rounds)).toFixed(1), 'first pizza': mean(set.map((r) => r.firstServeRound)).toFixed(1),
        'first wins': pct(mean(equal.map((r) => (r.winnerSeat === 0 ? 1 : 0)))), fair: pct(1 / count),
        'loser score': mean(set.map((r) => mean(r.scores.filter((_s, i) => i !== r.winnerSeat)))).toFixed(1), 'bank low': Math.min(...set.map((r) => r.bankLow)),
      });
    }
  console.table(rows);
  const mixed = good.filter((r) => new Set(r.spec.levels).size > 1);
  const share = (level: BotLevel) => {
    const expected = mean(mixed.map((r) => r.spec.levels.filter((l) => l === level).length / r.spec.levels.length));
    return `${level}: ${pct(mean(mixed.map((r) => (r.winnerLevel === level ? 1 : 0))))} of wins with ${pct(expected)} of the seats`;
  };
  console.log(`mixed tables (${mixed.length}):`, mixes.map(share).join(' | '));
  for (const count of [2, 3, 4, 5]) {
    const equal = good.filter((r) => r.spec.levels.length === count && new Set(r.spec.levels).size === 1);
    const error = Math.sqrt((1 / count) * (1 - 1 / count) / (equal.length || 1));
    console.log(`${count} equal players, wins by seat:`, Array.from({ length: count }, (_, seat) => pct(mean(equal.map((r) => (r.winnerSeat === seat ? 1 : 0))))).join(' '), `(fair ${pct(1 / count)} ± ${pct(2 * error)}, ${equal.length} games)`);
  }
  const perPlayer = (kind: string) => mean(good.map((r) => (r.kinds[kind] ?? 0) / r.spec.levels.length)).toFixed(1);
  console.log(`bought per player and game: ${perPlayer('buy-supplier')} suppliers, ${perPlayer('buy-number')} numbers, ${perPlayer('buy-card')} cards; ${perPlayer('exchange')} exchanges, ${perPlayer('trade:accepted')} trades`);
  const totals: Record<string, number> = {};
  for (const r of good) for (const [k, n] of Object.entries(r.kinds)) totals[k] = (totals[k] ?? 0) + n / good.length;
  console.log('per game:', Object.entries(totals).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n.toFixed(1)}`).join(', '));
  if (argv.includes('--json')) writeFileSync(option('json', ''), JSON.stringify({ games: reports.length, problems: bad.length, rows, totals, seed }, null, 2));
  process.exitCode = bad.length ? 1 : 0;
}
