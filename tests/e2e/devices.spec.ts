import AxeBuilder from '@axe-core/playwright';
import { audit } from './audit.ts';
import { expect, gather, test, type Enter, type Player } from './fixtures.ts';

/** The part of the screen that is left for the page. */
const SIZES = {
  'small Android phone': [640, 360],
  'iPhone SE': [667, 331],
  'iPhone 15 in Safari': [734, 343],
  'iPhone 15 from the home screen': [852, 393],
  'large phone': [956, 440],
  'iPad': [1024, 698],
  'iPad from the home screen': [1180, 820],
  'iPad Pro': [1366, 1024],
  'laptop': [1280, 633],
  'desktop': [1920, 969],
} as const;
type Size = keyof typeof SIZES;

/** Turns the same page into one device after the other and collects what is wrong on each. */
async function onEvery(p: Player, sizes: Size[], look: () => Promise<string[]>): Promise<Record<string, string[]>> {
  const found: Record<string, string[]> = {};
  for (const size of sizes) {
    const [width, height] = SIZES[size];
    await p.page.setViewportSize({ width, height });
    await p.page.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h && document.documentElement.clientWidth === w, [width, height] as const);
    // One frame for the new layout, one for the pictures drawn into it.
    await p.page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    const problems = await look();
    if (problems.length) found[size] = problems;
  }
  return found;
}
const ALL = Object.keys(SIZES) as Size[];
/** Looks at the table while something is said below the dice, as after every move. */
async function saying(p: Player, text: string): Promise<string[]> {
  await p.page.evaluate((text) => {
    const caption = document.querySelector<HTMLElement>('.caption')!;
    const copy = caption.cloneNode() as HTMLElement;
    caption.style.visibility = 'hidden';
    copy.id = 'saying';
    // So that it is found over other words.
    copy.style.pointerEvents = 'auto';
    copy.innerHTML = `<span style="animation: none">${text}</span>`;
    caption.after(copy);
  }, text);
  const problems = await audit(p.page);
  await p.page.evaluate(() => {
    document.getElementById('saying')!.remove();
    document.querySelector<HTMLElement>('.caption')!.style.visibility = '';
  });
  return problems;
}
/** Everything that moves only once, such as the sign of a closed pizzeria or the trophy, has come to rest. */
const settled = (p: Player, place = 'body') =>
  p.page.locator(place).last().evaluate(async (node) => {
    const once = node.getAnimations({ subtree: true }).filter((a) => a.effect?.getTiming().iterations !== Infinity);
    await Promise.allSettled(once.map((a) => a.finished));
  });
const hidden = (p: Player): Promise<string[]> =>
  p.page.evaluate(() => {
    const { scrollHeight, clientHeight } = [...document.querySelectorAll('.modal-body')].at(-1)!;
    return scrollHeight > clientHeight + 1 ? [`${scrollHeight - clientHeight} px have to be scrolled into sight`] : [];
  });
/** With a clock on the table. It is the longest there is: when a turn ends, the windows for acting close by themselves. */
const solo = (seats: number, edition: 'classic' | 'expanded', more = {}) => ({ solo: { seats, edition, turnSeconds: 120, showScores: true, ...more } });

test.describe('the table fits', () => {
  for (const [seats, edition, locale] of [[5, 'expanded', 'he'], [5, 'expanded', 'en'], [5, 'classic', 'he'], [4, 'expanded', 'he'], [3, 'expanded', 'en'], [3, 'classic', 'he'], [2, 'expanded', 'he'], [2, 'classic', 'en']] as const) {
    test(`with ${seats} players, ${edition}, ${locale}`, async ({ enter }) => {
      const p = await enter('בודק', { prefs: { locale, ...solo(seats, edition) } });
      await p.page.locator('.home-main .big').click();
      await p.calm();
      await p.server.prepare(p, { moment: 'main', from: seats * 6 });
      await expect(p.page.locator('.total')).toBeVisible();
      expect(await onEvery(p, ALL, () => audit(p.page))).toEqual({});
      expect(await onEvery(p, ALL, () => saying(p, locale === 'he' ? 'סופיה: הצעת עסקה לג׳ינה' : 'Sofia: a trade offer for Gina')), 'with a line about what is happening').toEqual({});
      await p.server.prepare(p, { moment: 'main', from: seats * 6, full: 12 });
      await settled(p);
      expect(await onEvery(p, ALL, () => audit(p.page)), 'the fullest table there can be').toEqual({});
    });
  }
});

test.describe('every window fits', () => {
  const PHONES: Size[] = ['small Android phone', 'iPhone SE', 'iPhone 15 in Safari', 'iPad', 'laptop'];
  for (const locale of ['he', 'en'] as const) {
    /** Sits down at a full table and looks at one window after the other. */
    const sitDown = async (enter: Enter) => {
      const p = await enter('בודק', { prefs: { locale, ...solo(5, 'expanded') } });
      await p.page.locator('.home-main .big').click();
      await p.calm();
      const found: Record<string, unknown> = {};
      /** Only long texts may be scrolled; whatever belongs to a move has to be in sight at once. */
      const look = async (name: string, open: () => Promise<void>, { close = true, scrolls = false } = {}) => {
        await open();
        await expect(p.dialog().last()).toBeVisible();
        await settled(p, '.modal-back');
        const problems = await onEvery(p, PHONES, async () => [...(await audit(p.page)), ...(scrolls ? [] : await hidden(p))]);
        if (Object.keys(problems).length) found[name] = problems;
        if (close) await p.close();
      };
      return { p, found, look };
    };
    /** How many kinds of ingredients everybody has: as it comes, as many as it gets in a real game, and all there are. */
    const FULL = [0, 8, 12];
    const pick = (p: Player, side: number, nth: number) => p.page.locator('.trade-side').nth(side).locator('.stepper > button:first-child').nth(nth).click();

    const choose = async (p: Player, nth: number, answers = 0) => {
      await p.page.locator('.c-hand').click();
      await p.page.locator('.hand-card').nth(nth).click();
      for (let i = 0; i < answers; i++) await p.page.locator('.hand-ask .pick-item').first().click();
    };

    for (const full of FULL) {
      const much = full ? `${full} kinds of everything` : 'as it comes';

      test(`the shop, trading and a rival (${locale}, ${much})`, async ({ enter }) => {
        const { p, found, look } = await sitDown(enter);
        await p.server.prepare(p, { moment: 'main', from: 30, full });
        await look('shop', () => p.at('shop').click());
        await look('shop, card', async () => {
          await p.at('shop').click();
          await p.page.locator('.tile-card').click();
        });
        await p.at('shop').click();
        // Every article has its own words about what it brings and why it cannot be bought.
        const articles = await onEvery(p, PHONES, () =>
          p.page.evaluate(async () => {
            const body = document.querySelector('.shop .modal-body')!;
            const tall: string[] = [];
            for (const tile of document.querySelectorAll<HTMLElement>('.tile')) {
              tile.click();
              // Long enough for the new words to be there. Nothing has to be painted for measuring.
              await new Promise((done) => setTimeout(done));
              const over = body.scrollHeight - body.clientHeight;
              if (over > 1) tall.push(`${tile.querySelector('.tile-name')!.textContent}: ${over} px have to be scrolled into sight`);
            }
            return tall;
          }),
        );
        expect(articles, 'every article of the shop').toEqual({});
        await p.close();
        await look('trade', async () => {
          await p.page.locator('.controls button:has(svg)').nth(2).click();
          // Neighbours, so that the count of one lies next to the minus of the other.
          if (full) for (const [side, nth] of [[0, 0], [0, 1], [0, 6], [0, 7], [1, 2], [1, 3], [1, 4]] as const) await pick(p, side, nth);
        });
        await look('rival', () => p.page.locator('.seat-open').first().click());
        expect(found).toEqual({});
      });

      test(`what a card asks (${locale}, ${much})`, async ({ enter }) => {
        const { p, found, look } = await sitDown(enter);
        await p.server.prepare(p, { moment: 'main', from: 30, full, hand: ['steal-ingredient', 'swap-number-rival'] });
        await look('which ingredient', () => choose(p, 0, 1));
        await look('which number', () => choose(p, 1, 1));
        await look('ready', () => choose(p, 1, 3));
        expect(found).toEqual({});
      });
    }

    test(`the cards and the menu (${locale})`, async ({ enter }) => {
      const { p, found, look } = await sitDown(enter);
      await p.server.prepare(p, { moment: 'main', from: 30, hand: ['steal-ingredient', 'gain-ingredient', 'swap-number-rival', 'swap-customer-bank', 'steal-supplier'] });
      await look('hand', () => p.page.locator('.c-hand').click());
      await look('hand, which rival', () => choose(p, 2));
      await look('hand, which supplier', () => choose(p, 4, 1));
      await p.server.prepare(p, { moment: 'main', from: 30, hand: ['gain-ingredient', 'gain-ingredient', 'steal-ingredient'] });
      for (let i = 0; i < 2; i++) {
        await choose(p, 0);
        await p.page.locator('.hand-ask .btn-green').click();
        await p.page.locator('.spot').waitFor();
        await p.calm();
      }
      await look('hand, why not', async () => {
        await choose(p, 0);
        await expect(p.page.locator('.hand .why')).toBeVisible();
      });
      await look('menu', () => p.page.locator('.c-menu').click());
      await look('rules', async () => {
        await p.page.locator('.c-menu').click();
        await p.page.locator('.menu-actions .btn').first().click();
      }, { scrolls: true });
      expect(found).toEqual({});
    });

    test(`the bank (${locale})`, async ({ enter }) => {
      const { p, found, look } = await sitDown(enter);
      for (const full of [0, 4, 5, 6, 8, 12]) {
        await p.server.prepare(p, { moment: 'exchange', from: 20, full });
        await look(`bank, ${full}`, () => p.at('exchange').click());
      }
      expect(found).toEqual({});
    });

    test(`the questions (${locale})`, async ({ enter }) => {
      const { p, found, look } = await sitDown(enter);
      await p.server.prepare(p, { moment: 'seven', from: 10 });
      await look('seven', async () => {}, { close: false });
      await p.server.prepare(p, { moment: 'main', from: 20, hand: ['swap-customer-bank'] });
      await look('a new customer', async () => {
        await p.page.locator('.c-hand').click();
        await p.page.locator('.hand-card').first().click();
        await p.page.locator('.hand-ask .btn-green').click();
        await expect(p.page.locator('.choose')).toBeVisible();
      }, { close: false });
      expect(found).toEqual({});
    });

    test(`around the game (${locale})`, async ({ enter }) => {
      const p = await enter('בודק', { prefs: { locale, hints: [] } });
      const found: Record<string, unknown> = {};
      const look = async (name: string) => {
        const problems = await onEvery(p, PHONES, () => audit(p.page));
        if (Object.keys(problems).length) found[name] = problems;
      };
      await look('home');
      for (const [name, place] of [['settings', '.home-nav .btn >> nth=1'], ['friends', '.home-nav .btn >> nth=0'], ['profile', '.me-chip']] as const) {
        await p.page.locator(place).click();
        await expect(p.dialog()).toBeVisible();
        await settled(p, '.modal-back');
        await look(name);
        await p.close();
        await expect(p.dialog()).toHaveCount(0);
      }
      for (const path of ['/play', '/create', '/join/12345']) {
        await p.page.goto(path);
        await expect(p.page.locator('h1')).toBeVisible();
        await look(path);
      }
      await p.page.goto('/create');
      await p.page.locator('.settings-go .big').click();
      await expect(p.page.locator('.lobby-code')).toBeVisible();
      await look('waiting room');
      await p.page.locator('.lobby-facts').click();
      await look('waiting room, settings');
      expect(found).toEqual({});
    });
  }

  test('an offer with a lot in it', async ({ enter }) => {
    const { players } = await gather(enter, ['נותנת', 'מקבל'], { seats: 2, edition: 'מורחבת' });
    const [giver, taker] = players as [Player, Player];
    await giver.server.prepare(giver, { moment: 'main', from: 10, full: 12 });
    for (const [give, get] of [[6, 6], [11, 1], [1, 1]] as const) {
      await giver.page.locator('.controls button:has(svg)').nth(2).click();
      const shelf = (side: number, nth: number) => giver.page.locator('.trade-side').nth(side).locator('.stepper > button:first-child').nth(nth);
      for (let i = 0; i < give; i++) await shelf(0, i).click();
      for (let i = 0; i < get; i++) await shelf(1, 11 - i).click();
      await giver.page.locator('.trade footer .btn-green').click();
      for (const p of players) {
        await expect(p.page.locator('.offer')).toBeVisible();
        await settled(p, '.modal-back');
        expect(await onEvery(p, PHONES, async () => [...(await audit(p.page)), ...(await hidden(p))]), `${give} for ${get}, ${p.name}`).toEqual({});
      }
      await taker.page.locator('.offer .btn-red').click();
      for (const p of players) await expect(p.page.locator('.offer')).toHaveCount(0);
      // The offer can be changed now, or else the form says why not. The next one starts anew.
      const last = give === 1;
      await expect(giver.page.locator('.trade .why')).toHaveCount(last ? 1 : 0);
      if (last) expect(await onEvery(giver, PHONES, async () => [...(await audit(giver.page)), ...(await hidden(giver))]), 'after the last offer').toEqual({});
      await giver.close();
    }
  });

  test('at the end of a game', async ({ enter }) => {
    const p = await enter('בודק', { prefs: solo(5, 'expanded') });
    await p.playNow();
    await p.server.prepare(p, { moment: 'lastPizza' });
    await p.play(p.isOver);
    await settled(p);
    expect(await onEvery(p, ALL, () => audit(p.page))).toEqual({});
  });
});

test('the table follows a new size even when the browser does not report it', async ({ enter }) => {
  const p = await enter('בודק', { prefs: solo(5, 'expanded') });
  await p.page.addInitScript(() => {
    for (const news of ['resize', 'orientationchange']) window.addEventListener(news, (e) => e.stopImmediatePropagation(), true);
  });
  await p.page.reload();
  await p.page.locator('.home-main .big').click();
  await p.calm();
  await p.server.prepare(p, { moment: 'main', from: 30 });
  expect(await onEvery(p, ALL, () => audit(p.page))).toEqual({});
  // The picture of a phone being turned comes and goes the same way.
  await p.page.setViewportSize({ width: 390, height: 844 });
  await expect(p.page.locator('.rotate')).toBeVisible();
  await p.page.setViewportSize({ width: 844, height: 390 });
  await expect(p.page.locator('.rotate')).toHaveCount(0);
  await expect(p.table).toBeVisible();
});

test('a phone held upright asks to be turned', async ({ enter }) => {
  const p = await enter('עומד');
  await p.page.setViewportSize({ width: 393, height: 780 });
  await expect(p.page.getByRole('heading', { name: 'סובבו את המכשיר' })).toBeVisible();
  expect(await audit(p.page)).toEqual([]);
  await p.page.setViewportSize({ width: 780, height: 343 });
  await expect(p.button('שחק עכשיו')).toBeVisible();
});

test('the page cannot be dragged or zoomed away by accident, but zooming stays possible', async ({ enter }) => {
  const p = await enter('אצבעות');
  await p.playNow();
  const style = await p.table.evaluate((n) => getComputedStyle(n).touchAction);
  expect(style).toBe('manipulation');
  expect(await p.page.locator('meta[name=viewport]').getAttribute('content')).not.toMatch(/user-scalable|maximum-scale/);
});

test.describe('accessibility', () => {
  const check = async (p: Player) => {
    const { violations } = await new AxeBuilder({ page: p.page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).exclude('.fx-layer').analyze();
    return violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}: ${n.failureSummary?.split('\n')[1]?.trim()}`));
  };
  test('of the screens', async ({ enter }) => {
    const p = await enter('נגישות', { prefs: { fewerAnimations: true } });
    const found: Record<string, string[]> = {};
    const look = async (name: string) => {
      const problems = await check(p);
      if (problems.length) found[name] = problems;
    };
    await look('home');
    for (const [name, place] of [['settings', '.home-nav .btn >> nth=1'], ['friends', '.home-nav .btn >> nth=0'], ['profile', '.me-chip']] as const) {
      await p.page.locator(place).click();
      await expect(p.dialog()).toBeVisible();
      await look(name);
      await p.close();
    }
    for (const path of ['/play', '/create', '/join']) {
      await p.page.goto(path);
      await expect(p.page.locator('h1')).toBeVisible();
      await look(path);
    }
    await p.page.goto('/create');
    await p.page.locator('.settings-go .big').click();
    await expect(p.page.locator('.lobby-code')).toBeVisible();
    await look('waiting room');
    expect(found).toEqual({});
  });

  test('of the table and its windows', async ({ enter }) => {
    const p = await enter('נגישות', { prefs: { fewerAnimations: true, ...solo(5, 'expanded') } });
    await p.playNow();
    const found: Record<string, string[]> = {};
    const look = async (name: string) => {
      const problems = await check(p);
      if (problems.length) found[name] = problems;
    };
    await p.server.prepare(p, { moment: 'main', from: 30, hand: ['steal-ingredient', 'gain-ingredient', 'swap-number-rival'] });
    await look('table');
    for (const [name, place] of [['shop', '[data-at=shop]'], ['hand', '.c-hand'], ['menu', '.c-menu'], ['rival', '.seat-open >> nth=0'], ['trade', '.controls button:has(svg) >> nth=2']] as const) {
      await p.page.locator(place).click();
      await expect(p.dialog()).toBeVisible();
      await look(name);
      await p.close();
    }
    await p.server.prepare(p, { moment: 'exchange', from: 20 });
    await p.at('exchange').click();
    await look('bank');
    await p.server.prepare(p, { moment: 'seven' });
    await look('seven');
    await p.server.prepare(p, { moment: 'lastPizza' });
    await p.play(p.isOver);
    await look('finish');
    expect(found).toEqual({});
  });
});
