import { useState } from 'react';
import type { CardPicks, NumberRef, Pick, PlayerPublic } from '@dough/game-engine';
import { errorText, useWords } from '../../i18n/index.ts';
import { art } from '../../lib/art.ts';
import { Icon } from '../../ui/Icon.tsx';
import { Button, Face, Modal, Times } from '../../ui/kit.tsx';
import { act } from '../act.ts';
import { cardFrom, CardFront, NumberToken, useBusy, useRules, useView } from '../parts.tsx';
import { nameOf, openPanel } from '../store.ts';

const numbersOf = (p: PlayerPublic): NumberRef[] => Object.entries(p.suppliers).flatMap(([ingredient, list]) => list.map((number) => ({ ingredient: ingredient as NumberRef['ingredient'], number })));

/** The player's hidden cards. A card asks for what it needs, one question at a time, and offers only legal answers. */
export function Hand() {
  const t = useWords();
  const rules = useRules();
  const view = useView();
  const busy = useBusy();
  const [card, setCard] = useState<string | null>(null);
  const [picks, setPicks] = useState<CardPicks>({});
  const legal = card ? view.legal.cards[card] : undefined;
  const me = view.players.find((p) => p.id === view.you)!;

  const answered = (pick: Pick): boolean => (pick === 'rival' ? Boolean(picks.rival) : pick === 'own-number' ? Boolean(picks.mine) : pick === 'rival-number' ? Boolean(picks.theirs) : Boolean(picks.ingredient));
  const question = legal?.picks.find((p) => !answered(p));
  const rival = view.players.find((p) => p.id === picks.rival);
  const choose = (id: string) => {
    const next = view.legal.cards[id];
    setCard(id);
    // With a single possible rival there is nothing to ask.
    setPicks(next && next.picks.includes('rival') && next.rivals.length === 1 ? { rival: next.rivals[0]!.id } : {});
  };
  const playCard = async () => {
    if (card && (await act({ type: 'play', card, picks }))) openPanel(null);
  };
  const title = question && { rival: t.hand.pickRival, 'rival-ingredient': t.hand.pickIngredient, 'rival-supplier': t.hand.pickSupplier, 'own-number': t.hand.pickMine, 'rival-number': t.hand.pickTheirs }[question];

  return (
    <Modal title={t.hand.title} className="hand" onClose={() => openPanel(null)} aside={<small className="secret">{t.hand.secret}</small>}>
      {!view.hand.length && <p className="empty">{t.hand.empty}</p>}
      <div className="hand-cards" role="radiogroup" aria-label={t.hand.title}>
        {view.hand.map((id) => (
          <button key={id} type="button" role="radio" aria-checked={id === card} className={`hand-card ${view.legal.cards[id]?.blocked ? 'blocked' : ''}`} onClick={() => choose(id)}>
            <CardFront card={cardFrom(rules, id)} />
          </button>
        ))}
      </div>
      {legal && (
        <div className="hand-ask">
          {legal.blocked ? (
            <p className="why">
              <Icon name="block" /> {errorText(legal.blocked)}
            </p>
          ) : question ? (
            <>
              <h3>{title}</h3>
              <div className="picks">
                {question === 'rival' &&
                  legal.rivals.map(({ id }) => {
                    const p = view.players.find((x) => x.id === id)!;
                    return (
                      <button key={id} type="button" className="pick-item" onClick={() => setPicks({ rival: id })}>
                        <Face id={p.avatar} />
                        <span>{nameOf(p)}</span>
                      </button>
                    );
                  })}
                {(question === 'rival-ingredient' || question === 'rival-supplier') &&
                  legal.rivals
                    .find((r) => r.id === picks.rival)
                    ?.ingredients.map((id) => (
                      <button key={id} type="button" className="pick-item" onClick={() => setPicks({ ...picks, ingredient: id })}>
                        <img src={art.ingredient(id)} alt="" draggable={false} />
                        <span>{t.ingredients[id]}</span>
                        {question === 'rival-ingredient' ? <Times n={rival?.stock[id] ?? 0} /> : <span className="numbers">{rival?.suppliers[id]?.map((n, i) => <em key={i}>{n}</em>)}</span>}
                      </button>
                    ))}
                {(question === 'own-number' || question === 'rival-number') &&
                  numbersOf(question === 'own-number' ? me : rival!).map((ref, i) => (
                    <button key={i} type="button" className="pick-item" onClick={() => setPicks({ ...picks, [question === 'own-number' ? 'mine' : 'theirs']: ref })}>
                      <img src={art.ingredient(ref.ingredient)} alt={t.ingredients[ref.ingredient]} draggable={false} />
                      <NumberToken n={ref.number} />
                    </button>
                  ))}
              </div>
            </>
          ) : (
            <Button tone="green" glow={!busy} disabled={busy} onClick={() => void playCard()}>
              {t.hand.play}
            </Button>
          )}
          {!legal.blocked && Object.keys(picks).length > 0 && question !== 'rival' && (
            <div className="picked">
              {rival && <Face id={rival.avatar} />}
              {picks.ingredient && <img src={art.ingredient(picks.ingredient)} alt={t.ingredients[picks.ingredient]} draggable={false} />}
              {picks.theirs && <NumberToken n={picks.theirs.number} />}
              {picks.mine && <NumberToken n={picks.mine.number} />}
              {legal.rivals.length > 1 || picks.ingredient || picks.mine || picks.theirs ? <Button icon="undo" aria-label={t.common.back} onClick={() => choose(card!)} /> : null}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
