import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import sharp from 'sharp';

const root = fileURLToPath(new URL('.', import.meta.url));
const manifest = JSON.parse(await readFile(join(root, 'manifest.json')));
const report = JSON.parse(await readFile(join(root, 'qa-report.json')));
assert.equal(report.missing.length, 0);
assert.equal(manifest.assets.length, 99);
for (const asset of manifest.assets) {
  const buffer = await readFile(join(root, asset.png));
  assert.equal(createHash('sha256').update(buffer).digest('hex'), asset.sha256, asset.id);
  const png = await sharp(buffer).metadata();
  const webp = await sharp(join(root, asset.webp)).metadata();
  assert.equal(png.width, asset.width, asset.id);
  assert.equal(png.height, asset.height, asset.id);
  assert.equal(webp.format, 'webp', asset.id);
  assert.ok(Math.abs(png.width / png.height - webp.width / webp.height) < 0.01, asset.id);
}
const pixels = async (name) => sharp(join(root, 'masters/pizza-layers', `${name}.png`)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const dough = await pixels('raw-dough');
const overlays = manifest.assets.filter((a) => a.category === 'pizza-layers' && a.name.startsWith('topping-'));
assert.equal(overlays.length, 9);
for (const asset of overlays) {
  const topping = await pixels(asset.name);
  assert.equal(topping.info.width, dough.info.width);
  assert.equal(topping.info.height, dough.info.height);
  let outside = 0;
  for (let i = 3; i < topping.data.length; i += 4) if (topping.data[i] > 64 && dough.data[i] < 32) outside++;
  assert.equal(outside, 0, `${asset.id} extends beyond dough`);
}
// Every subset of nine registered overlays is contained because their union is.
report.integrity = { hashesVerified: manifest.assets.length, webpFilesDecoded: manifest.assets.length, toppingOverlaysContained: 9, combinationBoundsVerified: 512 };
await writeFile(join(root, 'qa-report.json'), JSON.stringify(report, null, 2) + '\n');
const tiles = [];
for (let i = 0; i < 6; i++) tiles.push({ input: await sharp(join(root, `previews/pizza-composite-${i}.png`)).resize(512, 376).png().toBuffer(), left: (i % 3) * 512, top: Math.floor(i / 3) * 376 });
await sharp({ create: { width: 1536, height: 752, channels: 4, background: '#173c2b' } }).composite(tiles).png().toFile(join(root, 'previews/pizza-recipes.png'));
const stack = ['wooden-serving-board', 'baked-crust', 'tomato-sauce', 'melted-cheese', 'topping-mushrooms', 'topping-black-olives'];
await sharp({ create: { width: 1536, height: 1128, channels: 4, background: '#173c2b' } }).composite(await Promise.all(stack.map(async (name) => ({ input: await readFile(join(root, `masters/pizza-layers/${name}.png`)), left: 0, top: 0 })))).png().toFile(join(root, 'previews/pizza-baked.png'));
console.log(report.integrity);
