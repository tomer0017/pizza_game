// Turns the renders in assets/blender/out into the small files the game loads. Run with: npm run assets
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = fileURLToPath(new URL('..', import.meta.url));
const from = (...p) => join(root, 'assets/blender/out', ...p);
const to = (...p) => join(root, 'apps/client/src/assets', ...p);
const open = (...p) => join(root, 'apps/client/public', ...p);

const TOPPINGS = ['onion', 'mushroom', 'olive', 'feta', 'chili', 'pineapple', 'tuna', 'artichoke', 'sweetpotato'];
const VARIANTS = 4;

/** Renders have neutral grey shadows. On wood, felt and paper a soft brown one looks right. */
async function warmShadows(input, { strength = 0.55, tint = [58, 30, 12] } = {}) {
  const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 4) {
    // Only a shadow is both black and transparent; the object itself is opaque.
    if (data[i + 3] < 250 && Math.max(data[i], data[i + 1], data[i + 2]) < 40) {
      data[i] = tint[0];
      data[i + 1] = tint[1];
      data[i + 2] = tint[2];
      data[i + 3] = Math.round(data[i + 3] * strength);
    }
  }
  return sharp(data, { raw: info });
}

/** Lets a shadow fade out before the edge of the picture, so no straight border shows. */
async function fadeEdges(image, width = 0.08) {
  const { data, info } = await image.raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const m = Math.round(Math.min(w, h) * width);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const edge = Math.min(x, y, w - 1 - x, h - 1 - y);
      const i = (y * w + x) * 4 + 3;
      if (edge < m && data[i] < 200) data[i] = Math.round(data[i] * (edge / m));
    }
  return sharp(data, { raw: info });
}

const webp = (image, file, quality = 88) => image.webp({ quality, alphaQuality: 92, effort: 6, smartSubsample: true }).toFile(file);
const jobs = [];
const job = (work) => jobs.push(work);

await rm(to(), { recursive: true, force: true });
for (const folder of ['ingredients', 'pizza', 'people', 'cards', 'props', 'dice', 'scenes']) await mkdir(to(folder), { recursive: true });
await mkdir(open(), { recursive: true });

for (const f of (await readdir(from('ingredients'))).filter((n) => n.endsWith('.png'))) job(() => webp(sharp(from('ingredients', f)).resize(208), to('ingredients', f.replace('png', 'webp'))));
for (const f of ['crust-raw', 'crust-baked', 'sauce-raw', 'sauce-baked', 'cheese-raw', 'cheese-baked']) {
  job(async () => webp((await warmShadows(from('pizza', `${f}.png`), { strength: 0.7 })).resize(960), to('pizza', `${f}.webp`), 86));
}

const PIECE = 152;
job(async () => {
  const tiles = await Promise.all(
    TOPPINGS.flatMap((t, row) =>
      Array.from({ length: VARIANTS }, async (_, col) => ({
        input: await (await warmShadows(from('pizza/pieces', `${t}-${col}.png`))).resize(PIECE, PIECE).png().toBuffer(),
        left: col * PIECE,
        top: row * PIECE,
      })),
    ),
  );
  await webp(sharp({ create: { width: PIECE * VARIANTS, height: PIECE * TOPPINGS.length, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(tiles), to('pizza', 'pieces.webp'), 88);
});

for (const f of (await readdir(from('people'))).filter((n) => n.endsWith('.png'))) job(() => webp(sharp(from('people', f)).resize(300), to('people', f.replace('png', 'webp')), 84));
for (const f of (await readdir(from('cards'))).filter((n) => n.endsWith('.png'))) job(() => webp(sharp(from('cards', f)).resize(f === 'back.png' ? 280 : 340), to('cards', f.replace('png', 'webp')), 86));

const SIZES = { coin: 144, star: 144, slice: 200, stall: 260, truck: 340, 'truck-front': 340, trophy: 520, raccoon: 260, cloth: 420 };
const GROUNDED = new Set(['oil', 'basil', 'tomatoes', 'flour', 'parmesan', 'bag', 'stall']);
for (const f of (await readdir(from('props'))).filter((n) => n.endsWith('.png'))) {
  const name = f.slice(0, -4);
  job(async () => {
    const image = GROUNDED.has(name) ? await fadeEdges(await warmShadows(from('props', f), { strength: 0.75 }), 0.12) : sharp(from('props', f));
    await webp(image.resize(SIZES[name] ?? 380), to('props', `${name}.webp`), 86);
  });
}

const DIE = 168;
job(async () => {
  const names = [...[1, 2, 3, 4, 5, 6].map((n) => `a${n}`), ...[1, 2, 3, 4, 5, 6].map((n) => `b${n}`), ...Array.from({ length: 12 }, (_, i) => `roll${String(i).padStart(2, '0')}`)];
  const tiles = await Promise.all(
    names.map(async (n, i) => ({
      input: await (n.startsWith('roll') ? sharp(from('dice', `${n}.png`)) : await fadeEdges(await warmShadows(from('dice', `${n}.png`), { strength: 0.9, tint: [8, 24, 14] }), 0.1)).resize(DIE, DIE).png().toBuffer(),
      left: (i % 6) * DIE,
      top: Math.floor(i / 6) * DIE,
    })),
  );
  await webp(sharp({ create: { width: DIE * 6, height: DIE * 4, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(tiles), to('dice', 'dice.webp'), 88);
});

for (const [name, width] of [['table-wide', 2000], ['table-standard', 1800], ['table-tall', 1600], ['street', 2000]]) {
  job(() => sharp(from('scenes', `${name}.png`)).flatten().resize(width).avif({ quality: 56, effort: 6 }).toFile(to('scenes', `${name}.avif`)));
  job(() => webp(sharp(from('scenes', `${name}.png`)).flatten().resize(width), to('scenes', `${name}.webp`), 76));
}
job(async () => webp((await fadeEdges(await warmShadows(from('scenes', 'board.png'), { strength: 0.8, tint: [20, 14, 6] }), 0.03)).resize(1000), to('scenes', 'board.webp'), 84));
// Straight from above and cut to its edge: the client stretches the middle of this picture (see .tray in the styles).
job(() => webp(sharp(from('ui', 'tray.png')).trim().resize(1200), to('scenes', 'tray.webp'), 82));
job(() => webp(sharp(from('logo', 'logo.png')).trim().resize(840), to('logo.webp'), 90));

// What the operating system shows. These need fixed names.
job(() => sharp(from('logo', 'icon.png')).resize(192).png({ compressionLevel: 9, palette: true, quality: 92 }).toFile(open('icon-192.png')));
job(() => sharp(from('logo', 'icon.png')).resize(512).png({ compressionLevel: 9, palette: true, quality: 92 }).toFile(open('icon-512.png')));
job(() => sharp(from('logo', 'icon-maskable.png')).flatten({ background: '#1f6a41' }).resize(512).png({ compressionLevel: 9, palette: true, quality: 92 }).toFile(open('icon-maskable.png')));
job(() => sharp(from('logo', 'icon-maskable.png')).flatten({ background: '#1f6a41' }).resize(180).png({ compressionLevel: 9 }).toFile(open('apple-touch-icon.png')));
job(() => sharp(from('logo', 'icon.png')).resize(48).png({ compressionLevel: 9 }).toFile(open('favicon.png')));
job(async () => {
  const logo = await sharp(from('logo', 'logo.png')).trim().resize(660).toBuffer();
  const { height } = await sharp(logo).metadata();
  await sharp(from('scenes', 'street.png')).flatten().resize(1200, 630).composite([{ input: logo, left: 270, top: Math.round((560 - height) / 2) }]).jpeg({ quality: 82, mozjpeg: true }).toFile(open('share.jpg'));
});

let next = 0;
await Promise.all(Array.from({ length: 6 }, async () => { while (next < jobs.length) await jobs[next++](); }));
await writeFile(to('atlas.ts'), `// Written by assets/build.mjs.\nexport const PIECES = { size: ${PIECE}, variants: ${VARIANTS}, rows: ${JSON.stringify(TOPPINGS)} } as const;\nexport const DICE = { size: ${DIE}, columns: 6 } as const;\n`);
console.log(`${jobs.length} files written`);
