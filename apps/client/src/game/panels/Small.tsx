import { useState } from 'react';
import { useWords } from '../../i18n/index.ts';
import { art } from '../../lib/art.ts';
import { openSheet } from '../../lib/nav.ts';
import { setPrefs, usePrefs, useReducedMotion } from '../../lib/prefs.ts';
import { leaveRoom, useRooms } from '../../lib/rooms.ts';
import { Button, Face, Modal, Switch } from '../../ui/kit.tsx';
import { act } from '../act.ts';
import { Cell, customerFrom, needOf, NumberToken, Order, useBusy, useRules, useView } from '../parts.tsx';
import { Purse } from '../Seat.tsx';
import { nameOf, openPanel } from '../store.ts';

/** After a seven: one coin or one ingredient, with a single tap. */
export function Seven() {
  const t = useWords();
  const rules = useRules();
  const view = useView();
  const busy = useBusy();
  return (
    <Modal title={t.game.seven} className="seven">
      <div className="picks">
        <button type="button" className="pick-item coin-pick" disabled={busy || view.bank.coins < 1} onClick={() => void act({ type: 'seven', take: 'coins' })}>
          <img src={art.prop('coin')} alt="" draggable={false} />
          <span>{t.game.oneCoin}</span>
        </button>
        {rules.ingredients.map(({ id }) => (
          <button key={id} type="button" className={`pick-item ${view.legal.orders.personal.missing.includes(id) ? 'wanted' : ''}`} disabled={busy || (view.bank.stock[id] ?? 0) < 1} onClick={() => void act({ type: 'seven', take: id })}>
            <img src={art.ingredient(id)} alt="" draggable={false} />
            <span>{t.ingredients[id]}</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}

/** Keep what came out of the bag, or stay with what was there before. */
export function Choice() {
  const t = useWords();
  const rules = useRules();
  const { choice, players, you } = useView();
  const busy = useBusy();
  if (!choice) return null;
  const me = players.find((p) => p.id === you)!;
  const side = (id: string | null) => {
    const customer = customerFrom(rules, id);
    return customer && <Order customer={customer} missing={customer.toppings.concat('dough', 'sauce', 'cheese').filter((i) => !(me.stock[i] ?? 0))} />;
  };
  return (
    <Modal title={choice.kind === 'number' ? t.game.keepNumber : t.game.keepCustomer} className="choose">
      <button type="button" className="choose-side" disabled={busy} onClick={() => void act({ type: 'choose', keep: false })}>
        <h3>{t.game.now}</h3>
        {choice.kind === 'number' ? (
          <span className="choose-number">
            <img src={art.ingredient(choice.ingredient)} alt={t.ingredients[choice.ingredient]} draggable={false} />
            <NumberToken n={choice.current} />
          </span>
        ) : (
          side(choice.current)
        )}
        <span className="btn btn-cream">
          <span className="btn-text">{t.game.decline}</span>
        </span>
      </button>
      <button type="button" className="choose-side new" disabled={busy} onClick={() => void act({ type: 'choose', keep: true })}>
        <h3>{t.game.offered}</h3>
        {choice.kind === 'number' ? (
          <span className="choose-number">
            <img src={art.ingredient(choice.ingredient)} alt={t.ingredients[choice.ingredient]} draggable={false} />
            <NumberToken n={choice.offered} />
          </span>
        ) : (
          side(choice.offered)
        )}
        <span className="btn btn-green">
          <span className="btn-text">{t.game.keep}</span>
        </span>
      </button>
    </Modal>
  );
}

/** Both customers can be served: which one first? */
export function Orders() {
  const t = useWords();
  const rules = useRules();
  const view = useView();
  const busy = useBusy();
  const me = view.players.find((p) => p.id === view.you)!;
  return (
    <Modal title={t.game.make} className="choose" onClose={() => openPanel(null)}>
      {(['personal', 'central'] as const).map((target) => {
        const customer = customerFrom(rules, target === 'personal' ? me.order : view.central);
        return (
          customer && (
            <button key={target} type="button" className="choose-side" disabled={busy} onClick={() => void act({ type: 'prepare', target }).then((ok) => ok && openPanel(null))}>
              <h3>{target === 'personal' ? t.game.mine : t.game.central}</h3>
              <Order customer={customer} missing={[]} />
              <span className="btn btn-green">
                <span className="btn-text">{t.game.make}</span>
              </span>
            </button>
          )
        );
      })}
    </Modal>
  );
}

/** A rival, large enough to read everything. */
export function Rival({ id }: { id: string }) {
  const t = useWords();
  const rules = useRules();
  const view = useView();
  const player = view.players.find((p) => p.id === id);
  if (!player) return null;
  const customer = customerFrom(rules, player.order);
  const mayTrade = rules.turn.tradeOffersPerTurn > 0 && view.legal.trade.offer === null;
  return (
    <Modal title={nameOf(player)} className="rival" onClose={() => openPanel(null)} aside={<Purse player={player} />}>
      <div className="rival-who">
        <Face id={player.avatar} />
        {player.closed > 0 && <p className="why">{t.game.closedFor}</p>}
        {mayTrade && (
          <Button tone="green" icon="trade" onClick={() => openPanel({ kind: 'trade', with: id })}>
            {t.game.trade}
          </Button>
        )}
      </div>
      <div className="rival-order">{customer && <Order customer={customer} missing={customer.toppings.concat('dough', 'sauce', 'cheese').filter((i) => !(player.stock[i] ?? 0))} />}</div>
      <div className="shelf" data-n={rules.ingredients.length}>
        {rules.ingredients.map(({ id: i }) => (
          <div key={i} className="rival-cell">
            <Cell player={player} id={i} need={needOf(view, rules, player, i)} />
            <small>{t.ingredients[i]}</small>
          </div>
        ))}
      </div>
    </Modal>
  );
}

export function Menu() {
  const t = useWords();
  const prefs = usePrefs();
  const calm = useReducedMotion();
  const solo = useRooms((s) => s.room?.solo ?? true);
  const [leaving, setLeaving] = useState(false);
  if (leaving)
    return (
      <Modal title={t.game.leave} className="ask" onClose={() => setLeaving(false)}>
        <p>{solo ? t.game.leaveSolo : t.game.leaveText}</p>
        <footer>
          <Button tone="green" onClick={() => openPanel(null)}>
            {t.game.stay}
          </Button>
          <Button tone="red" icon="exit" onClick={() => void leaveRoom()}>
            {t.game.leave}
          </Button>
        </footer>
      </Modal>
    );
  return (
    <Modal title={t.common.menu} className="menu" onClose={() => openPanel(null)}>
      <div className="menu-list">
        <Switch icon="music" label={t.settings.music} value={prefs.music} onChange={(music) => setPrefs({ music })} />
        <Switch icon="sound" label={t.settings.sounds} value={prefs.sounds} onChange={(sounds) => setPrefs({ sounds })} />
        <Switch icon="motion" label={t.settings.motion} value={calm} onChange={(fewerAnimations) => setPrefs({ fewerAnimations })} />
      </div>
      <div className="menu-actions">
        <Button icon="question" onClick={() => openSheet('rules')}>
          {t.settings.rules}
        </Button>
        <Button icon="gear" onClick={() => openSheet('settings')}>
          {t.settings.title}
        </Button>
        <Button tone="red" icon="exit" onClick={() => setLeaving(true)}>
          {t.game.leave}
        </Button>
      </div>
    </Modal>
  );
}

