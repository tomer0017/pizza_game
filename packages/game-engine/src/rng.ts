/**
 * A small seeded generator (sfc32). Its state lives inside the game state, so the same seed and the same actions
 * always give the same game. The server seeds it with cryptographic randomness and never sends it to anyone.
 */
export type RngState = [number, number, number, number];

export function seedRng(seed: string): RngState {
  // xmur3 spreads the text over the four words of the generator.
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  const word = () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  };
  const rng: RngState = [word(), word(), word(), word()];
  for (let i = 0; i < 12; i++) nextUint(rng);
  return rng;
}

export function nextUint(rng: RngState): number {
  const [a, b, c, d] = rng;
  const t = (((a + b) | 0) + d) | 0;
  rng[3] = (d + 1) | 0;
  rng[0] = b ^ (b >>> 9);
  rng[1] = (c + (c << 3)) | 0;
  rng[2] = (((c << 21) | (c >>> 11)) + t) | 0;
  return t >>> 0;
}

/** A whole number from 0 up to, but not including, `limit`, with no bias towards small numbers. */
export function randomInt(rng: RngState, limit: number): number {
  const ceiling = Math.floor(0x1_0000_0000 / limit) * limit;
  let value = nextUint(rng);
  while (value >= ceiling) value = nextUint(rng);
  return value % limit;
}

export function shuffle<T>(rng: RngState, items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(rng, i + 1);
    [items[i], items[j]] = [items[j]!, items[i]!];
  }
  return items;
}
