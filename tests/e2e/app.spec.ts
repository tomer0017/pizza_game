import { expect, GameServer, test } from './fixtures.ts';

test('the installed app opens from the device and keeps nothing personal', async ({ enter }) => {
  const own = await GameServer.start();
  const p = await enter('מותקן', { server: own, serviceWorkers: 'allow' });
  await p.page.evaluate(() => navigator.serviceWorker.ready);
  await p.page.reload();
  await expect(p.button('שחק עכשיו')).toBeVisible();
  await p.playNow();
  const kept = await p.page.evaluate(async () => {
    const all: string[] = [];
    for (const name of await caches.keys()) for (const r of await (await caches.open(name)).keys()) all.push(new URL(r.url).pathname);
    return all;
  });
  expect(kept.length).toBeGreaterThan(5);
  expect(kept.filter((path) => !path.startsWith('/assets/'))).toEqual([]);
  // Without a connection there is a friendly page instead of the browser's own.
  await p.page.context().setOffline(true);
  await p.page.reload();
  await expect(p.page.getByText('אין חיבור לאינטרנט')).toBeVisible();
  await p.page.context().setOffline(false);
  p.forgive(/ERR_|WebSocket|Failed to load/);
  await p.leaveBrowser();
  await own.stop();
});

test('the manifest describes a game in landscape', async ({ request, server }) => {
  const manifest = (await (await request.get(`${server.url}/manifest.webmanifest`)).json()) as { orientation: string; display: string; icons: { src: string; sizes: string }[] };
  expect(manifest).toMatchObject({ orientation: 'landscape' });
  expect(['standalone', 'fullscreen']).toContain(manifest.display);
  for (const icon of manifest.icons) {
    const response = await request.get(server.url + icon.src);
    expect(response.ok(), icon.src).toBe(true);
    expect(response.headers()['content-type']).toBe('image/png');
  }
});

test('a link in a message comes with a picture', async ({ request, server }) => {
  const page = await request.get(`${server.url}/join/482719`);
  const picture = /property="og:image" content="([^"]+)"/.exec(await page.text())?.[1];
  // Messengers do not complete an address.
  expect(picture).toBe(`${server.url}/share.jpg`);
  const response = await request.get(picture!);
  expect(response.headers()['content-type']).toBe('image/jpeg');
  expect((await response.body()).length).toBeLessThan(300_000);
  // The page is asked for again every time, and costs nothing as long as it is the same.
  const again = await request.get(`${server.url}/`, { headers: { 'if-none-match': page.headers()['etag']! } });
  expect(again.status()).toBe(304);
});

test('an unknown address leads home, and an unknown file is not found', async ({ enter, request, server }) => {
  const p = await enter('אבוד', { path: '/no/such/place' });
  await expect(p.button('שחק עכשיו')).toBeVisible();
  expect((await request.get(`${server.url}/assets/nothing.js`)).status()).toBe(404);
  expect((await request.get(`${server.url}/api/nothing`)).status()).toBe(404);
});
