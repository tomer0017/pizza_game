import { BASE_INGREDIENTS, type IngredientId } from '@dough/game-config';
import { PIECES } from '../assets/atlas.ts';
import { art, loadImage } from '../lib/art.ts';
import { scatter, type Piece } from './scatter.ts';

/** Height of a pizza picture for a width of 1. */
export const PIZZA_RATIO = 705 / 960;
/** The camera of all renders looks down at 40 degrees. */
const TILT = Math.sin((40 * Math.PI) / 180);
const RISE = 0.075 * Math.cos((40 * Math.PI) / 180);
/** The picture of a pizza is 2.4 crust radii wide. */
const VIEW = 2.4;

const LAYERS = ['crust', 'sauce', 'cheese'] as const;
export type Doneness = 'raw' | 'baked';

export interface PizzaImages {
  layers: Record<`${(typeof LAYERS)[number]}-${Doneness}`, HTMLImageElement>;
  pieces: HTMLImageElement;
}

let ready: Promise<PizzaImages> | null = null;
let images: PizzaImages | null = null;
export const pizzaImages = (): PizzaImages | null => images;
export function loadPizza(): Promise<PizzaImages> {
  ready ??= (async () => {
    const names = LAYERS.flatMap((l) => [`${l}-raw`, `${l}-baked`] as const);
    const [pieces, ...layers] = await Promise.all([loadImage(art.file('pizza/pieces.webp')), ...names.map((n) => loadImage(art.file(`pizza/${n}.webp`)))]);
    images = { pieces: pieces!, layers: Object.fromEntries(names.map((n, i) => [n, layers[i]])) as PizzaImages['layers'] };
    return images;
  })().catch((error: unknown) => {
    ready = null;
    throw error;
  });
  return ready;
}

export interface PizzaLook {
  /** All toppings of the order, which decide where every piece goes. */
  toppings: readonly IngredientId[];
  /** What is already on the board. */
  placed: readonly IngredientId[];
  seed: number;
  /** 0 is raw, 1 comes out of the oven. */
  baked: number;
  /** Small pictures get fewer and larger pieces, so the toppings can still be told apart. */
  small?: boolean;
}

const cache = new Map<string, Piece[]>();
function piecesOf({ toppings, seed, small }: PizzaLook): Piece[] {
  const key = `${toppings.join()}/${seed}/${small ? 1 : 0}`;
  let pieces = cache.get(key);
  if (!pieces) {
    // Far pieces are drawn first, so near ones lie in front of them.
    pieces = scatter(toppings.length, seed, PIECES.variants, small).sort((a, b) => b.y - a.y);
    if (cache.size > 300) cache.clear();
    cache.set(key, pieces);
  }
  return pieces;
}

/**
 * Draws a pizza into a box of `width` pixels. `entering` is the ingredient that is just landing, with its progress from
 * 0 to 1.
 */
export function drawPizza(ctx: CanvasRenderingContext2D, width: number, look: PizzaLook, img: PizzaImages, entering?: { id: IngredientId; t: number }): void {
  const height = width * PIZZA_RATIO;
  const unit = width / VIEW;
  const layer = (name: (typeof LAYERS)[number], alpha: number, scale = 1) => {
    if (alpha <= 0) return;
    const [w, h] = [width * scale, height * scale];
    const at = [(width - w) / 2, (height - h) / 2, w, h] as const;
    if (look.baked < 1) {
      ctx.globalAlpha = alpha;
      ctx.drawImage(img.layers[`${name}-raw`], ...at);
    }
    if (look.baked > 0) {
      ctx.globalAlpha = alpha * look.baked;
      ctx.drawImage(img.layers[`${name}-baked`], ...at);
    }
    ctx.globalAlpha = 1;
  };
  BASE_INGREDIENTS.forEach((id, i) => {
    if (!look.placed.includes(id)) return;
    const t = entering?.id === id ? entering.t : 1;
    // Dough drops and spreads, sauce and cheese spread from the middle.
    const grow = t >= 1 ? 1 : i === 0 ? 0.72 + 0.28 * overshoot(t) : 0.45 + 0.55 * easeOut(t);
    layer(LAYERS[i]!, Math.min(1, t * 2.2), grow);
  });
  const { size, rows } = PIECES;
  const base = 0.48 * unit * 1.28 * (look.small ? 1.45 : 1);
  const pieces = piecesOf(look);
  const order = new Map<Piece, number>();
  if (entering) pieces.filter((p) => look.toppings[p.topping] === entering.id).forEach((p, i) => order.set(p, i));
  for (const p of pieces) {
    const id = look.toppings[p.topping]!;
    if (!look.placed.includes(id)) continue;
    let [scale, lift, alpha] = [1, 0, 1];
    if (entering?.id === id) {
      // The pieces rain down one after the other.
      const count = order.size;
      const start = (order.get(p)! / count) * 0.55;
      const t = Math.min(1, Math.max(0, (entering.t - start) / 0.45));
      if (t <= 0) continue;
      const fall = 1 - easeIn(t);
      [scale, lift, alpha] = [1 + 0.5 * fall, fall * unit * 0.8, Math.min(1, t * 3)];
    }
    const s = base * scale;
    const row = (rows as readonly string[]).indexOf(id);
    ctx.globalAlpha = alpha;
    ctx.drawImage(img.pieces, p.variant * size, row * size, size, size, width / 2 + p.x * unit - s / 2, height / 2 - (p.y * TILT + RISE) * unit - lift - s / 2, s, s);
  }
  ctx.globalAlpha = 1;
}

const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeIn = (t: number) => t * t;
const overshoot = (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
