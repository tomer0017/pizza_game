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

const loaded = new Map<string, Promise<HTMLImageElement>>();
export function loadImage(url: string): Promise<HTMLImageElement> {
  let image = loaded.get(url);
  if (!image) {
    image = new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () => {
        loaded.delete(url);
        reject(new Error(`could not load ${url}`));
      };
      img.src = url;
    });
    loaded.set(url, image);
  }
  return image;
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
  for (const path of list) void loadImage(find(path)).catch(() => {});
}
