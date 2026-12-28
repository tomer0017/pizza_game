import { useState } from 'react';
import type { IngredientId } from '@dough/game-config';
import { exchangeRate, recipeOf } from '@dough/game-engine';
import { useWords } from '../../i18n/index.ts';
import { art } from '../../lib/art.ts';
import { Icon } from '../../ui/Icon.tsx';
import { Button, Modal, Times } from '../../ui/kit.tsx';
import { act } from '../act.ts';
import { customerFrom, useBusy, useRules, useView } from '../parts.tsx';
import { openPanel } from '../store.ts';

/** Identical ingredients for one of the player's choice. Only what is really possible can be chosen. */
export function Bank() {
  const t = useWords();
  const rules = useRules();
  const view = useView();
  const busy = useBusy();
  const me = view.players.find((p) => p.id === view.you)!;
  const possible = view.legal.exchange;
  const { missing } = view.legal.orders.personal;
  // Offers first whatever the player can best do without: most is left of it after the deal and their customer's pizza.
  const [give, setGive] = useState<IngredientId | null>(() => {
    const customer = customerFrom(rules, me.order);
    const recipe = customer ? recipeOf(customer) : [];
    const left = (id: IngredientId) => (me.stock[id] ?? 0) - exchangeRate(rules, id) - Number(recipe.includes(id));
    return [...possible].sort((a, b) => left(b) - left(a))[0] ?? null;
  });
  const choices = rules.ingredients.map((i) => i.id).filter((id) => id !== give && (view.bank.stock[id] ?? 0) > 0);
  const [wanted, setWanted] = useState<IngredientId | null>(() => missing.find((id) => id !== give && (view.bank.stock[id] ?? 0) > 0) ?? null);
  const get = wanted && choices.includes(wanted) ? wanted : null;
  const rate = give ? exchangeRate(rules, give) : 0;
  return (
    <Modal title={t.exchange.title} className="bank" onClose={() => openPanel(null)}>
      {!give ? (
        <p className="empty">{t.exchange.none}</p>
      ) : (
        <>
          <div className="pick">
            <h3>{t.exchange.give}</h3>
            <div className="picks" role="radiogroup" aria-label={t.exchange.give}>
              {possible.map((id) => (
                <button key={id} type="button" role="radio" aria-checked={id === give} className="pick-item" onClick={() => setGive(id)}>
                  <img src={art.ingredient(id)} alt="" draggable={false} />
                  <span>{t.ingredients[id]}</span>
                  <Times n={exchangeRate(rules, id)} />
                </button>
              ))}
            </div>
          </div>
          <div className="pick">
            <h3>{t.exchange.get}</h3>
            <div className="picks" role="radiogroup" aria-label={t.exchange.get}>
              {choices.map((id) => (
                <button key={id} type="button" role="radio" aria-checked={id === get} className={`pick-item ${missing.includes(id) ? 'wanted' : ''}`} onClick={() => setWanted(id)}>
                  <img src={art.ingredient(id)} alt="" draggable={false} />
                  <span>{t.ingredients[id]}</span>
                </button>
              ))}
            </div>
          </div>
          <footer className="deal">
            <span className="deal-side">
              {Array.from({ length: rate }, (_, i) => (
                <img key={i} src={art.ingredient(give)} alt="" draggable={false} />
              ))}
            </span>
            <Icon name="next" />
            <span className="deal-side">{get ? <img src={art.ingredient(get)} alt="" draggable={false} /> : <b>?</b>}</span>
            <Button tone="green" disabled={!get || busy} glow={Boolean(get) && !busy} onClick={() => get && void act({ type: 'exchange', give, get }).then((ok) => ok && openPanel(null))}>
              {t.exchange.confirm}
            </Button>
          </footer>
        </>
      )}
    </Modal>
  );
}
