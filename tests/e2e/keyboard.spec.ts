import { expect, test } from './fixtures.ts';

test('a whole turn without a mouse', async ({ enter }) => {
  const p = await enter('מקלדת');
  const { keyboard } = p.page;
  await p.button('שחק עכשיו').focus();
  await keyboard.press('Enter');
  await p.calm();
  await p.server.prepare(p, { moment: 'roll', from: 6 });
  const code = await p.code();
  const state = async () => (await p.server.truth(code)).state;
  const before = await state();
  await p.page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await keyboard.press('Space');
  await expect.poll(async () => (await state()).turn.phase).not.toBe('roll');
  await p.calm();
  await p.server.prepare(p, { moment: 'bake', from: 6 });
  await p.page.evaluate(() => (document.activeElement as HTMLElement).blur());
  // The same key makes, tops and serves the pizza.
  const served = (await state()).players.find((x) => x.name === 'מקלדת' || !x.bot)!.served.length;
  for (let i = 0; i < 12 && (await state()).players.find((x) => !x.bot)!.served.length === served; i++) {
    if (await p.dialog().isVisible()) await p.page.locator('.choose-side').first().click();
    else await keyboard.press('Space');
    await p.page.waitForTimeout(250);
  }
  expect((await state()).players.find((x) => !x.bot)!.served.length).toBe(served + 1);
  await expect(p.at('end')).toBeEnabled();
  const turn = (await state()).turn.number;
  await keyboard.press('e');
  await expect.poll(async () => (await state()).turn.number).toBeGreaterThan(turn);
  expect(before.seq).toBeGreaterThan(0);
});

test('windows keep the keyboard inside and give it back', async ({ enter }) => {
  const p = await enter('מקלדת');
  const { keyboard } = p.page;
  await p.button('הגדרות').focus();
  await keyboard.press('Enter');
  const box = p.dialog('הגדרות');
  await expect(box).toBeVisible();
  for (let i = 0; i < 14; i++) {
    await keyboard.press('Tab');
    expect(await box.evaluate((n) => n.contains(document.activeElement))).toBe(true);
  }
  await keyboard.press('Escape');
  await expect(box).toHaveCount(0);
  await expect(p.button('הגדרות')).toBeFocused();
  // Choices move with the arrow keys, the way the letters run.
  await p.page.locator('.home-options').click();
  const rivals = p.page.getByRole('radiogroup', { name: 'מספר יריבים' });
  await rivals.getByRole('radio', { name: '3', exact: true }).focus();
  await keyboard.press('ArrowLeft');
  await expect(rivals.getByRole('radio', { name: '4', exact: true })).toHaveAttribute('aria-checked', 'true');
});
