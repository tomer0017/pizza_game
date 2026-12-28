/** A small seeded generator, so the same order always looks the same on every screen. */
export function seeded(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const hash = (text: string): number => [...text].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7);

export interface Piece {
  /** Which topping of the order this piece belongs to. */
  topping: number;
  /** Place on the pizza, seen from above; the crust has a radius of 1. */
  x: number;
  y: number;
  variant: number;
}

const SPREAD = 0.66;
const PER_TOPPING = [0, 9, 7, 5];

/**
 * Places for all toppings of an order at once. The first piece of every topping comes before the second of any, so the
 * kinds mix naturally, and the pieces of one topping do not move when the next one is added.
 */
export function scatter(toppings: number, seed: number, variants: number, sparse = false): Piece[] {
  const random = seeded(seed);
  const each = sparse ? Math.max(3, Math.round((PER_TOPPING[toppings] ?? 4) * 0.62)) : (PER_TOPPING[toppings] ?? 4);
  const pieces: Piece[] = [];
  for (let i = 0; i < each * toppings; i++) {
    let best = { x: 0, y: 0 };
    let bestGap = -1;
    for (let k = 0; k < 40; k++) {
      const angle = random() * Math.PI * 2;
      const distance = SPREAD * Math.sqrt(random());
      const p = { x: Math.cos(angle) * distance, y: Math.sin(angle) * distance };
      const gap = Math.min(9, ...pieces.map((q) => Math.hypot(q.x - p.x, q.y - p.y)));
      if (gap > bestGap) [best, bestGap] = [p, gap];
    }
    pieces.push({ ...best, topping: i % toppings, variant: Math.floor(random() * variants) });
  }
  return pieces;
}
