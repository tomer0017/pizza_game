import type { ActionKind, IngredientId } from '@dough/game-config';

const urls = import.meta.glob<string>('../assets/**/*.{webp,avif}', { eager: true, query: '?url', import: 'default' });
const find = (path: string): string => {
  const url = urls[`../assets/${path}`];
  if (!url) throw new Error(`missing picture: ${path}`);
  return url;
};

/** Every picture of the game by its meaning. */
export const art = {
  ingredient: (id: IngredientId) => find(`ingredients/${id}.webp`),
  person: (id: string, happy = false) => urls[`../assets/people/${id}-${happy ? 'happy' : 'calm'}.webp`] ?? find('people/marco-calm.webp'),
  card: (kind: ActionKind) => find(`cards/${kind}.webp`),
  prop: (name: string) => find(`props/${name}.webp`),
  file: find,
  logo: find('logo.webp'),
  board: find('scenes/board.webp'),
  dice: find('dice/dice.webp'),
  back: find('cards/back.webp'),
} as const;

/** Waiting times before a picture that did not arrive is asked for again. The last one is repeated until it is there. */
const AGAIN = [500, 1000, 2000, 4000, 8000];
const patience = (tries: number): number => AGAIN[Math.min(tries, AGAIN.length - 1)]!;

/** Safari holds on to the failed answer as long as the address stays the same, so it is taken away first. */
const askAgain = (img: HTMLImageElement, src: string) => {
  img.removeAttribute('src');
  img.src = src;
};

const loaded = new Map<string, Promise<HTMLImageElement>>();
export function loadImage(url: string): Promise<HTMLImageElement> {
  let image = loaded.get(url);
  if (!image) {
    image = new Promise((resolve) => {
      const img = new Image();
      let tries = 0;
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () => void setTimeout(askAgain, patience(tries++), img, url);
      img.src = url;
    });
    loaded.set(url, image);
  }
  return image;
}

/**
 * Browsers never ask again for a picture that did not arrive: it stays broken for as long as it is on the screen. A
 * tunnel, or a restart of the server at the wrong moment, must not leave a customer without a face. This looks for such
 * pictures instead of waiting for news of them: Firefox sends none when the picture lies on a button that is switched off.
 */
export function mendPictures(): void {
  const plans = new WeakMap<HTMLImageElement, { src: string; tries: number; at: number }>();
  setInterval(() => {
    const now = performance.now();
    for (const img of document.images) {
      const { src } = img;
      if (!src || !img.complete || img.naturalWidth) continue;
      const plan = plans.get(img);
      if (plan?.src !== src) plans.set(img, { src, tries: 1, at: now + patience(0) });
      else if (now >= plan.at) {
        plan.at = now + patience(plan.tries++);
        askAgain(img, src);
      }
    }
  }, 250);
}

/** Fetches what a game needs while the player is still choosing, so the table appears complete. */
export function preloadGame(): void {
  const wide = window.innerWidth / window.innerHeight;
  const table = wide >= 1.95 ? 'wide' : wide >= 1.5 ? 'standard' : 'tall';
  const list = [
    `scenes/table-${table}.avif`, 'scenes/board.webp', 'dice/dice.webp', 'cards/back.webp', 'props/coin.webp', 'props/star.webp', 'props/stall.webp', 'props/slice.webp',
    ...['crust-raw', 'crust-baked', 'sauce-raw', 'sauce-baked', 'cheese-raw', 'cheese-baked', 'pieces'].map((n) => `pizza/${n}.webp`),
    ...Object.keys(urls).filter((u) => u.includes('/ingredients/')).map((u) => u.replace('../assets/', '')),
  ];
  for (const path of list) void loadImage(find(path));
}
