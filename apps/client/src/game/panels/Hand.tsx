import { useEffect, useRef, useState } from 'react';
import type { CardPicks, NumberRef, Pick, PlayerPublic } from '@dough/game-engine';
import { errorText, useWords } from '../../i18n/index.ts';
import { art } from '../../lib/art.ts';
import { Icon } from '../../ui/Icon.tsx';
import { Button, Face, Modal, Times } from '../../ui/kit.tsx';
import { act } from '../act.ts';
import { cardFrom, CardFront, NumberToken, useBusy, useRules, useView } from '../parts.tsx';
import { nameOf, openPanel } from '../store.ts';

/** Where the answer to each question is kept. */
const ANSWER = { rival: 'rival', 'rival-ingredient': 'ingredient', 'rival-supplier': 'ingredient', 'own-number': 'mine', 'rival-number': 'theirs' } as const satisfies Record<Pick, keyof CardPicks>;

/** All numbers of a player, supplier by supplier as on the shelf. */
function Numbers({ player, onPick }: { player: PlayerPublic; onPick: (n: NumberRef) => void }) {
  const t = useWords();
  const rules = useRules();
  return rules.ingredients
    .filter(({ id }) => player.suppliers[id]?.length)
    .map(({ id }) => (
      <div key={id} className="pick-supplier">
        <img src={art.ingredient(id)} alt="" draggable={false} />
        {player.suppliers[id]!.map((number, i) => (
          <button key={i} type="button" className="pick-item" aria-label={`${t.ingredients[id]} ${number}`} onClick={() => onPick({ ingredient: id, number })}>
            <NumberToken n={number} />
          </button>
        ))}
      </div>
    ));
}

function Picked({ ingredient, number }: NumberRef) {
  const t = useWords();
  return (
    <>
      <img src={art.ingredient(ingredient)} alt={t.ingredients[ingredient]} draggable={false} />
      <NumberToken n={number} />
    </>
  );
}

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

  const answered = (pick: Pick): boolean => picks[ANSWER[pick]] !== undefined;
  const question = legal?.picks.find((p) => !answered(p));
  const rival = view.players.find((p) => p.id === picks.rival);
  // The choice of a rival fits below the cards. For everything after it the chosen card stands alone, because there may
  // be a dozen answers.
  const alone = Boolean(legal && !legal.blocked && legal.picks.length && question !== 'rival');
  const choose = (id: string) => {
    const next = view.legal.cards[id];
    setCard(id);
    // With a single possible rival there is nothing to ask.
    setPicks(next && next.picks.includes('rival') && next.rivals.length === 1 ? { rival: next.rivals[0]!.id } : {});
  };
  /** Takes the last answer back, or else puts the card back among the others. */
  const back = () => {
    const last = legal!.picks.findLast(answered);
    // A rival who did not have to be chosen is no answer.
    if (!last || (last === 'rival' && legal!.rivals.length === 1)) {
      setCard(null);
      setPicks({});
    } else setPicks(({ [ANSWER[last]]: _taken, ...rest }) => rest);
  };
  // The answers that were just there are gone; the keyboard and screen readers go on with the next question.
  const ask = useRef<HTMLDivElement>(null);
  useEffect(() => ask.current?.focus({ preventScroll: true }), [card, question]);
  const playCard = async () => {
    if (card && (await act({ type: 'play', card, picks }))) openPanel(null);
  };
  const title = question && { rival: t.hand.pickRival, 'rival-ingredient': t.hand.pickIngredient, 'rival-supplier': t.hand.pickSupplier, 'own-number': t.hand.pickMine, 'rival-number': t.hand.pickTheirs }[question];

  return (
    <Modal title={t.hand.title} className={`hand ${alone ? 'alone' : ''}`} onClose={() => openPanel(null)} aside={<small className="secret">{t.hand.secret}</small>}>
      {!view.hand.length && <p className="empty">{t.hand.empty}</p>}
      <div className="hand-cards" role="radiogroup" aria-label={t.hand.title}>
        {view.hand
          .filter((id) => !alone || id === card)
          .map((id) => (
            <button key={id} type="button" role="radio" aria-checked={id === card} className={`hand-card ${view.legal.cards[id]?.blocked ? 'blocked' : ''}`} onClick={() => choose(id)}>
              <CardFront card={cardFrom(rules, id)} />
            </button>
          ))}
      </div>
      {legal && (
        <div className="hand-ask" role="group" aria-label={title ?? t.hand.play} tabIndex={-1} ref={ask}>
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
                  rules.ingredients
                    .filter(({ id }) => legal.rivals.find((r) => r.id === picks.rival)?.ingredients.includes(id))
                    .map(({ id }) => (
                      <button key={id} type="button" className="pick-item" onClick={() => setPicks({ ...picks, ingredient: id })}>
                        <img src={art.ingredient(id)} alt="" draggable={false} />
                        <span>{t.ingredients[id]}</span>
                        {question === 'rival-ingredient' ? <Times n={rival?.stock[id] ?? 0} /> : <span className="numbers">{rival?.suppliers[id]?.map((n, i) => <em key={i}>{n}</em>)}</span>}
                      </button>
                    ))}
                {question === 'rival-number' && <Numbers player={rival!} onPick={(theirs) => setPicks({ ...picks, theirs })} />}
                {question === 'own-number' && <Numbers player={me} onPick={(mine) => setPicks({ ...picks, mine })} />}
              </div>
            </>
          ) : (
            <Button tone="green" glow={!busy} disabled={busy} onClick={() => void playCard()}>
              {t.hand.play}
            </Button>
          )}
          {alone && (
            <div className="picked">
              <Button icon="undo" onClick={back}>
                {t.common.back}
              </Button>
              {rival && <Face id={rival.avatar} />}
              {picks.ingredient && <img src={art.ingredient(picks.ingredient)} alt={t.ingredients[picks.ingredient]} draggable={false} />}
              {picks.theirs && <Picked {...picks.theirs} />}
              {picks.theirs && picks.mine && <Icon name="trade" />}
              {picks.mine && <Picked {...picks.mine} />}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
