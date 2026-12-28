import { type ActionCard as Card, type CustomerCard, type IngredientId, type Ruleset } from '@dough/game-config';
import { cardOf, customerOf, recipeOf, type GameView, type PlayerPublic } from '@dough/game-engine';
import type { CSSProperties, ReactNode } from 'react';
import { useWords } from '../i18n/index.ts';
import { art } from '../lib/art.ts';
import { Pizza } from '../pizza/Pizza.tsx';
import { hash } from '../pizza/scatter.ts';
import { Icon } from '../ui/Icon.tsx';
import { Coin, Face } from '../ui/kit.tsx';
import type { Scaled } from './layout.ts';
import { useTable } from './store.ts';

/** Puts a part of the table into its box and sets the size of its unit. */
export const inBox = (box: Scaled): CSSProperties => ({ left: box.x, top: box.y, width: box.w, height: box.h, '--s': `${box.s}px` }) as CSSProperties;

export const useRules = (): Ruleset => useTable((s) => s.rules!);
export const useView = (): GameView => useTable((s) => s.view!);
/** The last move is still on its way to the table. Buttons that send another one wait for it, so no tap gets lost. */
export const useBusy = (): boolean => useTable((s) => s.waiting);

export const customerFrom = (rules: Ruleset, id: string | null | undefined): CustomerCard | null => (id ? customerOf(rules, id) : null);
export const seedOf = (customer: CustomerCard): number => hash(customer.id);

/** A number that counts what has landed and what is still flying. It jumps a little when it changes. */
export function Count({ of, value, className = '' }: { of: string; value: number; className?: string }) {
  const air = useTable((s) => s.air[of] ?? 0);
  const flash = useTable((s) => s.flash[of] ?? 0);
  return (
    <b key={flash} className={`count ${flash ? 'jump' : ''} ${className}`}>
      {Math.max(0, value + air)}
    </b>
  );
}

export type Need = 'have' | 'miss' | 'done' | null;

/** What the shelf says about an ingredient for the order the player is looking at. */
export function needOf(view: GameView, rules: Ruleset, player: PlayerPublic, id: IngredientId): Need {
  const drafting = view.draft && view.turn.player === player.id ? view.draft : null;
  const customer = customerFrom(rules, drafting?.customer ?? player.order);
  if (!customer || !recipeOf(customer).includes(id)) return null;
  if (drafting?.placed.includes(id)) return 'done';
  return (player.stock[id] ?? 0) > 0 ? 'have' : 'miss';
}

/** Width of the number cards of a supplier in em, as table.css draws them. The type shrinks until they fit into the cell. */
const widthOf = (numbers: number[], one: number, two: number): number => numbers.reduce((sum, n) => sum + (n > 9 ? two : one), 0) + (numbers.length - 1) * 0.07;
/** Wider than this they would become too small to read, so they are set closer and a little narrower instead. */
const WIDE = 3.5;
const NARROW = 0.87;

function Numbers({ list, lit }: { list: number[] | undefined; lit: number | null }) {
  const width = list?.length ? widthOf(list, 0.96, 1.42) : 0;
  const narrow = width > WIDE;
  return (
    <span className={`numbers ${narrow ? 'narrow' : ''}`} aria-hidden="true" style={width ? ({ '--w': narrow ? widthOf(list!, 0.86, 1.28) * NARROW : width, '--wide': width, '--narrow': NARROW } as CSSProperties) : undefined}>
      {list ? list.map((n, i) => <em key={i} className={`${n > 9 ? 'long' : ''} ${n === lit ? 'on' : ''}`}>{n}</em>) : <em className="nobody" />}
    </span>
  );
}

/** One place on a shelf: the stock of an ingredient and, apart from it, the numbers of its supplier. */
export function Cell({ player, id, need, children, ...rest }: { player: PlayerPublic; id: IngredientId; need: Need; children?: ReactNode; className?: string }) {
  const t = useWords();
  const lit = useTable((s) => s.lit);
  const numbers = player.suppliers[id];
  const stock = player.stock[id] ?? 0;
  const active = numbers?.includes(lit ?? -1);
  return (
    <span {...rest} className={`cell ${rest.className ?? ''} ${need ? `need-${need}` : ''} ${stock ? '' : 'none'} ${numbers ? 'owned' : ''} ${active ? 'lit' : ''}`} data-at={`${player.id}/stock/${id}`}>
      <img src={art.ingredient(id)} alt="" draggable={false} />
      <Count of={`${player.id}/stock/${id}`} value={stock - (need === 'done' ? 1 : 0)} />
      {need && (
        <i className="mark" aria-hidden="true">
          <Icon name={need === 'miss' ? 'close' : 'check'} />
        </i>
      )}
      <Numbers list={numbers} lit={lit} />
      <span className="sr-only">
        {t.ingredients[id]}: {stock}. {numbers ? `${t.game.supplierNumbers}: ${numbers.join(', ')}` : t.game.noSupplier}
      </span>
      {children}
    </span>
  );
}

/** The toppings of an order as small pictures, with a mark for what is there and what is missing. */
export function Recipe({ customer, missing, base = true }: { customer: CustomerCard; missing?: IngredientId[]; base?: boolean }) {
  const t = useWords();
  const list = base ? recipeOf(customer) : customer.toppings;
  return (
    <ul className="recipe" data-n={list.length}>
      {list.map((id) => (
        <li key={id} className={missing ? (missing.includes(id) ? 'miss' : 'have') : ''}>
          <img src={art.ingredient(id)} alt={t.ingredients[id]} draggable={false} />
          {missing && (
            <i className="mark">
              <Icon name={missing.includes(id) ? 'close' : 'check'} />
              <span className="sr-only">{missing.includes(id) ? t.game.missing : t.game.have}</span>
            </i>
          )}
        </li>
      ))}
    </ul>
  );
}

/** The card of a customer: who it is, which pizza they want and what they pay. */
export function Order({ customer, missing, happy }: { customer: CustomerCard; missing?: IngredientId[]; happy?: boolean }) {
  const t = useWords();
  return (
    <div className="order" key={customer.id}>
      <div className="order-face">
        <Face id={customer.character} happy={happy} />
      </div>
      <Pizza toppings={customer.toppings} seed={seedOf(customer)} small className="order-pizza" />
      <Recipe customer={customer} missing={missing} />
      <div className="order-pay">
        <span className="sr-only">
          {t.people[customer.character]}. {t.game.pays} {t.common.coinsCount(customer.pays)}
        </span>
        <Coin n={customer.pays} />
      </div>
    </div>
  );
}

/** The front of an action card. */
export function CardFront({ card, className = '' }: { card: Card; className?: string }) {
  const t = useWords();
  const { title, text } = t.cards[card.kind];
  return (
    <div className={`action-card kind-${card.kind} ${className}`}>
      <h3>{title}</h3>
      <div className="action-art">
        {card.ingredient ? (
          <>
            <img src={art.file('cards/crate.webp')} alt="" draggable={false} />
            <img className="action-load" src={art.ingredient(card.ingredient)} alt="" draggable={false} />
            <img src={art.file('cards/crate-front.webp')} alt="" draggable={false} />
          </>
        ) : (
          <img src={art.card(card.kind)} alt="" draggable={false} />
        )}
      </div>
      <p>{card.ingredient ? `${t.ingredients[card.ingredient]}: ${text}` : text}</p>
    </div>
  );
}
export const cardFrom = (rules: Ruleset, id: string): Card => cardOf(rules, id);

/** A number card of a supplier with dots that show how often it is rolled, like the pips on a die. */
export function NumberToken({ n, chosen, className = '' }: { n: number; chosen?: boolean; className?: string }) {
  const ways = 6 - Math.abs(7 - n);
  return (
    <span className={`token ${ways >= 5 ? 'hot' : ''} ${chosen ? 'chosen' : ''} ${className}`}>
      <b>{n}</b>
      <i aria-hidden="true">{'•'.repeat(ways)}</i>
    </span>
  );
}
