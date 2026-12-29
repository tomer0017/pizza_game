import { fileURLToPath } from 'node:url';
import { audit } from './audit.ts';
import { expect, test } from './fixtures.ts';

const preview = (name: string) => fileURLToPath(new URL(`../../assets/dough-district/previews/${name}.png`, import.meta.url));

test('premium artwork loads and all twelve avatars remain selectable', async ({ enter }) => {
  const p = await enter('Artwork QA', { prefs: { locale: 'en', solo: { seats: 5, edition: 'expanded', turnSeconds: 120, showScores: true } } });
  await p.page.setViewportSize({ width: 1440, height: 900 });
  await expect(p.page.locator('.home-main h1 svg text')).toHaveCount(2);
  await p.page.screenshot({ path: preview('game-home') });
  await p.page.locator('.me-chip').click();
  const avatars = p.page.locator('.avatars [role="radio"]');
  await expect(avatars).toHaveCount(12);
  await avatars.last().click();
  await expect(avatars.last()).toHaveAttribute('aria-checked', 'true');
  await p.page.screenshot({ path: preview('game-avatars') });
  await p.close();
  await p.page.reload();
  await expect(p.page.locator('.me-chip img')).toHaveAttribute('src', /enzo-calm/);
  await p.page.locator('.home-main .big').click();
  await p.calm();
  await p.server.prepare(p, { moment: 'main', from: 30 });
  await p.calm();
  await p.page.locator('body').evaluate(async (node) => {
    await Promise.allSettled(node.getAnimations({ subtree: true }).filter((animation) => animation.effect?.getTiming().iterations !== Infinity).map((animation) => animation.finished));
  });
  await expect.poll(() => p.missing()).toEqual([]);
  await expect(p.page.locator('.total')).toBeVisible();
  for (const [name, width, height] of [['desktop', 1440, 900], ['phone', 852, 393]] as const) {
    await p.page.setViewportSize({ width, height });
    await p.page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    expect(await audit(p.page)).toEqual([]);
    await p.page.screenshot({ path: preview(`game-${name}`) });
  }
});
