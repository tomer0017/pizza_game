import { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { DICE } from '../assets/atlas.ts';
import { useWords } from '../i18n/index.ts';
import { art } from '../lib/art.ts';
import { reducedMotion } from '../lib/prefs.ts';
import { Pizza } from '../pizza/Pizza.tsx';
import { Face } from '../ui/kit.tsx';
import { act } from './act.ts';
import { wantOrder } from './controls.ts';
import type { Scaled, TableLayout } from './layout.ts';
import { cardFrom, CardFront, customerFrom, inBox, Order, seedOf, useRules, useView } from './parts.tsx';
import { nameOf, useTable, who } from './store.ts';

/** The customer that everybody competes for. */
export function Central({ box }: { box: Scaled }) {
  const t = useWords();
  const rules = useRules();
  const view = useView();
  const happy = useTable((s) => s.happy);
  const customer = customerFrom(rules, view.central);
  const { blocked, missing } = view.legal.orders.central;
  const target = view.draft?.target === 'central';
  const ready = !blocked && !missing.length && !view.draft;
  return (
    <button type="button" className={`plaque ${target ? 'target' : ''} ${ready ? 'ready' : ''}`} style={inBox(box)} data-at="central" onClick={() => wantOrder('central')}>
      <span className="ribbon">{t.game.central}</span>
      {customer && <Order customer={customer} missing={missing} happy={happy === customer.id} />}
    </button>
  );
}

/** Frames of the picture: rows 0 and 1 are the faces of both dice, the rest are tumbling ones. */
const tile = (column: number, row: number) => `${(column / (DICE.columns - 1)) * 100}% ${(row / 3) * 100}%`;

function Die({ value, rolling, which }: { value: number | null; rolling: boolean; which: 0 | 1 }) {
  const node = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const die = node.current!;
    if (!rolling || reducedMotion()) {
      if (value) die.style.backgroundPosition = tile(value - 1, which);
      return;
    }
    let frame = Math.floor(Math.random() * 12);
    const timer = setInterval(() => {
      frame = (frame + 1 + Math.floor(Math.random() * 3)) % 12;
      die.style.backgroundPosition = tile(frame % 6, 2 + Math.floor(frame / 6));
    }, 48);
    const side = which ? 1 : -1;
    const tumble = die.animate(
      [
        { transform: `translate(${-160 + side * 20}%, 130%) rotate(${-200 * side}deg) scale(1.25)`, opacity: 0.2 },
        { transform: `translate(${-40 * side}%, -46%) rotate(${-90 * side}deg) scale(1.12)`, opacity: 1, offset: 0.35 },
        { transform: `translate(${24 * side}%, 10%) rotate(${-20 * side}deg)`, offset: 0.6 },
        { transform: `translate(${10 * side}%, -14%) rotate(${8 * side}deg)`, offset: 0.8 },
        { transform: 'none' },
      ],
      { duration: 700, easing: 'ease-out' },
    );
    return () => {
      clearInterval(timer);
      tumble.cancel();
    };
  }, [rolling, value, which]);
  return <span ref={node} className={`die ${rolling ? 'rolling' : ''}`} style={{ backgroundImage: `url(${art.dice})` }} />;
}

/** Two dice in the middle of the table. On the player's turn a tap on them rolls, just like the big button. */
export function Dice({ box }: { box: TableLayout['dice'] }) {
  const t = useWords();
  const { values, rolling, roll } = useTable((s) => s.dice);
  const view = useView();
  const mayRoll = view.legal.roll && !rolling;
  const total = values ? values[0] + values[1] : null;
  const fresh = !rolling && total !== null && roll > 0;
  const old = view.turn.phase === 'roll' && !rolling;
  return (
    <div className={`dice ${box.stacked ? 'stacked' : ''} ${mayRoll ? 'mine' : ''} ${old ? 'old' : ''}`} style={inBox(box)} data-at="centre">
      <button type="button" className="dice-tap" disabled={!mayRoll} aria-label={t.game.roll} onClick={() => void act({ type: 'roll' })}>
        <Die value={values?.[0] ?? 5} rolling={rolling} which={0} />
        <Die value={values?.[1] ?? 3} rolling={rolling} which={1} />
      </button>
      {total !== null && !rolling && (
        <b key={roll} className={`total ${total === 7 ? 'seven' : ''} ${fresh ? 'fresh' : ''}`}>
          {total}
        </b>
      )}
    </div>
  );
}

/** The pizza a rival is making, in the middle where everybody can watch it grow. */
export function RivalKitchen({ box }: { box: Scaled }) {
  const t = useWords();
  const rules = useRules();
  const view = useView();
  const serving = useTable((s) => s.serving);
  const caption = useTable((s) => s.caption);
  const cook = view.players.find((p) => p.id === view.turn.player);
  const customer = customerFrom(rules, view.draft?.customer);
  const open = Boolean(view.draft && customer && cook && cook.id !== view.you);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="kitchen" style={inBox(box)} data-at="stage" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.12 } }} transition={{ type: 'spring', stiffness: 420, damping: 30 }}>
          <div className="board">
            <img src={art.board} alt="" draggable={false} />
            <Pizza toppings={customer!.toppings} placed={view.draft!.placed} baked={serving !== null} seed={seedOf(customer!)} animate />
          </div>
          <div className="kitchen-who">
            <Face id={cook!.avatar} />
            <span>{serving ? caption : t.said.baking(nameOf(cook!))}</span>
            <Face id={customer!.character} happy={serving !== null} />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * What everybody should look at for a moment: a card that was played, or whose turn it is. Both show above an open
 * window. Only whoever is in the menu is busy with something else, and is not shown the cards.
 */
export function Spotlight() {
  const rules = useRules();
  const spot = useTable((s) => (s.spot?.kind === 'card' && s.panel?.kind === 'menu' ? null : s.spot));
  return (
    <AnimatePresence>
      {spot?.kind === 'card' && (
        <motion.div key={spot.card} className="spot" initial={{ scale: 0.3, rotateY: 180, opacity: 0 }} animate={{ scale: 1, rotateY: 0, opacity: 1 }} exit={{ scale: 0.5, opacity: 0, transition: { duration: 0.18 } }} transition={{ type: 'spring', stiffness: 260, damping: 22 }}>
          <CardFront card={cardFrom(rules, spot.card)} />
          <SpotLine by={spot.by} rival={spot.rival} />
        </motion.div>
      )}
      {spot?.kind === 'banner' && (
        <motion.div key={spot.text} className={`banner ${spot.tone}`} initial={{ scaleX: 0.4, opacity: 0 }} animate={{ scaleX: 1, opacity: 1 }} exit={{ opacity: 0, y: -20 }} transition={{ type: 'spring', stiffness: 420, damping: 28 }}>
          {spot.text}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function SpotLine({ by, rival }: { by: string; rival?: string | undefined }) {
  const view = useView();
  const face = (id: string) => view.players.find((p) => p.id === id)?.avatar ?? 'marco';
  return (
    <div className="spot-line">
      <Face id={face(by)} />
      <span>{who(by)}</span>
      {rival && (
        <>
          <i aria-hidden="true">›</i>
          <Face id={face(rival)} />
          <span>{who(rival)}</span>
        </>
      )}
    </div>
  );
}
