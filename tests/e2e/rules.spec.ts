import { rulesetFor } from '@dough/game-config';
import { legalFor } from '@dough/game-engine';
import { he } from '../../apps/client/src/i18n/he.ts';
import { expect, test } from './fixtures.ts';

const reason = (verdict: string | null): string | null => verdict && (he.errors as Record<string, string>)[verdict]!;

for (const edition of ['classic', 'expanded'] as const) {
  test(`the screen offers what the rules allow, no more and no less (${edition})`, async ({ enter }) => {
    const rules = rulesetFor(edition);
    const p = await enter('בודקת', { prefs: { solo: { seats: 4, edition, turnSeconds: 0, showScores: true } } });
    await p.playNow();
    const [id, code] = [await p.id(), await p.code()];
    for (const [from, coins] of [[2, 4], [8, 3], [14, 12], [20, 0], [26, 30], [34, 7]] as const) {
      await p.server.prepare(p, { moment: 'main', from, coins });
      const { state } = await p.server.truth(code);
      const me = state.players.find((x) => x.id === id)!;
      const { shop, cards, exchange, trade, orders, endTurn } = legalFor(rules, state, id);
      const when = `turn ${from} with ${coins} coins`;

      const [mine, central] = [orders.personal, orders.central].map((o) => !o.blocked && !o.missing.length);
      const shines = (customer: string) => p.page.locator(customer).evaluate((x) => x.classList.contains('ready'));
      expect(
        {
          shop: await p.at('shop').isEnabled(),
          bank: await p.at('exchange').isEnabled(),
          trade: await p.button('מסחר').isEnabled(),
          cards: await p.at(`${id}/cards`).isEnabled(),
          bake: await p.primary.isEnabled(),
          end: await p.at('end').isEnabled(),
          mine: await shines('.my-order'),
          central: await shines('.plaque'),
        },
        when,
      ).toEqual({ shop: true, bank: exchange.length > 0, trade: !trade.offer, cards: me.hand.length > 0, bake: mine || central, end: endTurn, mine, central });

      await p.at('shop').click();
      const sold = await p.page.locator('.shop').evaluate(async (window) => {
        const found: Record<string, string | null> = {};
        for (const tile of window.querySelectorAll<HTMLElement>('.tile')) {
          tile.click();
          await new Promise((done) => setTimeout(done, 20));
          const reason = window.querySelector('.why')?.textContent.trim() ?? 'no reason given';
          found[tile.querySelector('.tile-name')!.textContent] = window.querySelector<HTMLButtonElement>('.wide')!.disabled ? reason : null;
        }
        return found;
      });
      const allowed = rules.ingredients.map(({ id }) => [he.ingredients[id], reason([...shop.numbers, ...shop.suppliers].find((x) => x.ingredient === id)!.blocked)]);
      expect(sold, `the shop, ${when}`).toEqual({ ...Object.fromEntries(allowed), [he.shop.card]: reason(shop.card) });
      await p.close();

      if (exchange.length) {
        await p.at('exchange').click();
        await expect(p.page.getByRole('radiogroup', { name: he.exchange.give }).getByRole('radio'), `the bank, ${when}`).toHaveCount(exchange.length);
        await p.close();
      }
      for (const [i, card] of me.hand.entries()) {
        const { blocked, picks, rivals } = cards[card]!;
        const { title } = he.cards[rules.actionCards.find((c) => c.id === card)!.kind];
        await p.at(`${id}/cards`).click();
        const hand = p.dialog(he.hand.title);
        await hand.locator('.hand-card').nth(i).click();
        if (blocked) await expect(hand.locator('.why'), `${title}, ${when}`).toHaveText(reason(blocked)!);
        else if (picks[0] === 'rival' && rivals.length > 1) await expect(hand.locator('.hand-ask .pick-item'), `${title}, ${when}`).toHaveCount(rivals.length);
        else await expect(hand.locator('.hand-ask').getByRole('button').first(), `${title}, ${when}`).toBeEnabled();
        await p.close();
      }
    }
  });
}
