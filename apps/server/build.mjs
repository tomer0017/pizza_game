// Bundles the server and everything it needs into one file, so production has nothing to install.
import { build } from 'esbuild';

await build({
  entryPoints: [new URL('./src/main.ts', import.meta.url).pathname.replaceAll('%20', ' ')].map(decodeURIComponent),
  outfile: decodeURIComponent(new URL('./dist/server.mjs', import.meta.url).pathname),
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  sourcemap: true,
  minifySyntax: true,
  legalComments: 'none',
  // Optional native add-ons; the packages work without them.
  external: ['pg-native', 'bufferutil', 'utf-8-validate'],
  // Some packages still expect the names that only CommonJS modules have.
  banner: {
    js: [
      "import { createRequire as doughCreateRequire } from 'node:module';",
      "import { fileURLToPath as doughPathOf } from 'node:url';",
      "import { dirname as doughFolderOf } from 'node:path';",
      'const require = doughCreateRequire(import.meta.url);',
      'const __filename = doughPathOf(import.meta.url);',
      'const __dirname = doughFolderOf(__filename);',
    ].join(' '),
  },
});
