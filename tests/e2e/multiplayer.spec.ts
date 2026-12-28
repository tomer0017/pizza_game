import { webkit } from '@playwright/test';
import { activeOf, expect, expectSameTable, gather, test, type Player } from './fixtures.ts';
import type { Wish } from './prepare.ts';

const rivalsOf = (players: Player[], one: Player) => players.filter((p) => p !== one);
/** The players as they sit. They came in at the same moment, so their chairs may stand in any order. */
async function inOrder(players: Player[], code: string): Promise<Player[]> {
  const ids = await Promise.all(players.map((p) => p.id()));
  return (await players[0]!.server.truth(code)).seats.map((s) => players[ids.indexOf(s.id)]!);
}

/** This player's turn at a table where nobody's pizzeria is closed, so that nobody will be left out. */
async function allOpen(p: Player, code: string, hand: Wish['hand'] = []): Promise<void> {
  let from = 8;
  do await p.server.prepare(p, { moment: 'main', from: from++, hand });
  while ((await p.server.truth(code)).state.players.some((x) => x.closed));
}

test.describe('a room', () => {
  test('gathers people by code and by link, and everybody sees the same', async ({ enter }) => {
    const host = await enter('תומר');
    const code = await host.createRoom({ seats: 4, bots: false, timer: '60 שנ׳', edition: 'מורחבת' });
    // The invitation leads straight into this room.
    const share = await host.page.getByRole('link', { name: 'שיתוף בוואטסאפ' }).getAttribute('href');
    expect(decodeURIComponent(share!)).toContain(`${host.server.url}/join/${code}`);
    await host.page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await host.button('העתקת קישור').click();
    expect(await host.page.evaluate(() => navigator.clipboard.readText())).toBe(`${host.server.url}/join/${code}`);

    const byCode = await enter('דניאל');
    await byCode.joinByCode(code);
    // A new guest who opens the link gives a name and nothing else.
    const byLink = await enter('נועה', { path: `/join/${code}` });
    await byLink.page.getByLabel('השם שלך').fill('נועה');
    await byLink.button('כניסה').click();
    await expect(host.button('הוספת מחשב')).toHaveCount(1);
    await host.button('הוספת מחשב').click();
    for (const p of [host, byCode, byLink]) {
      await expect(p.page.locator('.lobby-seat:not(.vacant)')).toHaveCount(4);
      await expect(p.page.locator('.lobby-seats')).toContainText('תומר');
      await expect(p.page.locator('.lobby-seats')).toContainText('דניאל');
      await expect(p.page.locator('.lobby-seats')).toContainText('נועה');
      await expect(p.page.locator('.lobby-facts')).toContainText('מורחבת');
      await expect(p.page.locator('.lobby-facts')).toContainText('60 שנ׳');
    }
    // Only the host decides.
    await expect(byCode.button('התחלת משחק')).toHaveCount(0);
    await byCode.page.locator('.lobby-facts').click();
    await expect(byCode.dialog().getByRole('radio', { name: 'רגילה', exact: true })).toBeDisabled();
    await host.button('התחלת משחק').click();
    await Promise.all([host, byCode, byLink].map((p) => p.calm()));
    await expect(host.page.locator('.seat')).toHaveCount(3);
    await expect(host.page.locator('.me .shelf-cell')).toHaveCount(12);
  });

  test('opens with a pasted invitation', async ({ enter }) => {
    const [host, guest] = await Promise.all([enter('מארחת'), enter('מדביק')]);
    const code = await host.createRoom({ seats: 3, bots: false });
    // The address may have digits of its own.
    const message = `בואו לשחק איתי! https://game.203-0-113-3.example/join/${code}`;
    const shown = guest.page.getByRole('img', { name: 'קוד החדר' });
    await guest.page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await guest.page.evaluate((text) => navigator.clipboard.writeText(text), message);
    await guest.button('הצטרף לחדר').click();
    await guest.button('הדבקה').click();
    await expect(shown).toHaveText(code);
    // A name that is pasted as well leaves the code alone.
    const name = guest.page.getByLabel('השם שלך');
    await guest.page.evaluate(() => navigator.clipboard.writeText('מדביק'));
    await name.press('ControlOrMeta+v');
    await expect(name).toHaveValue('מדביק');
    await expect(shown).toHaveText(code);
    await guest.button('כניסה').click();
    await expect(guest.page.locator('.lobby-code b')).toHaveText(code);
    // Whoever has a name goes straight in.
    await guest.button('חזרה').click();
    await guest.button('הצטרף לחדר').click();
    await guest.page.evaluate((text) => navigator.clipboard.writeText(text), message);
    await guest.page.keyboard.press('ControlOrMeta+v');
    await expect(guest.page.locator('.lobby-code b')).toHaveText(code);
  });

  test('says clearly why somebody cannot come in', async ({ enter }) => {
    const [host, late] = await Promise.all([enter('מארחת'), enter('מאחר')]);
    await late.joinByCodeFails('000000', 'לא מצאנו חדר');
    const code = await host.createRoom({ seats: 2, bots: false });
    const guest = await enter('ראשון');
    await guest.joinByCode(code);
    await late.joinByCodeFails(code, 'החדר מלא');
    await host.button('התחלת משחק').click();
    await host.calm();
    await late.joinByCodeFails(code, 'כבר התחיל');
  });

  test('loses its host and goes on', async ({ enter }) => {
    const [host, guest] = await Promise.all([enter('מארח'), enter('אורחת')]);
    const code = await host.createRoom({ seats: 3, bots: true });
    await guest.joinByCode(code);
    await expect(guest.page.getByText('ממתינים למארח')).toBeVisible();
    await host.button('חזרה').click();
    await expect(host.button('שחק עכשיו')).toBeVisible();
    await guest.button('התחלת משחק').click();
    await guest.calm();
    await expect(guest.page.locator('.seat')).toHaveCount(2);
  });
});

test.describe('at the table', () => {
  for (const people of [2, 3, 4, 5]) {
    test(`${people} people play, and every screen shows the same table`, async ({ enter }) => {
      const names = ['תומר', 'דניאל', 'Noa', 'מאיה', 'Lee'].slice(0, people);
      const { players, code } = await gather(enter, names, { edition: people % 2 ? 'מורחבת' : 'רגילה' });
      const before = (await players[0]!.server.truth(code)).state.turn.number;
      for (let turns = 0; turns < people; turns++) {
        const active = await activeOf(players);
        const now = (await active.server.truth(code)).state.turn.number;
        await active.play(async () => (await active.server.truth(code)).state.turn.number > now);
        await expectSameTable(active.server, code, players);
      }
      expect((await players[0]!.server.truth(code)).state.turn.number).toBe(before + people);
    });
  }

  test('everybody watches a pizza being made, topping by topping', async ({ enter }) => {
    const { players, code } = await gather(enter, ['שפית', 'צופה', 'עוד צופה']);
    const cook = players[0]!;
    const watchers = rivalsOf(players, cook);
    await cook.server.prepare(cook, { moment: 'bake' });
    const id = await cook.id();
    const { state } = await cook.server.truth(code);
    const me = state.players.find((p) => p.id === id)!;
    await cook.at(`${id}/order`).click();
    for (const w of watchers) await expect(w.at('stage')).toContainText('שפית: פיצה בהכנה');
    const empty = await watchers[0]!.at('stage').locator('canvas').screenshot();
    await cook.primary.click();
    await expect.poll(async () => (await watchers[0]!.at('stage').locator('canvas').screenshot()).equals(empty)).toBe(false);
    // The rivals' shelves already show what lies on the board, although it is not used up yet.
    for (const w of watchers) await expect(w.at(`${id}/stock/dough`).locator('.count')).toHaveText(String((me.stock.dough ?? 0) - 1));
    await cook.play(async () => (await cook.server.truth(code)).state.players.find((p) => p.id === id)!.served.length > me.served.length);
    for (const w of watchers) await expect(w.at('stage')).toHaveCount(0);
    await expectSameTable(cook.server, code, players);
  });

  test('a deal: offer, counter-offer, handshake', async ({ enter }) => {
    const { players, code } = await gather(enter, ['סוחרת', 'קונה', 'צופה']);
    const [seller] = players as [Player];
    await seller.server.prepare(seller, { moment: 'main', from: 12 });
    const ids = await Promise.all(players.map((p) => p.id()));
    const { state } = await seller.server.truth(code);
    const mine = state.players.find((p) => p.id === ids[0])!;
    const kinds = ['dough', 'sauce', 'cheese', 'onion', 'mushroom', 'olive', 'feta', 'chili'] as const;
    const names = { dough: 'בצק', sauce: 'רוטב', cheese: 'גבינה', onion: 'בצל', mushroom: 'פטריות', olive: 'זיתים', feta: 'בולגרית', chili: 'צ׳ילי' };
    const give = kinds.find((k) => mine.stock[k])!;
    const [at, theirs] = [1, 2].map((i) => [i, state.players.find((p) => p.id === ids[i])!] as const).find(([, p]) => kinds.some((k) => k !== give && p.stock[k]))!;
    const get = kinds.find((k) => k !== give && theirs.stock[k])!;
    const buyer = players[at]!;
    const other = players.find((p) => p !== seller && p !== buyer)!;

    await seller.button('מסחר').click();
    const form = seller.dialog('מסחר');
    await form.getByRole('radio', { name: buyer.name }).click();
    await form.locator('.trade-side').nth(0).getByRole('button', { name: new RegExp(`^${names[give]} ×`) }).click();
    await form.locator('.trade-side').nth(1).getByRole('button', { name: new RegExp(`^${names[get]} ×`) }).click();
    await form.getByRole('button', { name: 'שליחת הצעה' }).click();
    await expect(seller.dialog()).toContainText('מחכים לתשובה');

    const asked = buyer.dialog(/^הצעת עסקה/);
    await expect(asked).toBeVisible();
    await expect(asked.locator('.goods').nth(0).getByRole('img', { name: names[get] })).toBeVisible();
    await expect(asked.locator('.goods').nth(1).getByRole('img', { name: names[give] })).toBeVisible();
    // The third player is not asked anything.
    await expect(other.dialog()).toHaveCount(0);
    await buyer.button('הצעה נגדית').click();
    await buyer.dialog('הצעה נגדית').getByRole('button', { name: 'שליחת הצעה' }).click();

    await expect(seller.dialog(/^הצעה נגדית/)).toBeVisible();
    await seller.button('מסכים').click();
    await expect(seller.dialog()).toHaveCount(0);
    await expect(buyer.dialog()).toHaveCount(0);
    const after = (await seller.server.truth(code)).state;
    const [mineNow, theirsNow] = [after.players.find((p) => p.id === ids[0])!, after.players.find((p) => p.id === theirs.id)!];
    expect(mineNow.stock[give] ?? 0).toBe(mine.stock[give]! - 1);
    expect(mineNow.stock[get] ?? 0).toBe((mine.stock[get] ?? 0) + 1);
    expect(theirsNow.stock[give] ?? 0).toBe((theirs.stock[give] ?? 0) + 1);
    expect(theirsNow.stock[get] ?? 0).toBe(theirs.stock[get]! - 1);
    await expectSameTable(seller.server, code, players);
  });

  test('whoever hears no is told so, and can change the offer', async ({ enter }) => {
    const { players } = await gather(enter, ['מציעה', 'מסרב']);
    const [asking, saying] = players as [Player, Player];
    await asking.server.prepare(asking, { moment: 'main', from: 12, full: 6 });
    await asking.button('מסחר').click();
    const form = asking.dialog('מסחר');
    const good = (side: number, name: string) => form.locator('.trade-side').nth(side).getByRole('button', { name: new RegExp(`^${name} ×`) });
    await good(0, 'רוטב').click();
    await good(1, 'גבינה').click();
    await form.getByRole('button', { name: 'שליחת הצעה' }).click();
    await saying.dialog(/^הצעת עסקה/).getByRole('button', { name: 'לא תודה' }).click();
    await expect(asking.page.locator('.toast')).toHaveText('מסרב: לא תודה');
    // Everything is still chosen. One more tomato sauce may do.
    await good(0, 'רוטב').click();
    await expect(form.locator('.badge')).toHaveText(['2', '1']);
    await form.getByRole('button', { name: 'שליחת הצעה' }).click();
    const better = saying.dialog(/^הצעת עסקה/);
    await expect(better.locator('.goods').nth(1)).toContainText('×2');
    await better.getByRole('button', { name: 'מסכים' }).click();
    await expect(asking.dialog()).toHaveCount(0);
  });

  test('a window for looking stays open while the others play', async ({ enter }) => {
    const { players, code } = await gather(enter, ['קוראת', 'משחק', 'ממשיכה']);
    const [reader, first, second] = (await inOrder(players, code)) as [Player, Player, Player];
    /** Plays a turn to its end, until everybody has seen whose turn comes next. */
    const finish = async (p: Player, next: Player) => {
      const { number } = (await p.server.truth(code)).state.turn;
      await p.play(async () => (await p.server.truth(code)).state.turn.number > number);
      const id = await next.id();
      for (const x of rivalsOf(players, next)) await expect(x.at(`${id}/seat`)).toHaveClass(/active/);
      await expect.poll(() => next.isMyTurn()).toBe(true);
    };
    await allOpen(first, code);
    await reader.button('תפריט').click();
    await reader.dialog('תפריט').getByRole('button', { name: 'יציאה מהמשחק' }).click();
    const leave = reader.dialog('יציאה מהמשחק');
    await finish(first, second);
    await expect(leave).toBeVisible();
    await leave.getByRole('button', { name: 'ממשיכים לשחק' }).click();

    // Two people look at something. The next turn is for one of them, and that table is cleared.
    await reader.button(`הפיצרייה של ${first.name}`).click();
    await expect(reader.dialog(first.name)).toBeVisible();
    await first.page.locator('.c-hand').click();
    await finish(second, reader);
    await expect(reader.dialog()).toHaveCount(0);
    await expect(first.dialog('הקלפים שלי')).toBeVisible();

    // The menu stays even then, and the call to play shows above it.
    await first.close();
    await first.button('תפריט').click();
    await finish(reader, first);
    await expect(first.dialog('תפריט')).toBeVisible();
  });

  test('whoever misses a turn is told why', async ({ enter }) => {
    const { players, code } = await gather(enter, ['שחף', 'נגה', 'עדי']);
    const [closing, closed, last] = (await inOrder(players, code)) as [Player, Player, Player];
    await allOpen(closing, code, ['shutdown']);
    await closing.page.locator('.c-hand').click();
    await closing.page.locator('.hand-card').click();
    await closing.page.locator('.hand-ask .pick-item', { hasText: closed.name }).click();
    await closing.button('שחק קלף').click();
    await expect(closed.at(`${await closed.id()}/seat`)).toContainText('סגור');
    await closing.calm();
    await closing.at('end').click();
    await expect(closed.page.locator('.banner')).toHaveText('סגור לשיפוצים: התור שלך עובר');
    await expect.poll(() => last.isMyTurn()).toBe(true);
    await expect(closed.at(`${await closed.id()}/seat`)).not.toContainText('סגור');
  });

  test('without trading there is no way to trade', async ({ enter }) => {
    const { players } = await gather(enter, ['א', 'ב'], { trading: false });
    for (const p of players) {
      await expect(p.at('shop')).toBeVisible();
      await expect(p.button('מסחר')).toHaveCount(0);
      await p.page.locator('.seat-open').click();
      await expect(p.dialog()).toBeVisible();
      await expect(p.button('מסחר')).toHaveCount(0);
    }
  });

  test('hidden cards never reach the browser of a rival', async ({ enter }) => {
    const { players, code } = await gather(enter, ['בעלת הקלפים', 'סקרן']);
    const [owner, curious] = players as [Player, Player];
    const heard: string[] = [];
    curious.page.on('websocket', (socket) => socket.on('framereceived', (f) => heard.push(String(f.payload))));
    await curious.page.reload();
    await curious.calm();
    await owner.server.prepare(owner, { moment: 'main', from: 6, hand: ['steal-ingredient', 'shutdown', 'happy-customer'] });
    const { state, gameId } = await owner.server.truth(code);
    const me = state.players.find((p) => p.id !== undefined && p.hand.length === 3)!;
    await expect(curious.at(`${me.id}/cards`).locator('.count')).toHaveText('3');
    expect(heard.join().length).toBeGreaterThan(5000);
    // The rules list all cards that exist; what is asked here is whether anything says who holds which. Only what was said
    // about this game counts: the one before it was dealt differently and may have shown one of these cards openly.
    const updates = heard.filter((h) => h.includes(gameId) && h.includes('"view"')).map((h) => h.slice(h.indexOf('"view"'), h.indexOf('"clock"') > 0 ? h.indexOf('"clock"') : undefined));
    expect(updates.length).toBeGreaterThan(0);
    for (const secret of [...me.hand, ...state.customers.deck.slice(-3), ...state.actions.deck.slice(-3)]) for (const text of updates) expect(text).not.toContain(`"${secret}"`);
    expect(await curious.page.content()).not.toContain(me.hand[0]!);
  });

  test('a double tap rolls the dice once', async ({ enter }) => {
    const { players, code } = await gather(enter, ['מהיר', 'רגוע']);
    const active = await activeOf(players);
    const before = (await active.server.truth(code)).state;
    await active.primary.dblclick({ delay: 5 });
    await expect.poll(async () => (await active.server.truth(code)).state.turn.phase).not.toBe('roll');
    await active.calm();
    expect((await active.server.truth(code)).state.seq).toBe(before.seq + 1);
  });

  test('an iPhone and an Android phone play together', async ({ enter }) => {
    const apple = await webkit.launch();
    const [android, iphone] = await Promise.all([enter('אנדרואיד'), enter('אייפון', { browser: apple })]);
    const code = await android.createRoom({ seats: 2, bots: false });
    await iphone.joinByCode(code);
    await android.button('התחלת משחק').click();
    const players = [android, iphone];
    await Promise.all(players.map((p) => p.calm()));
    for (let i = 0; i < 2; i++) {
      const active = await activeOf(players);
      const now = (await active.server.truth(code)).state.turn.number;
      await active.play(async () => (await active.server.truth(code)).state.turn.number > now);
    }
    await expectSameTable(android.server, code, players);
    await iphone.leaveBrowser();
    await apple.close();
  });
});
