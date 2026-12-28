import { useState } from 'react';
import { waysToRoll, type IngredientId } from '@dough/game-config';
import type { GameView } from '@dough/game-engine';
import { errorText, useWords } from '../../i18n/index.ts';
import { art } from '../../lib/art.ts';
import { Icon } from '../../ui/Icon.tsx';
import { Button, Coin, Modal } from '../../ui/kit.tsx';
import { act } from '../act.ts';
import { NumberToken, useBusy, useRules, useView } from '../parts.tsx';
import { openPanel } from '../store.ts';

type Item = IngredientId | 'card';

/** What most players look for: a supplier or a better number for something their customer wants. */
function suggestion(view: GameView): Item {
  const missing = view.legal.orders.personal.missing;
  const { suppliers, numbers, card } = view.legal.shop;
  const buyable = [...suppliers.filter((s) => !s.blocked).map((s) => s.ingredient), ...numbers.filter((n) => !n.blocked).map((n) => n.ingredient)];
  return buyable.find((i) => missing.includes(i)) ?? buyable[0] ?? (card ? (missing[0] ?? 'dough') : 'card');
}

/**
 * The shop. One tile for every ingredient: whoever has no supplier yet buys one, and whoever has one buys another number
 * for it. Next to them the action cards.
 */
export function Shop() {
  const t = useWords();
  const rules = useRules();
  const view = useView();
  const busy = useBusy();
  const { shop } = view.legal;
  const me = view.players.find((p) => p.id === view.you)!;
  const [item, setItem] = useState<Item>(() => suggestion(view));
  const best = view.market.reduce((b, n, i) => (waysToRoll(n) > waysToRoll(view.market[b] ?? 0) ? i : b), 0);
  const [slot, setSlot] = useState(best);
  const { economy } = rules;

  const offer = (id: IngredientId) => {
    const number = shop.numbers.find((n) => n.ingredient === id);
    if (number) return { kind: 'number' as const, price: economy.numberPrice, blocked: number.blocked, left: null };
    // Everybody keeps the suppliers of the base, so only toppings get here.
    const { blocked, left } = shop.suppliers.find((s) => s.ingredient === id)!;
    return { kind: 'supplier' as const, price: economy.supplierPrice, blocked, left };
  };
  const chosen = item === 'card' ? null : offer(item);
  const blocked = item === 'card' ? shop.card : chosen!.blocked;
  const price = item === 'card' ? economy.actionCardPrice : chosen!.price;
  const buy = async () => {
    const done = await act(item === 'card' ? { type: 'buy-card' } : { type: chosen!.kind === 'number' ? 'buy-number' : 'buy-supplier', ingredient: item, slot });
    if (done) openPanel(null);
  };
  return (
    <Modal title={t.shop.title} className="shop" onClose={() => openPanel(null)} aside={<Coin n={me.coins} className="wallet" />}>
      <div className="shop-grid" data-n={rules.ingredients.length} role="radiogroup" aria-label={t.shop.title}>
        {rules.ingredients.map(({ id }) => {
          const o = offer(id);
          return (
            <button key={id} type="button" role="radio" aria-checked={item === id} className={`tile ${o.blocked ? 'blocked' : ''}`} onClick={() => setItem(id)}>
              <img src={art.ingredient(id)} alt="" draggable={false} />
              <span className="tile-name">{t.ingredients[id]}</span>
              <span className="tile-info">
                {o.kind === 'number' ? <span className="numbers">{me.suppliers[id]!.map((n, i) => <em key={i}>{n}</em>)}</span> : <span className="tile-new">{t.shop.left(o.left)}</span>}
              </span>
              <Coin n={o.price} className={me.coins < o.price ? 'dear' : ''} />
            </button>
          );
        })}
        <button type="button" role="radio" aria-checked={item === 'card'} className={`tile tile-card ${shop.card ? 'blocked' : ''}`} onClick={() => setItem('card')}>
          <img src={art.back} alt="" draggable={false} />
          <span className="tile-name">{t.shop.card}</span>
          <span className="tile-info">
            <span className="tile-new">{t.shop.left(view.bank.cards)}</span>
          </span>
          <Coin n={economy.actionCardPrice} className={me.coins < economy.actionCardPrice ? 'dear' : ''} />
        </button>
      </div>
      <div className="shop-detail">
        {item === 'card' ? (
          <>
            <h3>{t.shop.card}</h3>
            <img className="shop-back" src={art.back} alt="" draggable={false} />
            <p>{t.shop.cardText}</p>
          </>
        ) : (
          <>
            <h3>{chosen!.kind === 'number' ? t.shop.numbers : t.ingredients[item]}</h3>
            <p>{t.shop.brings(rules.ingredients.find((i) => i.id === item)!.kind === 'base' ? rules.turn.yieldBase : rules.turn.yieldTopping, t.ingredients[item])}</p>
            <div className="market" role="radiogroup" aria-label={t.shop.pickNumber}>
              {view.market.map((n, i) => (
                <button key={i} type="button" role="radio" aria-checked={slot === i} aria-label={`${n}: ${t.shop.chance(waysToRoll(n))}`} onClick={() => setSlot(i)}>
                  <NumberToken n={n} chosen={slot === i} />
                </button>
              ))}
            </div>
            <p className="chance">{view.market[slot] !== undefined && t.shop.chance(waysToRoll(view.market[slot]!))}</p>
          </>
        )}
        {blocked && (
          <p className="why">
            <Icon name="block" /> {errorText(blocked)}
          </p>
        )}
        <Button tone="green" className="wide" disabled={blocked !== null || busy} glow={!blocked && !busy} onClick={() => void buy()}>
          {t.shop.buy} <Coin n={price} />
        </Button>
        <small className="note">{t.shop.temporary}</small>
      </div>
    </Modal>
  );
}
