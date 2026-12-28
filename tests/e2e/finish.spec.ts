import { expect, gather, test, type Player } from './fixtures.ts';

test.use({ speed: 10 });

test('a whole game against the computer, with nothing but the buttons on the screen', async ({ enter }) => {
  test.setTimeout(150_000);
  const p = await enter('מתמידה', { prefs: { fewerAnimations: true, solo: { seats: 4, botLevel: 'normal' } } });
  await p.playNow();
  const code = await p.code();
  await p.play(p.isOver);
  const { state } = await p.server.truth(code);
  expect(state.status).toBe('finished');
  const winner = state.players.find((x) => x.id === state.winner)!;
  expect(winner.served).toHaveLength(10);
  await expect(p.page.getByRole('heading', { level: 1, name: winner.bot ? /^הניצחון של / : 'ניצחת!' })).toBeVisible();
  // The end shows everybody's customers.
  const rows = p.page.locator('.finish-list li');
  await expect(rows).toHaveCount(4);
  await expect(rows.first().locator('.finish-customers img')).toHaveCount(10);
  expect(await p.page.locator('.finish-customers img').count()).toBe(state.players.reduce((sum, x) => sum + x.served.length, 0));
  await p.button('משחק חוזר').click();
  await expect(p.page.locator('.finish')).toHaveCount(0);
  await p.calm();
  expect(await p.code()).toBe(code);
  expect((await p.server.truth(code)).gameId).not.toBe(null);
  expect((await p.server.truth(code)).state.status).toBe('playing');
  expect((await p.me())!).toMatchObject({ games: 1 });
});

test('the last pizza wins for everybody to see, and the same people play again', async ({ enter }) => {
  const { players, code } = await gather(enter, ['מנצחת', 'שני', 'שלישית']);
  const [first, ...others] = players as [Player, ...Player[]];
  await first.server.prepare(first, { moment: 'lastPizza' });
  const before = await first.server.truth(code);
  await first.play(first.isOver);
  await expect(first.page.getByRole('heading', { name: 'ניצחת!' })).toBeVisible();
  for (const p of others) await expect(p.page.getByRole('heading', { name: 'הניצחון של מנצחת!' })).toBeVisible();
  const list = await first.page.locator('.finish-score').allTextContents();
  for (const p of others) expect(await p.page.locator('.finish-score').allTextContents()).toEqual(list);

  await first.button('משחק חוזר').click();
  await expect(first.button('ממתינים לאחרים…')).toBeDisabled();
  await others[0]!.button('משחק חוזר').click();
  await expect(others[1]!.page.getByText('רוצה עוד משחק')).toHaveCount(2);
  await others[1]!.button('משחק חוזר').click();
  for (const p of players) await p.calm();
  const next = await first.server.truth(code);
  expect(next.gameId).not.toBe(before.gameId);
  expect(next.state.status).toBe('playing');
  expect(next.state.players.map((p) => p.name).toSorted()).toEqual(players.map((p) => p.name).toSorted());
});

test('whoever goes home does not hold up the others', async ({ enter }) => {
  const { players, code } = await gather(enter, ['נשארת', 'נשאר', 'הולכת']);
  const [stays, too, leaves] = players as [Player, Player, Player];
  await stays.server.prepare(stays, { moment: 'lastPizza' });
  await stays.play(stays.isOver);
  await leaves.button('למסך הראשי').click();
  await expect(leaves.button('שחק עכשיו')).toBeVisible();
  await stays.button('משחק חוזר').click();
  await too.button('משחק חוזר').click();
  await Promise.all([stays.calm(), too.calm()]);
  await expect(stays.page.locator('.finish')).toHaveCount(0);
  expect((await stays.server.truth(code)).state.players.filter((p) => !p.bot)).toHaveLength(2);
});
