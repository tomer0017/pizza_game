import type { GameState } from '@dough/game-engine';
import { expect, expectSameTable, gather, test, type Player } from './fixtures.ts';

const TITLES = {
  'gain-ingredient': 'משלוח אקספרס', 'steal-ingredient': 'הדביבון הגיע', 'swap-number-rival': 'החלפת מספרים', 'swap-customer-rival': 'החלפת לקוחות', 'swap-number-bank': 'מספר מהשק',
  'swap-customer-bank': 'לקוח מהרחוב', expired: 'פג תוקף', shutdown: 'סגור לשיפוצים', 'happy-customer': 'לקוח מרוצה', 'steal-supplier': 'המשאית נעלמה', 'steal-card': 'קלף נעלם',
} as const;
type Kind = keyof typeof TITLES;
const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);
const suppliers = (p: GameState['players'][number]) => Object.keys(p.suppliers).length;

/** What must be different after a card, seen from the owner and the rival. */
const EFFECT: Record<Kind, (me: { before: GameState['players'][number]; after: GameState['players'][number] }, rival: { before: GameState['players'][number]; after: GameState['players'][number] }) => void> = {
  'gain-ingredient': (me) => expect(sum(me.after.stock)).toBe(sum(me.before.stock) + 1),
  'steal-ingredient': (me, rival) => {
    expect(sum(me.after.stock)).toBe(sum(me.before.stock) + 1);
    expect(sum(rival.after.stock)).toBe(sum(rival.before.stock) - 1);
  },
  'swap-number-rival': (me, rival) => expect([me.after.suppliers, rival.after.suppliers]).not.toEqual([me.before.suppliers, rival.before.suppliers]),
  'swap-customer-rival': (me, rival) => expect([me.after.order, rival.after.order]).toEqual([rival.before.order, me.before.order]),
  'swap-number-bank': (me) => expect(Object.values(me.after.suppliers).flat()).toHaveLength(Object.values(me.before.suppliers).flat().length),
  'swap-customer-bank': (me) => expect(me.after.order).toBeTruthy(),
  expired: (_me, rival) => expect(sum(rival.after.stock)).toBeLessThan(sum(rival.before.stock)),
  shutdown: (_me, rival) => expect(rival.after.closed).toBe(1),
  'happy-customer': (me) => expect(me.after.served).toHaveLength(me.before.served.length + 1),
  'steal-supplier': (me, rival) => {
    expect(suppliers(me.after)).toBe(suppliers(me.before) + 1);
    expect(suppliers(rival.after)).toBe(suppliers(rival.before) - 1);
    // Only the supplier moves; what is on the shelf stays there.
    expect(rival.after.stock).toEqual(rival.before.stock);
  },
  'steal-card': (me, rival) => {
    expect(me.after.hand).toHaveLength(1);
    expect(rival.after.hand).toHaveLength(rival.before.hand.length - 1);
    expect(rival.before.hand).toContain(me.after.hand[0]);
  },
};

async function playCard(owner: Player, kind: Kind): Promise<void> {
  await owner.button(/^קלפים/).click();
  const hand = owner.dialog('הקלפים שלי');
  await hand.getByRole('radio', { name: new RegExp(TITLES[kind]) }).click();
  // Answers whatever the card asks, always with the first possibility.
  const go = hand.getByRole('button', { name: 'שחק קלף' });
  const pick = hand.locator('.hand-ask .pick-item').first();
  while (!(await go.isVisible())) await pick.click();
  await go.click();
  await expect(hand).toHaveCount(0);
}

for (const kind of Object.keys(TITLES) as Kind[]) {
  test(`the card "${TITLES[kind]}" does what it says, for everybody to see`, async ({ enter }) => {
    const { players, code } = await gather(enter, ['בעלים', 'יריבה'], { edition: 'מורחבת' });
    const [owner, rival] = players as [Player, Player];
    const ids = await Promise.all(players.map((p) => p.id()));
    const of = (state: GameState, i: number) => state.players.find((p) => p.id === ids[i])!;
    await owner.server.prepare(owner, { moment: 'main', from: 16, hand: [kind] });
    const before = (await owner.server.truth(code)).state;
    await playCard(owner, kind);
    await expect(rival.page.locator('.spot')).toContainText(TITLES[kind]);
    if (kind.endsWith('-bank')) {
      await expect(owner.dialog(/להשאיר את המספר החדש|להחליף ללקוח החדש/)).toBeVisible();
      await owner.page.locator('.choose-side.new').click();
    }
    await expectSameTable(owner.server, code, players);
    const after = (await owner.server.truth(code)).state;
    expect(of(after, 0).hand).not.toContain(of(before, 0).hand[0]);
    EFFECT[kind]({ before: of(before, 0), after: of(after, 0) }, { before: of(before, 1), after: of(after, 1) });
  });
}

test.describe('the questions of a card', () => {
  const look = async (p: Player) => {
    await p.button(/^קלפים/).click();
    const hand = p.dialog('הקלפים שלי');
    return {
      hand,
      cards: hand.getByRole('radio'),
      card: (kind: Kind) => hand.getByRole('radio', { name: new RegExp(TITLES[kind]) }),
      asks: (question: string) => expect(hand.getByRole('group', { name: question })).toBeVisible(),
      answer: () => hand.locator('.hand-ask .pick-item').first().click(),
      back: () => hand.getByRole('button', { name: 'חזרה' }).click(),
      go: hand.getByRole('button', { name: 'שחק קלף' }),
    };
  };

  test('can be answered anew, one after the other, or left for another card', async ({ enter }) => {
    const p = await enter('מתלבטת', { prefs: { solo: { seats: 4, edition: 'expanded', turnSeconds: 0, showScores: true } } });
    await p.playNow();
    await p.server.prepare(p, { moment: 'main', from: 16, hand: ['swap-number-rival', 'gain-ingredient'] });
    const { hand, cards, card, asks, answer, back, go } = await look(p);
    await card('swap-number-rival').click();
    await asks('בחירת יריב');
    await expect(cards).toHaveCount(2);
    await answer();
    await asks('המספר של היריב');
    await expect(cards).toHaveCount(1);
    await answer();
    await asks('המספר שלי');
    await answer();
    await expect(go).toBeVisible();
    await back();
    await asks('המספר שלי');
    await back();
    await asks('המספר של היריב');
    await back();
    await asks('בחירת יריב');
    await expect(cards).toHaveCount(2);
    await card('gain-ingredient').click();
    await go.click();
    await expect(hand).toHaveCount(0);
  });

  test('leave out the rival when there is only one', async ({ enter }) => {
    const { players } = await gather(enter, ['אחת', 'שניה'], { seats: 2 });
    const owner = players[0]!;
    await owner.server.prepare(owner, { moment: 'main', from: 16, hand: ['steal-ingredient', 'gain-ingredient'] });
    const { cards, card, asks, back } = await look(owner);
    await card('steal-ingredient').click();
    await asks('בחירת מצרך');
    await back();
    await expect(cards).toHaveCount(2);
    await expect(card('steal-ingredient')).toHaveAttribute('aria-checked', 'false');
  });
});
