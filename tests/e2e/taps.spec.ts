import { setTimeout as wait } from 'node:timers/promises';
import type { Locator } from '@playwright/test';
import { befriend, expect, gather, test, type Player } from './fixtures.ts';

/** With a finger, not with a mouse: the browser makes a click out of it only when the finger is up again. */
async function tap(p: Player, at: Locator, times = 1): Promise<void> {
  const box = (await at.boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  // A finger does not wait until the screen has reacted to the first tap.
  await Promise.all(Array.from({ length: times }, (_, i) => wait(i * 110).then(() => p.page.touchscreen.tap(x, y))));
  // Time for everything that a stray tap would set off.
  await wait(420);
}
/** Always asked with expect.poll: a slow machine may still be closing a window when a fast one is long done. */
const windows = (p: Player) => p.dialog().evaluateAll((all) => all.map((d) => d.getAttribute('aria-label')));
const path = (p: Player) => new URL(p.page.url()).pathname;

test('two taps open a window, and two taps close it', async ({ enter }) => {
  const p = await enter('כפול');
  for (const name of ['הגדרות', /^חברים/, 'פרופיל']) {
    await tap(p, p.button(name), 2);
    await expect.poll(() => windows(p), `opening ${name}`).toHaveLength(1);
    await tap(p, p.button('סגירה'), 2);
    await expect.poll(() => windows(p), `closing ${name}`).toEqual([]);
    await expect.poll(() => path(p)).toBe('/');
  }
  // The same with a mouse.
  await p.button('הגדרות').dblclick();
  await wait(300);
  await expect.poll(() => windows(p)).toEqual(['הגדרות']);
  await p.button('סגירה').dblclick();
  await wait(300);
  await expect.poll(() => windows(p)).toEqual([]);
  await expect.poll(() => path(p)).toBe('/');
  // On another page the second tap must not change the first setting that happens to lie there.
  await tap(p, p.button('צור חדר'), 2);
  await expect(p.page.getByRole('switch', { name: 'ניקוד יריבים גלוי' })).toHaveAttribute('aria-checked', 'false');
  await p.button('חזרה').click();

  await p.playNow();
  await p.server.prepare(p, { moment: 'exchange', from: 20, hand: ['gain-ingredient', 'steal-ingredient'] });
  const code = await p.code();
  const { seq } = (await p.server.truth(code)).state;
  const places = { shop: p.at('shop'), bank: p.at('exchange'), trade: p.button('מסחר'), cards: p.page.locator('.c-hand'), menu: p.button('תפריט'), 'first rival': p.page.locator('.seat-open').first(), 'last rival': p.page.locator('.seat-open').last() };
  for (const [name, place] of Object.entries(places)) {
    await tap(p, place, 2);
    await expect.poll(() => windows(p), `opening ${name}`).toHaveLength(1);
    await tap(p, p.button('סגירה'), 2);
    await expect.poll(() => windows(p), `closing ${name}`).toEqual([]);
  }
  // A window over a window.
  await p.button('תפריט').click();
  await tap(p, p.button('איך משחקים'), 2);
  await expect.poll(() => windows(p)).toEqual(['תפריט', 'איך משחקים']);
  await tap(p, p.button('סגירה').last(), 2);
  await expect.poll(() => windows(p)).toEqual(['תפריט']);
  await expect.poll(() => path(p)).toBe('/table');
  // Leaving the game takes a decision, not a double tap.
  await tap(p, p.button('יציאה מהמשחק'), 2);
  await expect.poll(() => windows(p)).toEqual(['יציאה מהמשחק']);
  expect((await p.server.truth(code)).state.seq, 'nothing was done in the game').toBe(seq);
});

test('a tap beside a window closes it and presses nothing behind it', async ({ enter }) => {
  const p = await enter('ליד');
  await p.playNow();
  await p.server.prepare(p, { moment: 'main', from: 20, hand: ['gain-ingredient'] });
  const code = await p.code();
  const { seq } = (await p.server.truth(code)).state;
  for (const behind of [p.at('end'), p.at('shop'), p.page.locator('.c-hand')]) {
    await p.button('תפריט').click();
    // Without pressing, this waits until the window has come to rest. In the first hundredths of a second Safari takes a
    // tap beside a moving window for one on it, and nobody is that fast.
    await p.button('סגירה').click({ trial: true });
    await tap(p, behind);
    await expect.poll(() => windows(p)).toEqual([]);
    expect((await p.server.truth(code)).state.seq, 'nothing was done in the game').toBe(seq);
  }
  // Without a window the same button works.
  await tap(p, p.at('end'));
  await expect.poll(async () => (await p.server.truth(code)).state.seq).toBeGreaterThan(seq);
});

test('a finger drags an ingredient to the pizza, also after holding it for a while', async ({ enter, browserName }) => {
  test.skip(browserName !== 'chromium', 'only there a test can move a finger');
  const p = await enter('אצבע');
  await p.playNow();
  await p.server.prepare(p, { moment: 'bake' });
  const [id, code] = [await p.id(), await p.code()];
  await tap(p, p.at(`${id}/order`));
  await expect(p.page.locator('.my-board.open')).toBeVisible();
  const finger = await p.page.context().newCDPSession(p.page);
  const middle = async (at: Locator) => {
    const box = (await at.boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const drag = async (from: Locator, to: Locator, hold = 0) => {
    const [a, b] = [await middle(from), await middle(to)];
    await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [a] });
    await wait(hold);
    for (let i = 1; i <= 10; i++) await finger.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a.x + ((b.x - a.x) * i) / 10, y: a.y + ((b.y - a.y) * i) / 10 }] });
    await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  const placed = async () => (await p.server.truth(code)).state.draft?.placed;
  const shelf = (ingredient: string) => p.at(`${id}/stock/${ingredient}`);
  // Dropped somewhere else, it goes back to the shelf. Dropped too early, the game says what comes first.
  await drag(shelf('dough'), p.at(`${id}/coins`));
  await drag(shelf('cheese'), p.at('board'));
  await expect(p.page.locator('.toast')).toHaveText('הוסף בצק');
  expect(await placed()).toEqual([]);
  // The second one is picked up while the first is still on its way.
  await drag(shelf('dough'), p.at('board'));
  await drag(shelf('sauce'), p.at('board'));
  await drag(shelf('cheese'), p.at('board'), 900);
  await expect.poll(placed).toEqual(['dough', 'sauce', 'cheese']);
  await expect(p.page.locator('.drag-ghost')).toHaveCount(0);
  // The browser is told not to open its menu for pictures.
  const menu = await shelf('cheese').evaluate((n) => n.dispatchEvent(new PointerEvent('contextmenu', { bubbles: true, cancelable: true, pointerType: 'touch' })));
  expect(menu).toBe(false);
});

test('the Back button closes a window, whatever was opened and closed before', async ({ enter }) => {
  const p = await enter('חזרה');
  await p.button('הגדרות').click();
  await expect(p.dialog()).toBeVisible();
  await p.page.goBack();
  await expect(p.dialog()).toHaveCount(0);
  await expect.poll(() => path(p)).toBe('/');
  // The next window opens before the browser has gone back from the last one.
  await p.button('הגדרות').click();
  await p.page.evaluate(() => ['.modal-close', '.me-chip'].forEach((x) => document.querySelector<HTMLElement>(x)!.click()));
  await wait(300);
  await expect.poll(() => windows(p)).toEqual(['הפרופיל שלי']);
  await p.page.goBack();
  await expect(p.dialog()).toHaveCount(0);
  await expect.poll(() => path(p)).toBe('/');
  // The same with another page.
  await p.button('הגדרות').click();
  await p.page.evaluate(() => ['.modal-close', '.home-options'].forEach((x) => document.querySelector<HTMLElement>(x)!.click()));
  await wait(300);
  await expect.poll(() => path(p)).toBe('/play');
  await expect(p.button('מתחילים')).toBeVisible();
  await p.page.goBack();
  await expect(p.button('שחק עכשיו')).toBeVisible();
  await expect.poll(() => path(p)).toBe('/');
});

test('at the table the Back button closes a window first, and only then leaves the table', async ({ enter }) => {
  const p = await enter('חזרה');
  await p.playNow();
  for (const open of [() => p.page.locator('.c-menu').click(), () => p.page.locator('.seat-open').first().click()]) {
    await open();
    await expect(p.dialog()).toBeVisible();
    await p.page.goBack();
    await expect(p.dialog()).toHaveCount(0);
    await expect.poll(() => path(p)).toBe('/table');
    await expect(p.table).toBeVisible();
  }
  // From the menu to the rules, which are a page of their own, and back in the same order.
  await p.page.locator('.c-menu').click();
  await p.button('איך משחקים').click();
  await expect(p.dialog()).toHaveCount(2);
  await p.page.goBack();
  await expect(p.dialog()).toHaveCount(1);
  await p.page.goBack();
  await expect(p.dialog()).toHaveCount(0);
  await expect(p.table).toBeVisible();
  await p.page.goBack();
  await expect(p.button('חזרה למשחק')).toBeVisible();
  await expect.poll(() => path(p)).toBe('/');
  await p.button('חזרה למשחק').click();
  await expect(p.table).toBeVisible();
});

test('two taps on a switch turn it once, two taps on a key count twice', async ({ enter }) => {
  const p = await enter('מתג');
  await p.button('הגדרות').click();
  const music = p.page.getByRole('switch', { name: 'מוזיקה' });
  await expect(music).toHaveAttribute('aria-checked', 'false');
  await tap(p, music, 2);
  await expect(music).toHaveAttribute('aria-checked', 'true');
  await tap(p, music, 2);
  await expect(music).toHaveAttribute('aria-checked', 'false');
  await p.button('סגירה').click();
  await p.button('הצטרף לחדר').click();
  for (const digit of ['4', '7']) await tap(p, p.page.locator('.keypad').getByRole('button', { name: digit, exact: true }), 2);
  await expect(p.page.locator('.code')).toHaveText('4477');
});

test('two taps ask the server once', async ({ enter, server }) => {
  const guests = async () => Number((await server.sql<{ n: string }>('select count(*) as n from users'))[0]!.n);
  const before = await guests();
  const p = await enter('חדשה');
  const complaint = p.page.locator('.toast');
  await p.button('צור חדר').click();
  await p.turn('מחשב במקומות פנויים', false);
  await p.page.getByLabel('השם שלך').fill('חדשה');
  await tap(p, p.button('פתיחת החדר'), 2);
  await expect(p.page.locator('.lobby-code b')).toHaveText(/^\d{6}$/);
  expect((await p.me())!.name).toBe('חדשה');
  expect(await guests(), 'one guest').toBe(before + 1);
  await tap(p, p.button('הוספת מחשב').first(), 2);
  await expect(p.page.locator('.lobby-seat:not(.vacant)')).toHaveCount(2);
  await tap(p, p.page.locator('.lobby-remove'), 2);
  await expect(p.page.locator('.lobby-seat:not(.vacant)')).toHaveCount(1);
  await p.button('הוספת מחשב').first().click();
  await expect(p.page.locator('.lobby-seat:not(.vacant)')).toHaveCount(2);
  await tap(p, p.button('התחלת משחק'), 2);
  await expect(p.table).toBeVisible();
  await expect(complaint).toHaveCount(0);
  await p.calm();
  await p.button('תפריט').click();
  await p.button('יציאה מהמשחק').click();
  await tap(p, p.dialog().getByRole('button', { name: 'יציאה מהמשחק' }), 2);
  await expect(p.button('שחק עכשיו')).toBeVisible();
  await expect(complaint).toHaveCount(0);
});

test('two taps say yes to a friend and to an invitation once', async ({ enter }) => {
  const [a, b] = [await enter('אבא'), await enter('בן')];
  await befriend(a, b);
  // The invitation comes while the list of friends is still open, and leads into the room.
  await tap(a, a.dialog('חברים').getByRole('button', { name: 'הזמן למשחק' }), 2);
  await expect(a.page.locator('.lobby-code b')).toHaveText(/^\d{6}$/);
  await tap(b, b.page.locator('.invite').getByRole('button').first(), 2);
  await expect(b.page.locator('.lobby-code b')).toHaveText((await a.page.locator('.lobby-code b').textContent())!);
  await expect(a.page.locator('.lobby-seat:not(.vacant)')).toHaveCount(2);
  await expect.poll(() => path(b)).toBe('/table');
  for (const p of [a, b]) await expect(p.page.locator('.toast')).toHaveCount(0);
  // The way back leads home, not into the list that was closed.
  await b.page.goBack();
  await expect(b.button('חזרה לחדר')).toBeVisible();
  await expect.poll(() => windows(b)).toEqual([]);
});

test('two taps ask for another game once', async ({ enter }) => {
  const { players } = await gather(enter, ['ראשון', 'שנייה']);
  const [a, b] = players as [Player, Player];
  await a.server.prepare(a, { moment: 'lastPizza' });
  await a.play(a.isOver);
  await expect(b.page.locator('.finish')).toBeVisible();
  for (const p of [a, b]) await tap(p, p.button('משחק חוזר'), 2);
  for (const p of [a, b]) await p.calm();
  await expect(a.page.locator('.toast.bad')).toHaveCount(0);
  await expect(b.page.locator('.toast.bad')).toHaveCount(0);
});

test('the address of a table without a game leads home instead of waiting for ever', async ({ enter }) => {
  // Somebody new opens an address that was copied, or left over from another browser.
  const p = await enter('כתובת ישנה', { path: '/table' });
  await expect(p.button('שחק עכשיו')).toBeVisible();
  await expect.poll(() => path(p)).toBe('/');
  // A player who is known, but sits at no table.
  await p.page.evaluate(() => fetch('/api/guest', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Guest', avatar: 'marco', locale: 'he' }) }));
  await p.page.goto('/table');
  await expect(p.button('שחק עכשיו')).toBeVisible();
  await expect.poll(() => path(p)).toBe('/');
  expect(await p.me()).not.toBeNull();
  // The same address reached with the buttons of the browser, while the page stays open.
  await p.page.evaluate(() => {
    history.pushState({}, '', '/table');
    history.pushState({}, '', '/');
    history.back();
  });
  await expect.poll(() => path(p)).toBe('/');
  await expect(p.button('שחק עכשיו')).toBeVisible();
});
