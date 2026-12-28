import type { IngredientId } from '@dough/game-config';
import { useEffect, useRef } from 'react';
import { reducedMotion } from '../lib/prefs.ts';
import { drawPizza, loadPizza, pizzaImages, PIZZA_RATIO, type PizzaLook } from './draw.ts';

interface Props {
  toppings: readonly IngredientId[];
  /** Everything on the board; a finished pizza when left out. */
  placed?: readonly IngredientId[];
  baked?: boolean;
  seed: number;
  small?: boolean;
  /** Lets new ingredients fall into place and the pizza brown slowly. */
  animate?: boolean;
  className?: string;
}

const LAND = 420;
const BAKE = 650;

/** A pizza that is composed on a canvas from separate layers, so every combination of toppings is possible. */
export function Pizza({ toppings, placed, baked = true, seed, small = false, animate = false, className }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const before = useRef<{ placed: readonly IngredientId[]; baked: boolean } | null>(null);
  const all = placed ?? ['dough', 'sauce', 'cheese', ...toppings];
  const key = `${toppings.join()}|${all.join()}|${baked}|${seed}|${small}`;

  useEffect(() => {
    const node = canvas.current!;
    let frame = 0;
    let gone = false;
    const last = animate && !reducedMotion() ? before.current : null;
    const added = last ? all.filter((id) => !last.placed.includes(id)) : [];
    const entering = added.length === 1 ? added[0] : undefined;
    const bakes = last !== null && baked && !last.baked;
    before.current = { placed: all, baked };
    const look: PizzaLook = { toppings, placed: all as IngredientId[], seed, baked: baked ? 1 : 0, small };
    /** When something began to move. Without it the picture is a finished one. */
    let start: number | null = null;

    /** Draws this moment. Says whether everything has come to rest. */
    const paint = (): boolean => {
      const img = pizzaImages();
      const width = node.clientWidth;
      if (!img || !width) return true;
      const density = Math.min(3, window.devicePixelRatio || 1);
      const [w, h] = [Math.round(width * density), Math.round(width * PIZZA_RATIO * density)];
      if (node.width !== w || node.height !== h) Object.assign(node, { width: w, height: h });
      const ctx = node.getContext('2d')!;
      ctx.setTransform(density, 0, 0, density, 0, 0);
      ctx.clearRect(0, 0, width, width * PIZZA_RATIO);
      ctx.imageSmoothingQuality = 'high';
      const passed = start === null ? Infinity : performance.now() - start;
      const t = Math.min(1, passed / LAND);
      drawPizza(ctx, width, { ...look, baked: bakes ? Math.min(1, passed / BAKE) : look.baked }, img, entering && t < 1 ? { id: entering as IngredientId, t } : undefined);
      return passed >= (bakes ? BAKE : LAND);
    };
    const run = () => {
      if (gone) return;
      if (entering || bakes) start = performance.now();
      const step = () => {
        if (!paint()) frame = requestAnimationFrame(step);
      };
      step();
    };
    if (pizzaImages()) run();
    else loadPizza().then(run, () => {});
    // It also reports once at the beginning, in the middle of a movement.
    const resize = new ResizeObserver(() => void paint());
    resize.observe(node);
    return () => {
      gone = true;
      cancelAnimationFrame(frame);
      resize.disconnect();
    };
    // The key holds everything that changes the picture; the lists are new objects with every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, animate]);

  return <canvas ref={canvas} className={className ? `pizza ${className}` : 'pizza'} aria-hidden="true" />;
}
