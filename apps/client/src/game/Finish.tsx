import { useEffect, useState } from 'react';
import { ranking } from './ranking.ts';
import { useWords } from '../i18n/index.ts';
import { art } from '../lib/art.ts';
import { ask } from '../lib/net.ts';
import { useReducedMotion } from '../lib/prefs.ts';
import { change, leaveRoom, useRooms } from '../lib/rooms.ts';
import { Icon } from '../ui/Icon.tsx';
import { Button, Face } from '../ui/kit.tsx';
import { customerFrom, useRules, useView } from './parts.tsx';
import { nameOf } from './store.ts';

const CONFETTI = Array.from({ length: 46 }, (_, i) => ({ left: (i * 37) % 100, delay: (i % 13) * 0.23, turn: (i * 53) % 360, kind: i % 5 }));

/** The end of a game: who won, everybody's happy customers, a few numbers and the way to the next game. */
export function Finish() {
  const t = useWords();
  const rules = useRules();
  const view = useView();
  const calm = useReducedMotion();
  const room = useRooms((s) => s.room);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    // Leaves a moment for the last pizza and the applause.
    const id = setTimeout(() => setOpen(true), calm ? 300 : 1300);
    return () => clearTimeout(id);
  }, [calm]);
  if (!open) return null;
  const winner = view.players.find((p) => p.id === view.winner);
  const won = view.winner === view.you;
  const me = room?.seats.find((s) => s.id === view.you);
  const people = room?.seats.filter((s) => !s.bot) ?? [];
  const waiting = Boolean(me?.again) && people.some((s) => s.connected && !s.again);
  return (
    <div className="finish" role="dialog" aria-modal="true" aria-label={won ? t.finish.won : t.finish.lost(winner ? nameOf(winner) : '')}>
      {!calm && (
        <div className="confetti" aria-hidden="true">
          {CONFETTI.map((c, i) => (
            <i key={i} className={`bit-${c.kind}`} style={{ left: `${c.left}%`, animationDelay: `${c.delay}s`, rotate: `${c.turn}deg` }} />
          ))}
        </div>
      )}
      <div className="finish-box">
        <header>
          <img className="trophy" src={art.prop('trophy')} alt="" draggable={false} />
          {winner && <Face id={winner.avatar} happy className="finish-winner" />}
          <h1 className="plate">{won ? t.finish.won : t.finish.lost(winner ? nameOf(winner) : '')}</h1>
        </header>
        <ol className="finish-list paper">
          {ranking(view.players).map((p, i) => (
            <li key={p.id} className={p.id === view.you ? 'you' : ''}>
              <b className="finish-place">{i + 1}</b>
              <Face id={p.avatar} />
              <span className="finish-name">
                {p.id === view.you ? t.common.you : nameOf(p)}
                {people.length > 1 && room?.seats.find((s) => s.id === p.id && !s.bot)?.again && (
                  <i className="again" title={t.finish.wants}>
                    <Icon name="check" />
                    <span className="sr-only">{t.finish.wants}</span>
                  </i>
                )}
              </span>
              <span className="finish-score">
                <img src={art.prop('star')} alt={t.finish.served} draggable={false} /> <b>{p.score}</b>
              </span>
              <span className="finish-customers">
                {p.served?.map((id, k) => {
                  const customer = customerFrom(rules, id);
                  return customer && <Face key={k} id={customer.character} happy />;
                })}
              </span>
              <span className="finish-stats">
                <span>
                  <img src={art.prop('slice')} alt={t.finish.pizzas} draggable={false} /> {p.stats?.pizzas}
                </span>
                <span>
                  <img src={art.prop('coin')} alt={t.finish.earned} draggable={false} /> {p.stats?.coinsEarned}
                </span>
                <span>
                  <img className="mini-back" src={art.back} alt={t.finish.cards} draggable={false} /> {p.stats?.cards}
                </span>
                {rules.turn.tradeOffersPerTurn > 0 && (
                  <span>
                    <Icon name="trade" />
                    <span className="sr-only">{t.finish.trades}</span> {p.stats?.trades}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ol>
        <footer>
          <Button tone="green" icon="restart" glow={!waiting} disabled={waiting} onClick={() => void change(ask('room:rematch', { again: true }))}>
            {waiting ? t.finish.waiting : t.finish.again}
          </Button>
          {waiting && room?.hostId === view.you && <Button onClick={() => void change(ask('room:start', {}))}>{t.finish.startNow}</Button>}
          <Button icon="door" onClick={() => void leaveRoom()}>
            {t.finish.home}
          </Button>
        </footer>
      </div>
    </div>
  );
}
