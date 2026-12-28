import { memo } from 'react';
import type { PlayerPublic } from '@dough/game-engine';
import { useWords } from '../i18n/index.ts';
import { art } from '../lib/art.ts';
import { useRooms } from '../lib/rooms.ts';
import { Pizza } from '../pizza/Pizza.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Face } from '../ui/kit.tsx';
import type { SeatBox } from './layout.ts';
import { Cell, Count, customerFrom, inBox, needOf, Recipe, seedOf, useRules, useView } from './parts.tsx';
import { nameOf, openPanel, useTable } from './store.ts';
import { Timer } from './Timer.tsx';

/** Coins, hidden cards and, if the room shows it, the score of a player. */
export function Purse({ player }: { player: PlayerPublic }) {
  const t = useWords();
  return (
    <div className="purse">
      <span className="pill" data-at={`${player.id}/coins`}>
        <img src={art.prop('coin')} alt={t.common.coins} draggable={false} />
        <Count of={`${player.id}/coins`} value={player.coins} />
      </span>
      <span className="pill" data-at={`${player.id}/cards`}>
        <img className="mini-back" src={art.back} alt={t.game.hand} draggable={false} />
        <Count of={`${player.id}/cards`} value={player.cards} />
      </span>
      {player.score !== null && (
        <span className="pill" data-at={`${player.id}/score`}>
          <img src={art.prop('star')} alt={t.game.served} draggable={false} />
          <Count of={`${player.id}/score`} value={player.score} />
        </span>
      )}
    </div>
  );
}

/** A rival at the table: everything they own that everybody may see. A tap shows it larger. */
export const Seat = memo(function Seat({ player, box, index }: { player: PlayerPublic; box: SeatBox; index: number }) {
  const t = useWords();
  const rules = useRules();
  const view = useView();
  const happy = useTable((s) => s.happy);
  const away = useRooms((s) => s.room?.seats.some((x) => x.id === player.id && !x.bot && !x.connected) ?? false);
  const active = view.turn.player === player.id && view.status === 'playing';
  const customer = customerFrom(rules, player.order);
  const name = nameOf(player);
  return (
    <section
      className={`tray seat ${box.form} ${active ? 'active' : ''} ${player.closed ? 'closed' : ''} ${away ? 'away' : ''}`}
      style={{ ...inBox(box), '--i': index } as React.CSSProperties}
      data-n={rules.ingredients.length}
      data-at={`${player.id}/seat`}
      aria-label={name}
    >
      <button type="button" className="seat-open" aria-label={t.game.details(name)} onClick={() => openPanel({ kind: 'rival', id: player.id })} />
      <div className="avatar">
        <Face id={player.avatar} happy={active} />
        {active && <Timer ring />}
      </div>
      <div className="seat-bar">
        <span className="seat-name">{name}</span>
        {active && <Timer />}
        <Purse player={player} />
      </div>
      <div className="seat-order paper-card" data-at={`${player.id}/order`}>
        {customer && (
          <>
            <Face key={customer.id} id={customer.character} happy={happy === customer.id} className="enter" />
            <Pizza toppings={customer.toppings} seed={seedOf(customer)} small />
            {box.form === 'roomy' && <Recipe customer={customer} base={false} />}
          </>
        )}
      </div>
      <div className="shelf paper-card">
        {rules.ingredients.map(({ id }) => (
          <Cell key={id} player={player} id={id} need={needOf(view, rules, player, id)} />
        ))}
      </div>
      {player.closed > 0 && <strong className="sign">{t.game.closed}</strong>}
      {away && (
        <span className="away-mark">
          <Icon name="offline" /> {t.game.away}
        </span>
      )}
    </section>
  );
});
