import { activeOf, expect, expectSameTable, GameServer, gather, test, type Player } from './fixtures.ts';

const CUT = /WebSocket|ERR_|Failed to load resource|fetch/;

test.describe('losing the connection', () => {
  test('for a moment: the others see it, and the table is right again afterwards', async ({ enter }) => {
    const { players, code } = await gather(enter, ['במנהרה', 'בבית', 'במשרד']);
    const [away, ...others] = players as [Player, ...Player[]];
    const id = await away.id();
    await away.server.prepare(others[0]!, { moment: 'main', from: 9 });
    await away.page.context().setOffline(true);
    await expect(away.page.getByText('מתחברים מחדש…')).toBeVisible({ timeout: 45_000 });
    for (const p of others) await expect(p.at(`${id}/seat`)).toContainText('מנותק');
    const now = (await away.server.truth(code)).state.turn.number;
    await others[0]!.play(async () => (await away.server.truth(code)).state.turn.number > now);
    await away.page.context().setOffline(false);
    await expect(away.page.getByText('מתחברים מחדש…')).toHaveCount(0);
    for (const p of others) await expect(p.at(`${id}/seat`)).not.toContainText('מנותק');
    away.forgive(CUT);
    await expectSameTable(away.server, code, players);
  });

  test('by closing the tab: the game waits and offers the way back', async ({ enter }) => {
    const { players, code } = await gather(enter, ['סוגר', 'נשארת']);
    const [away, other] = players as [Player, Player];
    const id = await away.id();
    const context = away.page.context();
    const keep = await context.newPage();
    await away.page.close();
    await expect(other.at(`${id}/seat`)).toContainText('מנותק');
    const back = await other.server.truth(code).then(async () => {
      const page = await context.newPage();
      await page.goto('/');
      return page;
    });
    await back.getByRole('button', { name: 'חזרה למשחק' }).click();
    await expect(back.locator('.table')).toBeVisible();
    await expect(other.at(`${id}/seat`)).not.toContainText('מנותק');
    await keep.close();
  });

  test('because somebody leaves for good: a computer takes the chair', async ({ enter }) => {
    const { players, code } = await gather(enter, ['עוזב', 'ממשיכה', 'ממשיך']);
    const [gone, ...others] = players as [Player, ...Player[]];
    const id = await gone.id();
    await gone.button('תפריט').click();
    await gone.button('יציאה מהמשחק').click();
    await expect(gone.dialog()).toContainText('המחשב ימשיך במקומך');
    await gone.dialog().getByRole('button', { name: 'יציאה מהמשחק' }).click();
    await expect(gone.button('שחק עכשיו')).toBeVisible();
    await expect.poll(async () => (await gone.server.truth(code)).state.players.find((p) => p.name === 'עוזב')!.bot).not.toBe(null);
    for (let i = 0; i < 2; i++) {
      const active = await activeOf(others);
      const now = (await active.server.truth(code)).state.turn.number;
      await active.play(async () => (await active.server.truth(code)).state.turn.number > now);
    }
    expect((await gone.server.truth(code)).seats.some((s) => s.id === id && !s.bot)).toBe(false);
    await expectSameTable(gone.server, code, others);
  });

  test('because the server starts again: everybody comes back by themselves', async ({ enter }) => {
    const own = await GameServer.start();
    const players = await Promise.all(['ראשונה', 'שני'].map((name) => enter(name, { server: own })));
    const [host, guest] = players as [Player, Player];
    const code = await host.createRoom({ seats: 2, bots: false });
    await guest.joinByCode(code);
    await host.button('התחלת משחק').click();
    await Promise.all(players.map((p) => p.calm()));
    await own.prepare(host, { moment: 'main', from: 14 });
    const before = (await own.truth(code)).state;
    await own.restart();
    await expectSameTable(own, code, players);
    expect((await own.truth(code)).state).toEqual(before);
    for (const p of players) {
      await expect(p.page.getByText('מתחברים מחדש…')).toHaveCount(0);
      p.forgive(CUT);
    }
    const active = await activeOf(players);
    await active.play(async () => (await own.truth(code)).state.turn.number > before.turn.number);
    await expectSameTable(own, code, players);
    await Promise.all(players.map((p) => p.leaveBrowser()));
    await own.stop();
  });
});

/** Lets the page believe that its tab is out of sight. */
const hide = (p: Player, on: boolean) =>
  p.page.evaluate((on) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => on });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (on ? 'hidden' : 'visible') });
    document.dispatchEvent(new Event('visibilitychange'));
  }, on);

test.describe('a tab in the background', () => {
  test('catches up without a film about the past', async ({ enter }) => {
    const { players, code } = await gather(enter, ['ברקע', 'משחקת']);
    const [hidden, other] = players as [Player, Player];
    await hidden.server.prepare(other, { moment: 'main', from: 8 });
    await hide(hidden, true);
    const now = (await other.server.truth(code)).state.turn.number;
    await other.play(async () => (await other.server.truth(code)).state.turn.number > now);
    await hide(hidden, false);
    await expectSameTable(other.server, code, players);
    await expect(hidden.page.locator('.caption')).toHaveText('התור שלך!');
  });

  test('finds the dice at rest when it comes back in the middle of a roll', async ({ enter }) => {
    const p = await enter('מציצה');
    await p.playNow();
    await p.server.prepare(p, { moment: 'roll', from: 6 });
    // In this order, so that the answer surely arrives while nobody is looking.
    await hide(p, true);
    await p.primary.click();
    await expect(p.page.locator('.controls')).not.toHaveAttribute('data-kind', 'roll');
    const [a, b] = (await p.server.truth(await p.code())).state.turn.dice!;
    await hide(p, false);
    await expect(p.page.locator('.total')).toHaveText(String(a + b));
    await expect(p.page.locator('.die.rolling')).toHaveCount(0);
  });
});
