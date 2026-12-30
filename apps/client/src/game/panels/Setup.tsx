import { useState } from 'react';
import { BASE_INGREDIENTS, waysToRoll } from '@dough/game-config';
import type { GameView } from '@dough/game-engine';
import { useWords } from '../../i18n/index.ts';
import { art } from '../../lib/art.ts';
import { Icon } from '../../ui/Icon.tsx';
import { Button, Face, Modal } from '../../ui/kit.tsx';
import { act } from '../act.ts';
import { NumberToken, useBusy, useView } from '../parts.tsx';
import { openPanel, who } from '../store.ts';
import { Timer } from '../Timer.tsx';

/** Face-down numbers to point at. The server draws from the whole pile, so it makes no difference which one it is. */
const FACE_DOWN = 7;

/**
 * Before the first turn: everybody in turn puts one face-up number and two face-down ones on their base suppliers, and
 * takes one ingredient. The others watch the same window.
 */
export function Setup({ setup }: { setup: NonNullable<GameView['setup']> }) {
  const t = useWords();
  const view = useView();
  const busy = useBusy();
  const mine = view.legal.setup;
  const player = view.players.find((p) => p.id === view.turn.player)!;
  const at = view.players.indexOf(player);
  const { step, hand } = setup;
  const [picked, setPicked] = useState(0);
  const chosen = hand[picked] === undefined ? 0 : picked;
  const may = (...steps: (typeof step)[]) => mine && !busy && steps.includes(step);
  const say = !mine
    ? t.setup.chooses(who(player.id))
    : { take: t.setup.take, draw: t.setup.draw(2 - hand.length), place: hand.length > 1 ? t.setup.placeTwo : t.setup.place, gift: t.setup.gift }[step];
  return (
    <Modal title={t.setup.title} className="setup" aside={<Button icon="menu" aria-label={t.common.menu} onClick={() => openPanel({ kind: 'menu' })} />}>
      <ol className="setup-order" aria-label={t.setup.order}>
        {view.players.map((p, i) => (
          <li key={p.id} className={i === at ? 'now' : ''} aria-current={i === at ? 'step' : undefined}>
            <Face id={p.avatar} />
            <span>{who(p.id)}</span>
            {i < at && <Icon name="check" />}
            <b dir="ltr" aria-label={t.setup.rolled(setup.rolls[p.id]!.map(([a, b]) => a + b).join(', '))}>
              {setup.rolls[p.id]!.map(([a, b]) => a + b).join('·')}
            </b>
          </li>
        ))}
      </ol>
      <div className="setup-main" data-step={step}>
        <p className="setup-say" role="status">
          <span>{say}</span>
          <Timer />
        </p>
        <div className={`setup-row setup-open ${may('take') ? 'live' : ''}`} role="group" aria-label={t.setup.open}>
          {setup.open.map((n, i) =>
            n === null ? (
              <span key={i} className="token gone" />
            ) : (
              <button key={i} type="button" aria-label={`${n}: ${t.shop.chance(waysToRoll(n))}`} disabled={!may('take')} onClick={() => void act({ type: 'take-number', slot: i })}>
                <NumberToken n={n} />
              </button>
            ),
          )}
        </div>
        <div className={`setup-row setup-pile ${may('draw') ? 'live' : ''}`} role="group" aria-label={t.setup.closed}>
          {Array.from({ length: FACE_DOWN }, (_, i) => (
            <button key={i} type="button" aria-label={t.setup.closedNumber} disabled={!may('take', 'draw')} onClick={() => void act({ type: 'take-number', slot: null })}>
              <span className="token down" aria-hidden="true">
                ?
              </span>
            </button>
          ))}
        </div>
        <div className="setup-place">
          <div className="setup-hand" role="group" aria-label={t.setup.taken}>
            {hand.map((n, i) => (
              <button key={`${i}/${n}`} type="button" aria-label={String(n)} aria-pressed={i === chosen} disabled={!may('place') || hand.length < 2} onClick={() => setPicked(i)} data-at={i === chosen ? 'setup/hand' : undefined}>
                <NumberToken n={n} chosen={i === chosen && step === 'place'} />
              </button>
            ))}
          </div>
          {BASE_INGREDIENTS.map((id) => {
            const number = player.suppliers[id]?.[0];
            const open = may('place') ? number === undefined : may('gift') && (view.bank.stock[id] ?? 0) > 0;
            return (
              <button
                key={id}
                type="button"
                className={`setup-supplier ${open ? 'live' : ''}`}
                disabled={!open}
                data-at={`setup/${id}`}
                onClick={() => {
                  void act(step === 'gift' ? { type: 'take-gift', ingredient: id } : { type: 'place-number', number: hand[chosen]!, ingredient: id });
                  setPicked(0);
                }}
              >
                <img src={art.ingredient(id)} alt="" draggable={false} />
                <span>{t.ingredients[id]}</span>
                {number === undefined ? <i className="token empty" aria-hidden="true" /> : <NumberToken n={number} />}
              </button>
            );
          })}
        </div>
      </div>
    </Modal>
  );
}
