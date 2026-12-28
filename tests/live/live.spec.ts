import { execFileSync } from 'node:child_process';
import { chromium, devices, test, webkit, type Browser } from '@playwright/test';
import { befriend, expect, GameServer, Player } from '../e2e/fixtures.ts';

const address = process.env.LIVE_URL;
if (!address) throw new Error('LIVE_URL is missing: the address of the server to test');
const server = GameServer.at(address);
/** Optional: a command that restarts the server, as JSON: ["ssh", "root@…", "systemctl restart …"]. */
const restart = process.env.LIVE_RESTART ? (JSON.parse(process.env.LIVE_RESTART) as [string, ...string[]]) : null;
/** Optional: a folder for pictures of the real thing. */
const pictures = process.env.LIVE_PICTURES;

/** The first test restarts the server; for about two seconds that interrupts the games of the other tests as well. */
const INTERRUPTED = /WebSocket|status of 50[23]/;

const phone = (name: string) => {
  const { viewport, userAgent, isMobile, hasTouch } = devices[`${name} landscape`]!;
  // For pictures the whole screen, as when the game is opened from the home screen.
  const size = pictures ? { width: 852, height: 393 } : viewport;
  return { viewport: size, screen: size, userAgent, isMobile, hasTouch, deviceScaleFactor: pictures ? 2 : 1, locale: 'he-IL' };
};
const open: Browser[] = [];
test.afterAll(async () => {
  await Promise.all(open.splice(0).map((b) => b.close()));
});
const launch = async (type: typeof chromium) => {
  const browser = await type.launch();
  open.push(browser);
  return browser;
};
const picture = async (p: Player, name: string) => {
  if (!pictures) return;
  // The last topping may still be falling.
  await p.page.waitForTimeout(800);
  await p.page.screenshot({ path: `${pictures}/${name}.jpg`, type: 'jpeg', quality: 82 });
};
/** What everybody at the table may see: the same on both screens. A rival's score is hidden in this room. */
const publicOnly = (shown: Record<string, string>) => Object.fromEntries(Object.entries(shown).filter(([key]) => !key.endsWith('/score')));
const sameTable = (a: Player, b: Player) =>
  expect
    .poll(async () => {
      const [x, y] = (await Promise.all([a.shown(), b.shown()])).map(publicOnly) as [Record<string, string>, Record<string, string>];
      return Object.keys(x).length > 20 && JSON.stringify(Object.entries(x).sort()) === JSON.stringify(Object.entries(y).sort());
    }, 'both screens show the same table')
    .toBe(true);

test('two people in two browsers share a table, and the game survives a restart of the server', async () => {
  const a = await Player.enter(await launch(chromium), server, 'נועה', phone('Pixel 7'));
  const code = await a.createRoom({ seats: 4 });
  // The other one opens the link from a message, in Safari, and has never been here.
  const b = await Player.enter(await launch(webkit), server, 'דניאל', { ...phone('iPhone 15'), path: `/join/${code}` });
  await b.page.getByLabel('השם שלך').fill('דניאל');
  await b.button('כניסה').click();
  await expect(b.page.locator('.lobby-code b')).toHaveText(code);
  await expect(a.page.locator('.lobby-seat:not(.vacant)')).toHaveCount(2);
  await picture(a, 'lobby');
  await a.button('התחלת משחק').click();
  await Promise.all([a.calm(), b.calm()]);
  await expect(a.page.locator('.seat')).toHaveCount(3);
  await sameTable(a, b);

  // Both play for a while; the two seats that were free belong to the computer.
  const playFor = async (ms: number) => {
    const end = Date.now() + ms;
    const enough = async () => Date.now() > end || (await a.isOver());
    await Promise.all([a.play(enough), b.play(enough)]);
  };
  await playFor(45_000);
  await sameTable(a, b);

  if (restart) {
    const before = publicOnly(await a.shown());
    const [command, ...rest] = restart;
    execFileSync(command, rest, { timeout: 60_000 });
    for (const p of [a, b]) {
      await expect(p.page.locator('.connection')).toHaveCount(0);
      await p.page.waitForFunction(async () => (await fetch('/api/ready')).ok);
    }
    // Nothing went back to an earlier moment: what somebody owns after the restart is what they had, or more play since.
    await sameTable(a, b);
    expect(Object.keys(await a.shown())).toHaveLength(Object.keys(before).length + 1);
    await playFor(30_000);
    await sameTable(a, b);
    for (const p of [a, b]) p.forgive(INTERRUPTED);
  }
  expect([...a.problems, ...b.problems]).toEqual([]);
});

test('a whole game against the computer ends with a winner, and the player is known again', async () => {
  const browser = await launch(chromium);
  const p = await Player.enter(browser, server, 'סבתא', { ...phone('iPhone 15'), prefs: { solo: { seats: 2, edition: 'classic', botLevel: 'normal', trading: true, turnSeconds: 0, showScores: true } } });
  await picture(p, 'home');
  const started = Date.now();
  await p.playNow();
  const me = await p.id();

  // Halfway through, the browser is closed and opened again: same person, same table.
  await p.play(async () => Date.now() - started > 40_000);
  const state = await p.page.context().storageState();
  await p.leaveBrowser();
  const again = await Player.enter(browser, server, 'סבתא', { ...phone('iPhone 15'), storageState: state });
  expect(await again.id()).toBe(me);
  await again.button('חזרה למשחק').click();
  await again.calm();

  let pictured = false;
  await again.play(async () => {
    if (!pictured && pictures && (await again.page.locator('.my-board.open canvas').isVisible())) {
      await picture(again, 'baking');
      pictured = true;
    }
    return again.isOver();
  });
  await expect(again.page.locator('.finish')).toBeVisible();
  await expect(again.button('משחק חוזר').or(again.page.locator('.finish .btn-green'))).toBeVisible();
  await again.page.waitForTimeout(2500);
  await picture(again, 'finish');
  test.info().annotations.push({ type: 'duration', description: `${Math.round((Date.now() - started) / 1000)} s` });
  process.stdout.write(`a whole game at real speed took ${Math.round((Date.now() - started) / 1000)} s\n`);
  if (restart) for (const x of [p, again]) x.forgive(INTERRUPTED);
  expect([...p.problems, ...again.problems]).toEqual([]);
});

test('friends find each other, and an invitation leads into the same room', async () => {
  const browser = await launch(chromium);
  const [a, b] = await Promise.all([Player.enter(browser, server, 'יעל', phone('Pixel 7')), Player.enter(browser, server, 'אדם', phone('iPhone 15'))]);
  await befriend(a, b);
  await b.button('סגירה').click();
  await a.button('הזמן למשחק').click();
  await b.page.getByRole('alertdialog', { name: 'הזמנה למשחק מיעל' }).getByRole('button', { name: 'הצטרף' }).click();
  await expect(b.page.locator('.lobby-code b')).toHaveText((await a.page.locator('.lobby-code b').textContent())!);
  await expect(a.page.locator('.lobby-seats')).toContainText('אדם');
  // Nobody stays behind in a room that is never played.
  for (const p of [b, a]) await p.button('חזרה').click();
  if (restart) for (const p of [a, b]) p.forgive(INTERRUPTED);
  expect([...a.problems, ...b.problems]).toEqual([]);
});

test('five sit at one table with all twelve ingredients', async () => {
  const p = await Player.enter(await launch(chromium), server, 'מיכל', phone('Pixel 7'));
  await p.createRoom({ seats: 5, edition: 'מורחבת', scores: true });
  await p.button('התחלת משחק').click();
  await p.calm();
  await expect(p.page.locator('.seat')).toHaveCount(4);
  for (const shelf of await p.page.locator('.table > .tray .shelf').all()) await expect(shelf.locator('.cell')).toHaveCount(12);

  // Play until the table has filled up and a pizza lies ready on the board.
  const rich = Date.now() + 150_000;
  const complete = p.page.locator('.controls[data-kind="serve"]');
  await p.play(async () => (await p.isOver()) || (Date.now() > rich && (await complete.isVisible())));
  if (!(await p.isOver())) {
    await p.calm();
    await picture(p, 'table');
    // The same moment on larger screens.
    for (const [name, width, height] of [['tablet', 1180, 820], ['desktop', 1440, 810]] as const) {
      await p.page.setViewportSize({ width, height });
      await picture(p, name);
    }
  }
  // Not a face or a pizza is missing, even if the server was away while it was on its way.
  await expect.poll(() => p.missing()).toEqual([]);
  if (restart) p.forgive(INTERRUPTED);
  expect(p.problems).toEqual([]);
});
