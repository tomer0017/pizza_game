import { expect, test } from './fixtures.ts';

test.describe('the first visit', () => {
  test('one tap starts a game, and the first turn explains itself', async ({ enter }) => {
    const p = await enter('חדש', { prefs: { hints: [] } });
    // Nothing to sign up for: the button on the first screen leads straight to the table.
    await p.playNow();
    await expect(p.page.locator('.seat')).toHaveCount(3);
    await p.server.prepare(p, { moment: 'roll' });
    const hint = p.page.getByRole('note');
    await expect(hint).toContainText('הטל את הקוביות');
    await p.primary.click();
    await expect(hint).not.toContainText('הטל את הקוביות');
    // What was explained once is not explained again.
    await p.server.prepare(p, { moment: 'roll', from: 6 });
    await expect(p.primary).toBeEnabled();
    await expect(p.page.getByText('הטל את הקוביות')).toHaveCount(0);
    await p.server.prepare(p, { moment: 'bake' });
    await expect(hint).toContainText('יש לך הכול');
    await p.button('בלי הסברים').click();
    await expect(hint).toHaveCount(0);
  });

  test('settings for a game are remembered', async ({ enter }) => {
    const p = await enter('זוכר');
    await p.button('שינוי הגדרות').or(p.page.locator('.home-options')).first().click();
    await p.choose('מספר יריבים', '4');
    await p.choose('רמת קושי', 'קשה');
    await p.choose('גרסה', 'מורחבת');
    await p.button('מתחילים').click();
    await p.calm();
    await expect(p.page.locator('.seat')).toHaveCount(4);
    await expect(p.page.locator('.me .shelf-cell')).toHaveCount(12);
    await p.button('תפריט').click();
    await p.button('יציאה מהמשחק').click();
    await expect(p.dialog()).toContainText('המשחק הזה יסתיים');
    await p.dialog().getByRole('button', { name: 'יציאה מהמשחק' }).click();
    await expect(p.button('שחק עכשיו')).toBeVisible();
    await p.page.reload();
    await expect(p.page.locator('.home-options')).toContainText('4 יריבים · קשה · מורחבת');
  });
});

test.describe('coming back', () => {
  test('a reload leads back to the same table', async ({ enter }) => {
    const p = await enter('חוזרת');
    await p.playNow();
    await p.server.prepare(p, { moment: 'main', from: 10 });
    const before = await p.shown();
    await p.page.reload();
    await p.calm();
    expect(await p.shown()).toEqual(before);
    // The start page offers the way back as well.
    await p.page.goto('/');
    await p.button('חזרה למשחק').click();
    await p.calm();
    expect(await p.shown()).toEqual(before);
  });

  test('pictures that did not arrive are asked for again', async ({ enter }) => {
    const p = await enter('קליטה חלשה');
    // Every picture fails twice, as if the server were away for a moment.
    const asked = new Map<string, number>();
    await p.page.route(/\/assets\/.+\.(webp|avif)$/, async (route) => {
      const url = route.request().url();
      asked.set(url, (asked.get(url) ?? 0) + 1);
      await (asked.get(url)! > 2 ? route.continue() : route.fulfill({ status: 503 }));
    });
    await p.page.reload();
    await p.playNow();
    await expect.poll(() => p.missing(), { timeout: 15_000 }).toEqual([]);
    expect(await p.page.locator('.order canvas.pizza').count()).toBeGreaterThan(0);
    expect(asked.size).toBeGreaterThan(20);
    p.forgive(/503/);
  });
});

test.describe('a turn', () => {
  test('making a pizza: drag, tap, undo, start again and serve', async ({ enter }) => {
    const p = await enter('שפית');
    await p.playNow();
    await p.server.prepare(p, { moment: 'bake' });
    const id = await p.id();
    const { state } = await p.server.truth(await p.code());
    const [coins, customer] = [state.players.find((x) => x.id === id)!.coins, state.players.find((x) => x.id === id)!.order];
    await p.at(`${id}/order`).click();
    await expect(p.page.locator('.my-board.open')).toBeVisible();
    // By dragging…
    const [dough, board] = [(await p.at(`${id}/stock/dough`).boundingBox())!, (await p.at('board').boundingBox())!];
    await p.page.mouse.move(dough.x + dough.width / 2, dough.y + dough.height / 2);
    await p.page.mouse.down();
    await p.page.mouse.move(board.x + board.width / 2, board.y + board.height / 2, { steps: 8 });
    await p.page.mouse.up();
    await expect(p.primary).toHaveText('הוסף רוטב');
    // …by tapping the shelf…
    await p.at(`${id}/stock/sauce`).click();
    await expect(p.primary).toHaveText('הוסף גבינה');
    // …and back again.
    await p.button('ביטול האחרון').click();
    await expect(p.primary).toHaveText('הוסף רוטב');
    await p.button('התחלה מחדש').click();
    await expect(p.primary).toHaveText('הכן פיצה');
    // Nothing was used up so far.
    expect((await p.server.truth(await p.code())).state.players.find((x) => x.id === id)!.stock).toEqual(state.players.find((x) => x.id === id)!.stock);
    await p.at(`${id}/order`).click();
    await expect(p.primary).toHaveText('הוסף בצק');
    // The big button alone is enough, too.
    while (/^הוסף/.test((await p.primary.textContent())!)) {
      const label = await p.primary.textContent();
      await p.primary.click();
      await expect(p.primary).not.toHaveText(label!);
    }
    await expect(p.primary).toHaveText('הגש פיצה');
    await p.primary.click();
    await expect(p.at(`${id}/score`).locator('.count')).toHaveText(String(state.players.find((x) => x.id === id)!.served.length + 1));
    const after = (await p.server.truth(await p.code())).state.players.find((x) => x.id === id)!;
    expect(after.served.at(-1)).toBe(customer);
    expect(after.order).not.toBe(customer);
    expect(after.coins).toBeGreaterThan(coins);
    await expect(p.at(`${id}/coins`).locator('.count')).toHaveText(String(after.coins));
  });

  test('quick taps on the shelf are not lost, and a double tap counts once', async ({ enter }) => {
    const p = await enter('זריזה');
    await p.playNow();
    await p.server.prepare(p, { moment: 'bake' });
    const [id, code] = [await p.id(), await p.code()];
    await p.primary.click();
    await expect(p.page.locator('.board-hint')).toBeVisible();
    const taps = ['dough', 'dough', 'sauce', 'sauce', 'cheese'];
    await p.page.evaluate(({ id, taps }) => taps.forEach((i) => document.querySelector<HTMLElement>(`[data-at="${id}/stock/${i}"]`)!.closest('button')!.click()), { id, taps });
    await expect.poll(async () => (await p.server.truth(code)).state.draft?.placed).toEqual(['dough', 'sauce', 'cheese']);
    await expect(p.page.locator('.toast')).toHaveCount(0);
  });

  test('after a seven the player takes one thing', async ({ enter }) => {
    const p = await enter('בר מזל');
    await p.playNow();
    await p.server.prepare(p, { moment: 'seven' });
    const [id, code] = [await p.id(), await p.code()];
    const before = (await p.server.truth(code)).state.players.find((x) => x.id === id)!;
    await expect(p.dialog('יצא 7! מה לקחת?')).toBeVisible();
    await p.dialog().getByRole('button', { name: 'גבינה' }).click();
    await expect(p.dialog()).toHaveCount(0);
    await expect(p.at(`${id}/stock/cheese`).locator('.count')).toHaveText(String((before.stock.cheese ?? 0) + 1));
  });

  for (const slow of [1, 4])
    test(`nothing that flies is counted twice${slow > 1 ? ', not even on a device that cannot keep up' : ''}`, async ({ enter }) => {
      const p = await enter('סופרת');
      // The table does not wait forever for its animations. On a slow device they land after it has moved on.
      await p.page.evaluate((slow) => {
        const { animate } = Element.prototype;
        Element.prototype.animate = function (frames, options) {
          const how = typeof options === 'number' ? { duration: options } : { ...options };
          return animate.call(this, frames, { ...how, duration: Number(how.duration ?? 0) * slow });
        };
      }, slow);
      await p.playNow();
      const id = await p.id();
      /** Every number that appears in one place of the table, frame by frame, until all has landed. */
      const numbers = async (place: string, press: () => Promise<unknown>) => {
        const at = `[data-at="${id}/${place}"] .count`;
        const before = await p.page.locator(at).textContent();
        await p.page.evaluate((at) => {
          const seen: string[] = [];
          Object.assign(window, { seen });
          const look = () => {
            const n = document.querySelector(at)?.textContent;
            if (n && n !== seen.at(-1)) seen.push(n);
            requestAnimationFrame(look);
          };
          look();
        }, at);
        await press();
        await expect(p.page.locator(at)).not.toHaveText(before!);
        await expect(p.page.locator('.fx')).toHaveCount(0);
        await p.page.waitForTimeout(800);
        return p.page.evaluate(() => (window as unknown as { seen: string[] }).seen.map(Number));
      };

      const mine = async () => (await p.server.truth(await p.code())).state.players.find((x) => x.id === id)!;
      await p.server.prepare(p, { moment: 'seven' });
      const { cheese = 0 } = (await mine()).stock;
      const seen = { cheese: await numbers('stock/cheese', () => p.dialog().getByRole('button', { name: 'גבינה' }).click()), score: [0], coins: [0] };
      for (const place of ['score', 'coins'] as const) {
        await p.server.prepare(p, { moment: 'bake' });
        await p.at(`${id}/order`).click();
        await expect(p.primary).toHaveText(/^הוסף/);
        while (/^הוסף/.test((await p.primary.textContent())!)) {
          const label = await p.primary.textContent();
          await p.primary.click();
          await expect(p.primary).not.toHaveText(label!);
        }
        seen[place] = await numbers(place, () => p.primary.click());
      }
      const { served, coins } = await mine();
      expect(seen).toEqual({
        cheese: [cheese, cheese + 1],
        score: [served.length - 1, served.length],
        // Coin by coin, never down again and never above what there is.
        coins: [...new Set(seen.coins.filter((n) => n < coins))].sort((a, b) => a - b).concat(coins),
      });
    });

  test('the shop sells a supplier, a number and a card', async ({ enter }) => {
    const p = await enter('קונה');
    await p.playNow();
    await p.server.prepare(p, { moment: 'main', from: 4, coins: 20 });
    const [id, code] = [await p.id(), await p.code()];
    const mine = async () => (await p.server.truth(code)).state.players.find((x) => x.id === id)!;
    const names = { onion: 'בצל', mushroom: 'פטריות', olive: 'זיתים', feta: 'בולגרית', chili: 'צ׳ילי' } as const;
    const { state } = await p.server.truth(code);
    const before = await mine();
    const wanted = (Object.keys(names) as (keyof typeof names)[]).find((i) => !before.suppliers[i] && state.bank.suppliers[i]! > 0)!;
    let { coins } = before;
    for (const [tile, happened] of [
      [names[wanted], async () => (await mine()).suppliers[wanted]?.length],
      [names[wanted], async () => (await mine()).suppliers[wanted]!.length - 1],
      ['קלף פעולה', async () => (await mine()).hand.length - before.hand.length],
    ] as const) {
      await p.at('shop').click();
      const shop = p.dialog('החנות');
      await shop.getByRole('radio', { name: tile }).click();
      // It has to be possible: a button that is switched off, even with a good reason, sells nothing.
      await shop.getByRole('button', { name: /^קנייה/ }).click();
      await expect(shop).toHaveCount(0);
      expect(await happened(), tile).toBe(1);
      const now = await mine();
      expect(now.coins).toBeLessThan(coins);
      ({ coins } = now);
      await expect(p.at(`${id}/coins`).locator('.count')).toHaveText(String(coins));
    }
  });

  test('the bank swaps identical ingredients', async ({ enter }) => {
    const p = await enter('מחליפה');
    await p.playNow();
    await p.server.prepare(p, { moment: 'exchange' });
    const [id, code] = [await p.id(), await p.code()];
    const sum = async () => Object.values((await p.server.truth(code)).state.players.find((x) => x.id === id)!.stock).reduce((a, b) => a + b, 0);
    const before = await sum();
    await p.at('exchange').click();
    const bank = p.dialog('החלפה בקופה');
    const get = bank.getByRole('radiogroup', { name: 'מקבלים' }).getByRole('radio');
    await get.last().click();
    const paid = await bank.locator('.deal-side').first().locator('img').count();
    expect([2, 3]).toContain(paid);
    await bank.getByRole('button', { name: 'החלפה', exact: true }).click();
    await expect(bank).toHaveCount(0);
    await expect.poll(sum).toBe(before - paid + 1);
  });

  test('works in English, from left to right', async ({ enter }) => {
    const p = await enter('Alex', { locale: 'en-GB' });
    await expect(p.page.locator('html')).toHaveAttribute('dir', 'ltr');
    await p.button('Settings').click();
    await p.page.getByRole('radio', { name: 'עברית' }).click();
    await expect(p.page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(p.dialog('הגדרות')).toBeVisible();
    await p.page.getByRole('radio', { name: 'English' }).click();
    await p.close();
    await p.page.reload();
    await expect(p.page.locator('html')).toHaveAttribute('lang', 'en');
    await p.button('Play now').click();
    await expect(p.table).toBeVisible();
    await p.calm();
    // Not a single Hebrew letter is left on the table.
    expect(await p.table.innerText()).not.toMatch(/[\u0590-\u05FF]/);
  });
});
