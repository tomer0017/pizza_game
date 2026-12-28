// Runs independent checks at the same time and shows the output of each in one piece.
import { spawn } from 'node:child_process';

const TASKS = {
  typecheck: ['packages/game-config', 'packages/game-engine', 'packages/shared', 'apps/server', 'apps/client', '.'].map((p) => [p, `npx tsc -p ${p}/tsconfig.json`]),
  test: [
    ['types', 'npm run typecheck'],
    ['lint', 'npm run lint'],
    ['unit tests', 'npm run test:unit'],
    ['integration tests', 'npm run test:integration'],
  ],
};

const tasks = TASKS[process.argv[2]];
if (!tasks) throw new Error(`usage: parallel.mjs ${Object.keys(TASKS).join(' | ')}`);
const results = await Promise.all(
  tasks.map(
    ([name, command]) =>
      new Promise((done) => {
        const started = Date.now();
        let output = '';
        const child = spawn(command, { shell: true, env: { ...process.env, FORCE_COLOR: '1' } });
        child.stdout.on('data', (d) => (output += d));
        child.stderr.on('data', (d) => (output += d));
        child.on('close', (code) => {
          console.log(`\n${code ? '✗' : '✓'} ${name} (${((Date.now() - started) / 1000).toFixed(1)} s)${output.trim() ? `\n${output.trimEnd()}` : ''}`);
          done(code);
        });
      }),
  ),
);
process.exit(results.some(Boolean) ? 1 : 0);
