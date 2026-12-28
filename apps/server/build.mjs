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
  banner: { js: "import { createRequire as __require } from 'node:module'; const require = __require(import.meta.url); import { fileURLToPath as __file } from 'node:url'; import { dirname as __dir } from 'node:path'; const __filename = __file(import.meta.url); const __dirname = __dir(__filename);" },
});
