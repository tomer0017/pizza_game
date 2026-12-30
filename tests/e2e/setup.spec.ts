import { audit } from './audit.ts';
import { expect, test, type Player } from './fixtures.ts';

const setup = (p: Player) => p.page.locator('.modal.setup');
const live = (p: Player, row: string) => p.page.locator(`.${row}.live button:not(:disabled)`);
const supplier = (p: Player, id: string) => p.at(`setup/${id}`);

/** Goes through all choices of one player with real taps, and says what was chosen. */
async function choose(p: Player, look: (step: string) => Promise<void> = async () => {}): Promise<{ number: number; gift: string }> {
  await expect(live(p, 'setup-open').first()).toBeEnabled({ timeout: 40_000 });
  await look('take');
  const pick = live(p, 'setup-open').nth(1);
  const number = Number(await pick.locator('.token b').textContent());
  await pick.click();
  await expect(p.page.locator('.setup-hand .token')).toHaveCount(1);
  await look('place');
  await supplier(p, 'cheese').click();
  await expect(supplier(p, 'cheese').locator('.token b')).toHaveText(String(number));
  // Only one of the face-up numbers is for each player.
  await expect(live(p, 'setup-pile')).toHaveCount(7);
  await expect(p.page.locator('.setup-open button:not(:disabled)')).toHaveCount(0);
  await look('draw');
  await live(p, 'setup-pile').nth(2).click();
  await expect(p.page.locator('.setup-hand .token')).toHaveCount(1);
  await live(p, 'setup-pile').nth(4).click();
  await expect(p.page.locator('.setup-hand .token')).toHaveCount(2);
  const second = Number(await p.page.locator('.setup-hand .token b').nth(1).textContent());
  await p.page.locator('.setup-hand button').nth(1).click();
  await look('two');
  await supplier(p, 'dough').click();
  await expect(supplier(p, 'dough').locator('.token b')).toHaveText(String(second));
  await expect(supplier(p, 'sauce').locator('.token b')).toHaveCount(1);
  await expect(p.page.locator('.setup-supplier.live')).toHaveCount(3);
  await look('gift');
  await supplier(p, 'sauce').click();
  return { number, gift: 'sauce' };
}

test('before the first turn the player chooses numbers and one ingredient', async ({ enter }) => {
  const p = await enter('בוחרת', { prefs: { solo: { seats: 5, edition: 'classic', turnSeconds: 0, trading: true, showScores: false, fillWithBots: true, botLevel: 'normal' } } });
  await p.button('שחק עכשיו').click();
  await expect(setup(p)).toBeVisible();
  // Three more than there are players.
  await expect(p.page.locator('.setup-open > *')).toHaveCount(8);
  // The menu can be reached while the others choose.
  await setup(p).getByRole('button', { name: 'תפריט' }).click();
  await expect(p.dialog('תפריט')).toBeVisible();
  await p.close();
  const chosen = await choose(p, async (step) => {
    await p.page.waitForTimeout(300);
    expect(await audit(p.page), step).toEqual([]);
  });
  await expect(setup(p)).toHaveCount(0, { timeout: 40_000 });
  const { state } = await p.server.truth(await p.code());
  const me = state.players.find((x) => x.name === 'בוחרת' || !x.bot)!;
  expect(me.suppliers.cheese).toEqual([chosen.number]);
  expect(Object.values(me.suppliers).map((n) => n.length)).toEqual([1, 1, 1]);
});

test('two people choose one after the other, and both see the same', async ({ enter }) => {
  const [a, b] = await Promise.all([enter('ראשון'), enter('שנייה')]);
  const code = await a.createRoom({ seats: 2, bots: false });
  await b.joinByCode(code);
  await a.button('התחלת משחק').click();
  for (const p of [a, b]) await expect(setup(p)).toBeVisible();
  const id = (await a.server.truth(code)).state.players[0]!.id;
  const [first, second] = (await a.id()) === id ? [a, b] : [b, a];
  await expect(second.page.locator('.setup-row button:not(:disabled)')).toHaveCount(0);
  await choose(first);
  // Whoever comes back in the middle finds everything as it is.
  await second.page.reload();
  await expect(second.page.locator('.setup-open .gone')).toHaveCount(1);
  await choose(second);
  for (const p of [a, b]) await expect(setup(p)).toHaveCount(0);
  await first.primary.waitFor();
  await expect(first.page.locator('.controls')).toHaveAttribute('data-kind', 'roll');
  const { state } = await a.server.truth(code);
  for (const p of state.players) expect(p.stock).toEqual({ sauce: 1 });
  for (const p of [a, b]) await expect(p.at(`${id}/stock/sauce`).locator('.count')).toHaveText('1');
});
