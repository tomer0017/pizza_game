import { useRef, type PointerEvent } from 'react';
import type { IngredientId } from '@dough/game-config';
import { useWords } from '../i18n/index.ts';
import { art } from '../lib/art.ts';
import { Pizza } from '../pizza/Pizza.tsx';
import { Button, Face } from '../ui/kit.tsx';
import { act } from './act.ts';
import { pressPrimary, primaryOf, putIngredient, wantOrder } from './controls.ts';
import { letGo } from './fx.ts';
import type { Scaled } from './layout.ts';
import { Cell, Count, customerFrom, inBox, needOf, Order, seedOf, useBusy, useRules, useView } from './parts.tsx';
import { openPanel, useTable, who } from './store.ts';
import { Timer } from './Timer.tsx';

/** The local player's own tray: customer, board, shelf and everything there is to press. */
export function Me({ box }: { box: Scaled }) {
  const t = useWords();
  const rules = useRules();
  const view = useView();
  const happy = useTable((s) => s.happy);
  const me = view.players.find((p) => p.id === view.you)!;
  const active = view.legal.yourTurn;
  const customer = customerFrom(rules, me.order);
  const { blocked, missing } = view.legal.orders.personal;
  const target = active && view.draft?.target === 'personal';
  return (
    <section className={`tray me ${active ? 'active' : ''} ${me.closed ? 'closed' : ''}`} style={inBox(box)} data-n={rules.ingredients.length} data-at={`${me.id}/seat`} aria-label={t.common.you}>
      <div className="me-badge">
        <div className="avatar">
          <Face id={me.avatar} happy={active} />
          {active && <Timer ring />}
        </div>
        {active ? <Timer /> : null}
        <div className="purse">
          <span className="pill" data-at={`${me.id}/coins`}>
            <img src={art.prop('coin')} alt={t.common.coins} draggable={false} />
            <Count of={`${me.id}/coins`} value={me.coins} />
          </span>
          <span className="pill" data-at={`${me.id}/score`}>
            <img src={art.prop('star')} alt={t.game.served} draggable={false} />
            <span dir="ltr">
              <Count of={`${me.id}/score`} value={me.score ?? 0} />
              <small>/{rules.turn.customersToWin}</small>
            </span>
          </span>
        </div>
      </div>

      <button type="button" className={`paper-card my-order ${target ? 'target' : ''} ${!blocked && !missing.length && !view.draft ? 'ready' : ''}`} data-at={`${me.id}/order`} onClick={() => wantOrder('personal')}>
        <span className="ribbon">{t.game.mine}</span>
        {customer && <Order customer={customer} missing={missing} happy={happy === customer.id} />}
      </button>

      <Board />

      <div className="shelf paper-card">
        {rules.ingredients.map(({ id }) => (
          <ShelfCell key={id} id={id} />
        ))}
      </div>

      <Controls />
      {me.closed > 0 && <strong className="sign">{t.game.closed}</strong>}
    </section>
  );
}

/** The floured board on which the player's own pizza comes together. */
function Board() {
  const t = useWords();
  const rules = useRules();
  const view = useView();
  const serving = useTable((s) => s.serving);
  const busy = useBusy();
  const draft = view.legal.yourTurn ? view.draft : null;
  const customer = customerFrom(rules, draft?.customer);
  return (
    <div className={`board my-board ${draft ? 'open' : ''}`} data-at="board">
      <img src={art.board} alt="" draggable={false} />
      {customer && <Pizza key={customer.id} toppings={customer.toppings} placed={draft!.placed} baked={serving !== null} seed={seedOf(customer)} animate />}
      {draft && !serving && (
        <div className="board-tools">
          <Button icon="undo" aria-label={t.game.undo} title={t.game.undo} disabled={!draft.placed.length || busy} onClick={() => void act({ type: 'undo' })} />
          <Button icon="close" aria-label={t.game.clear} title={t.game.clear} disabled={busy} onClick={() => void act({ type: 'clear' })} />
        </div>
      )}
      {draft && !draft.placed.length && <span className="board-hint">{t.game.next(t.ingredients.dough)}</span>}
    </div>
  );
}

const DRAG_FROM = 8;

/** A place on the player's own shelf. Tapping it or dragging it to the board puts the ingredient on the pizza. */
function ShelfCell({ id }: { id: IngredientId }) {
  const rules = useRules();
  const view = useView();
  const me = view.players.find((p) => p.id === view.you)!;
  const next = view.legal.add.includes(id);
  // While a pizza is open, everything in stock can be picked up. Whether it fits is said when it is dropped.
  const loose = view.legal.yourTurn && view.draft !== null && (me.stock[id] ?? 0) > 0;
  const drag = useRef<{ x: number; y: number; ghost: HTMLElement | null } | null>(null);
  const dragged = useRef(false);

  const down = (e: PointerEvent) => {
    dragged.current = false;
    if (!loose || e.button) return;
    drag.current = { x: e.clientX, y: e.clientY, ghost: null };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d) return;
    if (!d.ghost) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < DRAG_FROM) return;
      d.ghost = document.createElement('img');
      (d.ghost as HTMLImageElement).src = art.ingredient(id);
      d.ghost.className = 'fx drag-ghost';
      document.querySelector('.fx-layer')?.append(d.ghost);
      dragged.current = true;
      document.querySelector('.my-board')?.classList.add('drop');
    }
    d.ghost.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
  };
  const end = (e: PointerEvent, dropped: boolean) => {
    const d = drag.current;
    drag.current = null;
    if (!d?.ghost) return;
    const board = document.querySelector('.my-board');
    board?.classList.remove('drop');
    const r = board?.getBoundingClientRect();
    const slack = 24;
    const there = dropped && r && e.clientX > r.left - slack && e.clientX < r.right + slack && e.clientY > r.top - slack && e.clientY < r.bottom + slack;
    letGo(d.ghost, there ? r : e.currentTarget.getBoundingClientRect());
    if (there) putIngredient(id, true);
  };
  return (
    <button
      type="button"
      className={`shelf-cell ${next ? 'next' : ''}`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={(e) => end(e, true)}
      onPointerCancel={(e) => end(e, false)}
      onClick={() => {
        // The click that follows a drag is not a tap.
        if (!dragged.current) putIngredient(id);
        dragged.current = false;
      }}
    >
      <Cell player={me} id={id} need={needOf(view, rules, me, id)} />
    </button>
  );
}

function Controls() {
  const t = useWords();
  const rules = useRules();
  const view = useView();
  const waiting = useBusy();
  const { legal } = view;
  const primary = primaryOf(view);
  const label = {
    roll: () => t.game.roll,
    add: () => t.game.next(primary.kind === 'add' ? t.ingredients[primary.ingredient] : ''),
    serve: () => t.game.serve,
    make: () => t.game.make,
    missing: () => `${t.game.missing}: ${primary.kind === 'missing' ? primary.ingredients.map((i) => t.ingredients[i]).join(', ') : ''}`,
    none: () => t.game.make,
    choose: () => t.errors['choose-first'],
    wait: () => t.game.turnOf(who(view.turn.player)),
  }[primary.kind]();
  const main = legal.yourTurn && view.turn.phase === 'main';
  const can = !waiting && ['roll', 'add', 'serve', 'make'].includes(primary.kind);
  const trading = rules.turn.tradeOffersPerTurn > 0;
  // With nothing left to make, passing the turn is the natural next step.
  const done = main && primary.kind === 'none' && !legal.exchange.length && legal.shop.card !== null && legal.shop.suppliers.every((s) => s.blocked) && legal.shop.numbers.every((n) => n.blocked);
  return (
    <div className="controls" data-kind={primary.kind}>
      <Button icon="menu" aria-label={t.common.menu} className="c-menu" onClick={() => openPanel({ kind: 'menu' })} />
      <Button picture={art.prop('stall')} disabled={!main} onClick={() => openPanel({ kind: 'shop' })} data-at="shop">
        {t.game.shop}
      </Button>
      <Button icon="bank" disabled={!main || !legal.exchange.length} onClick={() => openPanel({ kind: 'bank' })} data-at="exchange">
        {t.game.exchange}
      </Button>
      {trading && (
        <Button icon="trade" disabled={!main || (legal.trade.offer !== null && !view.trade)} onClick={() => openPanel({ kind: 'trade' })}>
          {t.game.trade}
        </Button>
      )}
      <Button className="c-hand" picture={art.back} disabled={!view.hand.length} onClick={() => openPanel({ kind: 'hand' })} data-at={`${view.you}/cards`}>
        {t.game.cards}
        {view.hand.length > 0 && <Count of={`${view.you}/cards`} value={view.hand.length} className="badge" />}
      </Button>
      <Button tone="green" className="c-main" glow={can} disabled={!can} onClick={pressPrimary} data-at="primary" {...(primary.kind === 'serve' || primary.kind === 'make' ? { picture: art.prop('slice') } : primary.kind === 'add' ? { picture: art.ingredient(primary.ingredient) } : {})}>
        {label}
      </Button>
      <Button tone="orange" className="c-end" disabled={!legal.endTurn || waiting} glow={done && !waiting} onClick={() => void act({ type: 'end-turn' })} data-at="end">
        {t.game.endTurn}
      </Button>
    </div>
  );
}
