import AxeBuilder from '@axe-core/playwright';
import { audit } from './audit.ts';
import { expect, test, type Enter, type Player } from './fixtures.ts';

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
    await p.page.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [width, height] as const);
    // One frame for the new layout, one for the pictures drawn into it.
    await p.page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    const problems = await look();
    if (problems.length) found[size] = problems;
  }
  return found;
}
const ALL = Object.keys(SIZES) as Size[];
const solo = (seats: number, edition: 'classic' | 'expanded', more = {}) => ({ solo: { seats, edition, turnSeconds: 60, showScores: true, ...more } });

test.describe('the table fits', () => {
  for (const [seats, edition, locale] of [[5, 'expanded', 'he'], [5, 'expanded', 'en'], [5, 'classic', 'he'], [4, 'expanded', 'he'], [3, 'expanded', 'en'], [3, 'classic', 'he'], [2, 'expanded', 'he'], [2, 'classic', 'en']] as const) {
    test(`with ${seats} players, ${edition}, ${locale}`, async ({ enter }) => {
      const p = await enter('בודק', { prefs: { locale, ...solo(seats, edition) } });
      await p.page.locator('.home-main .big').click();
      await p.calm();
      await p.server.prepare(p, { moment: 'main', from: seats * 6 });
      expect(await onEvery(p, ALL, () => audit(p.page))).toEqual({});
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
      const look = async (name: string, open: () => Promise<void>, close = true) => {
        await open();
        await expect(p.dialog().last()).toBeVisible();
        const problems = await onEvery(p, PHONES, () => audit(p.page));
        if (Object.keys(problems).length) found[name] = problems;
        if (close) await p.close();
      };
      return { p, found, look };
    };

    test(`the shop, trading and a rival (${locale})`, async ({ enter }) => {
      const { p, found, look } = await sitDown(enter);
      await p.server.prepare(p, { moment: 'main', from: 30 });
      await look('shop', () => p.at('shop').click());
      await look('shop, card', async () => {
        await p.at('shop').click();
        await p.page.locator('.tile-card').click();
      });
      await look('trade', () => p.page.locator('.controls button:has(svg)').nth(2).click());
      await look('rival', () => p.page.locator('.seat-open').first().click());
      expect(found).toEqual({});
    });

    test(`the cards and the menu (${locale})`, async ({ enter }) => {
      const { p, found, look } = await sitDown(enter);
      await p.server.prepare(p, { moment: 'main', from: 30, hand: ['steal-ingredient', 'gain-ingredient', 'swap-number-rival', 'swap-customer-bank', 'steal-supplier'] });
      await look('hand', () => p.page.locator('.c-hand').click());
      await look('hand, a question', async () => {
        await p.page.locator('.c-hand').click();
        await p.page.locator('.hand-card').nth(2).click();
      });
      await look('menu', () => p.page.locator('.c-menu').click());
      await look('rules', async () => {
        await p.page.locator('.c-menu').click();
        await p.page.locator('.menu-actions .btn').first().click();
      });
      expect(found).toEqual({});
    });

    test(`the bank and the questions (${locale})`, async ({ enter }) => {
      const { p, found, look } = await sitDown(enter);
      await p.server.prepare(p, { moment: 'exchange', from: 20 });
      await look('bank', () => p.at('exchange').click());
      await p.server.prepare(p, { moment: 'seven', from: 10 });
      await look('seven', async () => {}, false);
      await p.server.prepare(p, { moment: 'main', from: 20, hand: ['swap-customer-bank'] });
      await look('a new customer', async () => {
        await p.page.locator('.c-hand').click();
        await p.page.locator('.hand-card').first().click();
        await p.page.locator('.hand-ask .btn-green').click();
        await expect(p.page.locator('.choose')).toBeVisible();
      }, false);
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

  test('at the end of a game', async ({ enter }) => {
    const p = await enter('בודק', { prefs: solo(5, 'expanded') });
    await p.playNow();
    await p.server.prepare(p, { moment: 'lastPizza' });
    await p.play(p.isOver);
    expect(await onEvery(p, ALL, () => audit(p.page))).toEqual({});
  });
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
