import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/**
 * After the build: writes the list of files into the service worker, and a compressed copy next to every text file so
 * the server does not have to compress anything itself.
 */
function finish(): Plugin {
  let folder = '';
  return {
    name: 'finish',
    apply: 'build',
    configResolved(config) {
      folder = join(config.root, config.build.outDir);
    },
    closeBundle() {
      const files = readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((f) => statSync(join(folder, f)).isFile());
      const urls = files.map((f) => `/${relative(folder, join(folder, f)).replaceAll('\\', '/')}`);
      // The first visit loads what every game needs. Pictures of customers and cards are kept when they are first seen.
      const shell = urls.filter((u) => /\.(js|css|woff2)$/.test(u) && u.startsWith('/assets/') && !/latin-ext|cyrillic|arabic/.test(u));
      const sw = join(folder, 'sw.js');
      const version = String(shell.reduce((h, u) => (Math.imul(h, 31) + [...u].reduce((a, c) => (a * 33 + c.charCodeAt(0)) | 0, 7)) | 0, 17) >>> 0);
      writeFileSync(sw, readFileSync(sw, 'utf8').replace('__VERSION__', version).replace('/*__SHELL__*/', shell.map((u) => JSON.stringify(u)).join(',')));
      for (const file of files) {
        if (!/\.(js|css|html|svg|json|webmanifest)$/.test(file)) continue;
        const path = join(folder, file);
        const data = readFileSync(path);
        if (data.length < 1000) continue;
        writeFileSync(`${path}.br`, brotliCompressSync(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }));
        writeFileSync(`${path}.gz`, gzipSync(data, { level: 9 }));
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), finish()],
  // An iPhone 7 stays at Safari 15 forever, and children play on such phones.
  build: { target: ['safari15.4', 'chrome105', 'firefox121'], assetsInlineLimit: 0, sourcemap: false, chunkSizeWarningLimit: 700 },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': { target: 'http://127.0.0.1:3300' },
      '/socket': { target: 'http://127.0.0.1:3300', ws: true },
    },
  },
});
