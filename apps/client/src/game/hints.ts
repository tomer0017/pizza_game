import type { GameView } from '@dough/game-engine';
import type { Dictionary } from '../i18n/index.ts';
import { primaryOf } from './controls.ts';

export type HintId = 'roll' | 'customer' | 'make' | 'add' | 'serve' | 'exchange' | 'missing' | 'buy' | 'central' | 'end';
export interface Hint {
  id: HintId;
  text: string;
  /** The place on the table it points at. */
  at: string;
  /** Goes away by itself, because there is nothing to do but look. */
  reading?: boolean;
}

/** The one hint that helps most right now, or none. Things that were explained once are not explained again. */
export function hintFor(view: GameView, t: Dictionary, done: readonly string[]): Hint | null {
  const { legal } = view;
  if (!legal.yourTurn || view.status !== 'playing') return null;
  const primary = primaryOf(view);
  const pick = (hint: Hint): Hint | null => (done.includes(hint.id) ? null : hint);
  if (primary.kind === 'roll') return pick({ id: 'roll', text: t.coach.roll, at: 'primary' });
  if (primary.kind === 'serve') return pick({ id: 'serve', text: t.coach.serve, at: 'primary' });
  if (primary.kind === 'add') return pick({ id: 'add', text: t.coach.add, at: `${view.you}/stock/${primary.ingredient}` });
  if (primary.kind === 'choose' || primary.kind === 'missing') return null;
  if (primary.kind === 'make') return pick({ id: 'make', text: t.coach.make, at: 'primary' });
  const { blocked, missing } = legal.orders.personal;
  const names = missing.map((i) => t.ingredients[i]).join(', ');
  return (
    pick({ id: 'customer', text: t.coach.customer, at: `${view.you}/order`, reading: true }) ??
    (!blocked && missing.length ? pick({ id: 'missing', text: t.coach.missing(names), at: `${view.you}/order`, reading: true }) : null) ??
    (missing.length && legal.exchange.length ? pick({ id: 'exchange', text: t.coach.exchange, at: 'exchange' }) : null) ??
    ([...legal.shop.suppliers, ...legal.shop.numbers].some((s) => !s.blocked) ? pick({ id: 'buy', text: t.coach.buy, at: 'shop' }) : null) ??
    pick({ id: 'central', text: t.coach.central, at: 'central', reading: true }) ??
    pick({ id: 'end', text: t.coach.end, at: 'end' })
  );
}
