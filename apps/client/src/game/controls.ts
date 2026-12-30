import type { IngredientId } from '@dough/game-config';
import type { GameAction, GameView, OrderTarget } from '@dough/game-engine';
import { errorText, words } from '../i18n/index.ts';
import { play } from '../lib/audio.ts';
import { toast } from '../lib/toast.ts';
import { act } from './act.ts';
import { carry } from './director.ts';
import { openPanel, useTable } from './store.ts';

/** What the one big button does at this moment. */
export type Primary =
  | { kind: 'roll' }
  | { kind: 'add'; ingredient: IngredientId }
  | { kind: 'serve' }
  | { kind: 'make'; targets: OrderTarget[] }
  | { kind: 'missing'; ingredients: IngredientId[] }
  | { kind: 'none' }
  | { kind: 'choose' }
  | { kind: 'wait' };

/** Leads through a turn with a single button. Only the server's list of legal moves decides what it offers. */
export function primaryOf(view: GameView): Primary {
  const { legal, draft } = view;
  if (!legal.yourTurn) return { kind: 'wait' };
  if (legal.roll) return { kind: 'roll' };
  if (legal.setup || legal.seven || legal.choose) return { kind: 'choose' };
  if (draft) {
    if (legal.serve) return { kind: 'serve' };
    const next = legal.add[0];
    if (next) return { kind: 'add', ingredient: next };
    return { kind: 'missing', ingredients: legal.orders[draft.target].missing };
  }
  const targets = (['personal', 'central'] as const).filter((t) => !legal.orders[t].blocked && !legal.orders[t].missing.length);
  return targets.length ? { kind: 'make', targets } : { kind: 'none' };
}

export function actionOf(primary: Primary): GameAction | null {
  switch (primary.kind) {
    case 'roll':
      return { type: 'roll' };
    case 'add':
      return { type: 'add', ingredient: primary.ingredient };
    case 'serve':
      return { type: 'serve' };
    case 'make':
      return primary.targets.length === 1 ? { type: 'prepare', target: primary.targets[0]! } : null;
    default:
      return null;
  }
}

export function pressPrimary(): void {
  const { view } = useTable.getState();
  if (!view) return;
  const primary = primaryOf(view);
  const action = actionOf(primary);
  if (action) void act(action);
  else if (primary.kind === 'make') openPanel({ kind: 'orders' });
}

/** The player points at a customer: starts the pizza, or says why that does not work yet. */
export function wantOrder(target: OrderTarget): void {
  const { view } = useTable.getState();
  if (!view) return;
  const { legal, draft } = view;
  const { blocked, missing } = legal.orders[target];
  const t = words();
  if (draft?.target === target && legal.yourTurn) return;
  if (!blocked && !missing.length) return void act({ type: 'prepare', target });
  play('tap');
  if (missing.length) toast(`${t.game.missing}: ${missing.map((i) => t.ingredients[i]).join(', ')}`);
  else toast(errorText(blocked!));
}

/** Resolves as soon as the table shows the last move. */
const settled = () =>
  new Promise<void>((resolve) => {
    if (!useTable.getState().waiting) return resolve();
    const stop = useTable.subscribe((s) => {
      if (s.waiting) return;
      stop();
      resolve();
    });
  });

let line: Promise<unknown> = Promise.resolve();
const inLine = new Set<IngredientId>();

/**
 * A tap on the shelf puts an ingredient on the pizza, and so does dragging it there. Quick hands are welcome: what
 * comes while the last ingredient is still in the air waits until it has landed. The second half of a double tap does
 * not count.
 */
export function putIngredient(id: IngredientId, byHand = false): void {
  if (inLine.has(id)) return;
  inLine.add(id);
  line = line
    .then(settled)
    .then(() => putOn(id, byHand))
    .finally(() => inLine.delete(id));
}

async function putOn(id: IngredientId, byHand: boolean): Promise<void> {
  const { view } = useTable.getState();
  if (!view?.legal.yourTurn) return;
  if (view.legal.add.includes(id)) {
    carry(byHand ? id : null);
    return void (await act({ type: 'add', ingredient: id }));
  }
  if (view.draft) {
    const t = words();
    if (view.draft.placed.includes(id)) toast(t.errors['already-placed']);
    else if (view.legal.add.length && view.legal.add.every((i) => i !== id)) toast(t.game.next(t.ingredients[view.legal.add[0]!]));
  }
}
