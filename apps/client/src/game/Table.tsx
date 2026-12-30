import { useEffect, useMemo } from 'react';
import { useWords } from '../i18n/index.ts';
import { art } from '../lib/art.ts';
import { Logo } from '../ui/Logo.tsx';
import { backCloses, useNav } from '../lib/nav.ts';
import { keepAwake, useViewport } from '../lib/viewport.ts';
import { act } from './act.ts';
import { Central, Dice, RivalKitchen, Spotlight } from './Centre.tsx';
import { Coach } from './Coach.tsx';
import { pressPrimary } from './controls.ts';
import { Finish } from './Finish.tsx';
import { setLayer } from './fx.ts';
import { layoutTable, rivalsOf, type Scaled } from './layout.ts';
import { Me } from './Me.tsx';
import { Bank } from './panels/Bank.tsx';
import { Hand } from './panels/Hand.tsx';
import { Shop } from './panels/Shop.tsx';
import { Setup } from './panels/Setup.tsx';
import { Choice, Menu, Orders, Rival, Seven } from './panels/Small.tsx';
import { Trade } from './panels/Trade.tsx';
import { inBox } from './parts.tsx';
import { Seat } from './Seat.tsx';
import { openPanel, useTable } from './store.ts';

/** The whole game on one screen. */
export function Table() {
  const t = useWords();
  const viewport = useViewport();
  const view = useTable((s) => s.view);
  const intro = useTable((s) => s.intro);
  const you = view?.you ?? '';
  const count = view?.players.length ?? 0;
  const layout = useMemo(() => layoutTable(viewport, Math.max(1, count - 1)), [viewport, count]);

  useEffect(() => {
    void keepAwake(true);
    return () => void keepAwake(false);
  }, []);
  useEffect(() => {
    document.documentElement.style.setProperty('--u', `${layout.u}px`);
  }, [layout.u]);
  useEffect(
    () =>
      backCloses(() => {
        const open = useTable.getState().panel !== null;
        openPanel(null);
        return open;
      }),
    [],
  );
  useKeyboard();

  if (!view) return <div className="table loading">{t.common.loading}</div>;
  const rivals = rivalsOf(view.players, you);
  return (
    <main className={`table ${intro ? 'intro' : ''}`} data-shape={layout.shape} data-players={count} data-over={view.status === 'finished'}>
      <picture className="table-back">
        <source srcSet={art.file(`scenes/table-${layout.shape}.avif`)} type="image/avif" />
        <img src={art.file(`scenes/table-${layout.shape}.webp`)} alt="" draggable={false} />
      </picture>
      {layout.logo && <Logo className="table-logo" style={{ left: layout.logo.x, top: layout.logo.y, width: layout.logo.w, height: layout.logo.h }} />}
      <h1 className="sr-only">Dough District</h1>
      {rivals.map((p, i) => (
        <Seat key={p.id} player={p} box={layout.rivals[i]!} index={i} />
      ))}
      <Central box={layout.plaque} />
      <Dice box={layout.dice} />
      <Caption box={layout.caption} />
      <RivalKitchen box={layout.stage} />
      <Me box={layout.me} />
      <Panels />
      <Spotlight />
      <Coach />
      {view.status === 'finished' && <Finish />}
      <div className="fx-layer" ref={setLayer} aria-hidden="true" />
    </main>
  );
}

/** What is happening right now, in a few words. Screen readers hear it too. */
function Caption({ box }: { box: Scaled }) {
  const caption = useTable((s) => s.caption);
  return (
    <div className="caption" style={inBox(box)} role="status" aria-live="polite">
      {caption && <span key={caption}>{caption}</span>}
    </div>
  );
}

/** At most one window lies over the table. Questions the player must answer come first. */
function Panels() {
  const panel = useTable((s) => s.panel);
  const view = useTable((s) => s.view)!;
  const intro = useTable((s) => s.intro);
  const { legal, trade, setup } = view;
  if (view.status !== 'playing') return panel?.kind === 'menu' ? <Menu /> : null;
  // Everybody watches the preparation. Only the menu can lie in front of it.
  if (setup) return panel?.kind === 'menu' ? <Menu /> : intro ? null : <Setup setup={setup} />;
  const own = panel?.kind === 'trade' ? panel : null;
  // The form and the wait for an answer are one window, so what was chosen is still there after a refusal.
  if (trade && (legal.trade.answer || (own && trade.from === view.you))) return <Trade key={own ? 'mine' : trade.id} partner={own?.with} />;
  if (legal.seven) return <Seven />;
  if (legal.choose) return <Choice />;
  switch (panel?.kind) {
    case 'shop':
      return <Shop />;
    case 'bank':
      return <Bank />;
    case 'trade':
      return <Trade key="mine" partner={panel.with} />;
    case 'hand':
      return <Hand />;
    case 'rival':
      return <Rival id={panel.id} />;
    case 'orders':
      return <Orders />;
    case 'menu':
      return <Menu />;
    default:
      return null;
  }
}

/** On a desktop the game can be played from the keyboard. */
function useKeyboard(): void {
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      const { panel, view } = useTable.getState();
      if (panel || !view || useNav.getState().sheet || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      // A question that must be answered first has the keyboard for itself.
      if (view.setup || view.legal.seven || view.legal.choose || view.legal.trade.answer) return;
      const on = document.activeElement;
      if (on && on !== document.body && on.matches('button, input') && (e.key === ' ' || e.key === 'Enter')) return;
      const main = view.legal.yourTurn && view.turn.phase === 'main';
      switch (e.code) {
        case 'Space':
        case 'Enter':
          e.preventDefault();
          return pressPrimary();
        case 'KeyE':
          return void (view.legal.endTurn && act({ type: 'end-turn' }));
        case 'KeyS':
          return void (main && openPanel({ kind: 'shop' }));
        case 'KeyB':
          return void (main && view.legal.exchange.length && openPanel({ kind: 'bank' }));
        case 'KeyT':
          return void (main && view.legal.trade.offer === null && openPanel({ kind: 'trade' }));
        case 'KeyC':
          return void (view.hand.length && openPanel({ kind: 'hand' }));
        case 'KeyZ':
          return void (view.draft?.placed.length && view.legal.yourTurn && act({ type: 'undo' }));
        case 'Escape':
          return openPanel({ kind: 'menu' });
      }
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, []);
}
