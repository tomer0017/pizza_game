// Keeps the files of the game on the device, so it opens at once. Only static files with a hash in their name are
// stored. Answers of the server (/api, /socket) are never touched, so nothing personal ends up in a cache.
const VERSION = '__VERSION__';
const CACHE = `dough-${VERSION}`;
const SHELL = [/*__SHELL__*/];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      for (const name of await caches.keys()) {
        if (name === CACHE || !name.startsWith('dough-')) continue;
        // Pictures that did not change have the same name in the new version and move over.
        const old = await caches.open(name);
        for (const request of await old.keys()) {
          if (/\.(webp|avif|woff2)$/.test(new URL(request.url).pathname)) {
            const kept = await old.match(request);
            if (kept) await cache.put(request, kept);
          }
        }
        await caches.delete(name);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    // Always the newest page. Without a connection, a short page that says so.
    event.respondWith(
      fetch(request).catch(
        () =>
          new Response(
            '<!doctype html><html lang="he" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Dough District</title><body style="margin:0;min-height:100vh;display:grid;place-content:center;gap:16px;text-align:center;background:#12361f;color:#fff3d6;font:600 22px system-ui"><div>אין חיבור לאינטרנט</div><div dir="ltr">You are offline</div><a href="" style="color:#12361f;background:#fff3d6;padding:12px 24px;border-radius:14px;text-decoration:none">לנסות שוב · Retry</a>',
            { headers: { 'content-type': 'text/html; charset=utf-8' } },
          ),
      ),
    );
    return;
  }
  if (!url.pathname.startsWith('/assets/')) return;
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const known = await cache.match(request);
      if (known) return known;
      const response = await fetch(request);
      if (response.ok && response.status === 200) event.waitUntil(cache.put(request, response.clone()));
      return response;
    }),
  );
});
