import { expect, expectSameTable, gather, test, type Player } from './fixtures.ts';

// Forty seconds of thinking pass in ten.
test.use({ speed: 4 });

test('the clock runs next to the active player and ends the turn without losing anything', async ({ enter }) => {
  const { players, code } = await gather(enter, ['איטית', 'סבלני'], { timer: '40 שנ׳' });
  const [slow, patient] = players as [Player, Player];
  await slow.server.prepare(slow, { moment: 'bake' });
  const id = await slow.id();
  const { state } = await slow.server.truth(code);
  await expect(slow.page.locator('.me [role=timer]')).toHaveText(/0:\d\d/);
  await expect(patient.at(`${id}/seat`).getByRole('timer')).toHaveText(/0:\d\d/);
  await slow.at(`${id}/order`).click();
  await slow.primary.click();
  await expect(patient.at('stage')).toBeVisible();
  await expect.poll(async () => (await slow.server.truth(code)).state.turn.number, { timeout: 15_000 }).toBe(state.turn.number + 1);
  const after = (await slow.server.truth(code)).state;
  expect(after.draft).toBe(null);
  expect(after.players.find((p) => p.id === id)!.stock).toEqual(state.players.find((p) => p.id === id)!.stock);
  await expect(slow.page.locator('.my-board.open')).toHaveCount(0);
  await expect(patient.at('stage')).toHaveCount(0);
  await expect(patient.page.locator('.me [role=timer]')).toHaveText(/0:\d\d/);
  await expectSameTable(slow.server, code, players);
});

test('an open offer disappears for both when the time is up', async ({ enter }) => {
  const { players, code } = await gather(enter, ['מציע', 'מהססת'], { timer: '40 שנ׳' });
  const [offering, hesitating] = players as [Player, Player];
  await offering.server.prepare(offering, { moment: 'main', from: 12 });
  const now = (await offering.server.truth(code)).state.turn.number;
  await offering.button('מסחר').click();
  const form = offering.dialog('מסחר');
  await form.locator('.trade-side').nth(0).getByRole('button').first().click();
  // Something else than what is offered.
  await form.locator('.trade-side').nth(1).locator('button:not(:disabled)').last().click();
  await form.getByRole('button', { name: 'שליחת הצעה' }).click();
  await expect(hesitating.dialog(/^הצעת עסקה/)).toBeVisible();
  await expect.poll(async () => (await offering.server.truth(code)).state.turn.number, { timeout: 15_000 }).toBeGreaterThan(now);
  for (const p of players) await expect(p.dialog()).toHaveCount(0);
  expect((await offering.server.truth(code)).state.trade).toBe(null);
});

test('without anybody at the table the game does not run away', async ({ enter }) => {
  const p = await enter('הפסקה');
  await p.page.locator('.home-options').click();
  await p.choose('זמן לתור', '40 שנ׳');
  await p.button('מתחילים').click();
  await p.calm();
  const code = await p.code();
  await p.server.prepare(p, { moment: 'main', from: 6 });
  await p.page.goto('about:blank');
  // The clock goes on for a while without the player (a phone in a pocket), and the computer players play on.
  await expect.poll(async () => (await p.server.truth(code)).state.turn.number, { timeout: 20_000 }).toBeGreaterThan(7);
  await p.page.goto('/table');
  await p.calm();
  await expect(p.table).toBeVisible();
});
