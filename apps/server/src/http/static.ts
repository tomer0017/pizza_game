import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import type { RequestHandler } from 'express';

const TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  json: 'application/json; charset=utf-8',
  webmanifest: 'application/manifest+json; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  avif: 'image/avif',
  ico: 'image/x-icon',
  woff2: 'font/woff2',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  txt: 'text/plain; charset=utf-8',
};

/**
 * Serves the built client. The list of files is read once at the start, so a request can only ever reach a file that
 * is on it. Files under /assets carry a hash in their name and may be kept forever; everything else is checked again.
 */
export function serveClient(clientDir: string, publicUrl: string): RequestHandler {
  // Fixed at the start: when a link to the current release is moved, this server keeps the files it came with.
  const folder = resolve(clientDir);
  const files = new Map<string, { path: string; type: string; variants: { encoding: string; path: string }[] }>();
  const all = readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((f) => statSync(join(folder, f)).isFile());
  for (const file of all) {
    if (/\.(br|gz|map)$/.test(file)) continue;
    const path = join(folder, file);
    const variants = [['br', 'br'], ['gzip', 'gz']].flatMap(([encoding, ext]) => (existsSync(`${path}.${ext}`) ? [{ encoding: encoding!, path: `${path}.${ext}` }] : []));
    const type = TYPES[file.split('.').pop()!];
    // Browsers and messengers believe the type they are told, so a file without one would quietly not work.
    if (!type) throw new Error(`what kind of file is ${file}? Add it to TYPES`);
    files.set(`/${relative(folder, path).split(sep).join('/')}`, { path, type, variants });
  }
  const index = files.get('/index.html');
  if (!index) throw new Error(`there is no index.html in ${folder}`);
  // Messengers show the picture of a shared link only when its address is complete, and only the server knows it.
  const page = readFileSync(index.path, 'utf8').replace('content="/share.jpg"', `content="${publicUrl}/share.jpg"`);
  const pageTag = `"${createHash('sha256').update(page).digest('base64url').slice(0, 22)}"`;

  return (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    let file = files.get(req.path);
    // Addresses such as /join/482719 belong to the client. A missing file is an error, not a page.
    if (!file && !/\.[a-z0-9]+$/i.test(req.path)) file = index;
    if (!file) return void res.status(404).type('txt').send('Not found');
    res.setHeader('Content-Type', file.type);
    res.setHeader('Cache-Control', req.path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
    if (file === index) return void res.setHeader('ETag', pageTag).send(page);
    res.setHeader('Vary', 'Accept-Encoding');
    const accepted = String(req.headers['accept-encoding'] ?? '');
    const variant = req.headers.range ? undefined : file.variants.find((v) => accepted.includes(v.encoding));
    if (variant) res.setHeader('Content-Encoding', variant.encoding);
    res.sendFile(variant?.path ?? file.path, { cacheControl: false, etag: true, lastModified: true, dotfiles: 'allow' }, (err: NodeJS.ErrnoException | undefined) => {
      // Whoever left the page in the middle of a download is not a fault of ours.
      if (err && !res.headersSent && err.code !== 'ECONNABORTED') next(err);
    });
  };
}
