// Generated artwork → registered PNG masters, WebP delivery files, React assets, and QA.
// Run with Node 24: node assets/dough-district/build.mjs [--partial]
import sharp from 'sharp';
import { readFile, writeFile, mkdir, access, copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

const root = fileURLToPath(new URL('.', import.meta.url));
const client = fileURLToPath(new URL('../../apps/client/src/assets/', import.meta.url));
const partial = process.argv.includes('--partial');
const specs = [...JSON.parse(await readFile(join(root, 'prompts.json'))), ...JSON.parse(await readFile(join(root, 'additional-prompts.json')))];
const records = [];
const missing = [];
const ingredients = { dough: 'dough', 'tomato-sauce': 'sauce', 'yellow-cheese': 'cheese', onion: 'onion', mushrooms: 'mushroom', 'black-olives': 'olive', 'feta-cheese': 'feta', 'hot-pepper': 'chili', pineapple: 'pineapple', tuna: 'tuna', artichoke: 'artichoke', 'sweet-potato': 'sweetpotato' };
const actions = { 'ingredient-gift': 'gain-ingredient', 'ingredient-theft': 'steal-ingredient', 'supplier-theft': 'steal-supplier', 'hidden-card-theft': 'steal-card', 'number-swap': 'swap-number-rival', 'customer-swap': 'swap-customer-rival', 'number-redraw': 'swap-number-bank', 'customer-redraw': 'swap-customer-bank', 'expired-ingredients': 'expired', 'temporary-pizzeria-closure': 'shutdown', 'extra-satisfied-customer': 'happy-customer' };
const toppings = Object.keys(ingredients).slice(3);
const canvas = { width: 1536, height: 1128, center: [768, 564], light: 'upper-left', projection: 'orthographic, 40-degree elevation' };
const exists = async (p) => { try { await access(p); return true; } catch { return false; } };
const empty = (w, h) => sharp({ create: { width: w, height: h, channels: 4, background: '#00000000' } });

/** Remove disconnected generation specks without altering the artwork's antialiased edge. */
async function clean(input) {
  const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const seen = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  const minimum = Math.max(16, Math.floor(w * h * 0.000025));
  for (let p = 0; p < w * h; p++) {
    if (seen[p] || data[p * 4 + 3] < 8) continue;
    let count = 1;
    queue[0] = p;
    seen[p] = 1;
    for (let at = 0; at < count; at++) {
      const q = queue[at];
      const x = q % w;
      for (const n of [x ? q - 1 : -1, x < w - 1 ? q + 1 : -1, q - w, q + w]) {
        if (n < 0 || n >= w * h || seen[n] || data[n * 4 + 3] < 8) continue;
        seen[n] = 1;
        queue[count++] = n;
      }
    }
    if (count < minimum) for (let i = 0; i < count; i++) data[queue[i] * 4 + 3] = 0;
  }
  let left = w, top = h, right = 0, bottom = 0;
  for (let p = 0; p < w * h; p++) {
    if (data[p * 4 + 3] < 8) { data[p * 4 + 3] = 0; continue; }
    if (data[p * 4 + 3] < 32) continue;
    const x = p % w, y = Math.floor(p / w);
    left = Math.min(left, x); right = Math.max(right, x);
    top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  if (left >= right || top >= bottom) throw new Error('Empty artwork');
  left = Math.max(0, left - 2); top = Math.max(0, top - 2);
  return sharp(data, { raw: info }).extract({ left, top, width: Math.min(w - left, right - left + 3), height: Math.min(h - top, bottom - top + 3) }).png().toBuffer();
}

async function fit(input, w, h, margin = 0.06) {
  const image = await sharp(input).resize(Math.round(w * (1 - margin * 2)), Math.round(h * (1 - margin * 2)), { fit: 'inside' }).png().toBuffer();
  const m = await sharp(image).metadata();
  return empty(w, h).composite([{ input: image, left: Math.round((w - m.width) / 2), top: Math.round((h - m.height) / 2) }]).png().toBuffer();
}

async function save(category, name, buffer, options = {}) {
  for (const folder of ['masters', 'webp']) await mkdir(join(root, folder, category), { recursive: true });
  const png = `masters/${category}/${name}.png`, webp = `webp/${category}/${name}.webp`;
  await writeFile(join(root, png), buffer);
  const meta = await sharp(buffer).metadata();
  const max = category === 'backgrounds' ? 1920 : category === 'pizza-layers' ? 960 : category === 'ui' ? 1024 : 512;
  await sharp(buffer).resize({ width: Math.min(max, meta.width) }).webp({ quality: 88, alphaQuality: 100, effort: 4 }).toFile(join(root, webp));
  const digest = createHash('sha256').update(buffer).digest('hex');
  records.push({ id: `${category}/${name}`, category, name, png, webp, width: meta.width, height: meta.height, alpha: category !== 'backgrounds', sha256: digest, ...options });
  return buffer;
}

async function runtime(buffer, path, width = 512) {
  await mkdir(join(client, path, '..'), { recursive: true });
  await sharp(buffer).resize({ width }).webp({ quality: 88, alphaQuality: 100, effort: 4 }).toFile(join(client, path));
}

const available = new Map();
for (const s of [{ category: 'pizza-layers', name: 'raw-dough' }, ...specs]) {
  let file = join(root, 'source', `${s.category}--${s.name}.png`);
  if (!(await exists(file)) && (s.name === 'raw-dough' || (s.category === 'ingredients' && ['dough', 'tomato-sauce', 'yellow-cheese', 'onion'].includes(s.name)))) file = join(root, 'source', `${s.name}.png`);
  if (!(await exists(file))) { missing.push(`${s.category}/${s.name}`); continue; }
  available.set(`${s.category}/${s.name}`, file);
}
if (missing.length && !partial) throw new Error(`Missing generated sources: ${missing.join(', ')}`);

const pieceBuffers = new Map();
for (const [id, file] of available) {
  const [category, name] = id.split('/');
  if (category === 'pizza-layers') continue;
  let buffer;
  if (category === 'backgrounds') buffer = await sharp(file).resize(2048, 1152, { fit: 'cover' }).png().toBuffer();
  else {
    const cleaned = await clean(file);
    let w = 1024, h = 1024;
    if (category === 'ui') {
      if (['wooden-player-panel', 'button-green', 'button-gold', 'button-red', 'active-player-border'].includes(name)) [w, h] = [1536, 512];
      if (name === 'oval-green-table') [w, h] = [1536, 864];
      if (['cream-order-card', 'action-card-frame', 'card-back'].includes(name)) [w, h] = [768, 1152];
      if (name === 'logo-emblem') [w, h] = [1536, 1024];
    }
    buffer = await fit(cleaned, w, h);
  }
  await save(category, name, buffer);
  if (category === 'ingredients') await runtime(buffer, `ingredients/${ingredients[name]}.webp`, 256);
  if (category === 'customers' || category === 'avatars') {
    // Both existing expression slots use this newly authored portrait; no fabricated expression variant.
    await runtime(buffer, `people/${name}-calm.webp`, 384);
    await copyFile(join(client, `people/${name}-calm.webp`), join(client, `people/${name}-happy.webp`));
  }
  if (category === 'actions') await runtime(buffer, `cards/${actions[name]}.webp`, 384);
  if (category === 'topping-pieces') pieceBuffers.set(name, buffer);
  if (category === 'ui') {
    await runtime(buffer, `ui/${name}.webp`, name.startsWith('button') ? 768 : 1024);
    if (name.startsWith('button')) await runtime(await clean(buffer), `ui/${name}-skin.webp`, 768);
    const aliases = { 'card-back': 'cards/back.webp', 'gold-coins': 'props/coin.webp', 'supplier-shop': 'props/stall.webp', 'wooden-player-panel': 'scenes/tray.webp', 'logo-emblem': 'logo.webp' };
    if (aliases[name]) await runtime(buffer, aliases[name], name === 'logo-emblem' ? 960 : name === 'wooden-player-panel' ? 1200 : 384);
  }
  if (category === 'backgrounds') {
    await runtime(buffer, 'scenes/street.webp', 2000);
    await sharp(buffer).resize(2000).avif({ quality: 62, effort: 5 }).toFile(join(client, 'scenes/street.avif'));
  }
}

const layers = new Map();
for (const [name, w, h, cy] of [['wooden-serving-board', 1440, 1000, 580], ['raw-dough', 1280, 852, 564], ['baked-crust', 1280, 852, 564], ['tomato-sauce', 1060, 682, 535], ['melted-cheese', 1020, 655, 535]]) {
  const file = available.get(`pizza-layers/${name}`);
  if (!file) continue;
  let prepared;
  if (name === 'melted-cheese') {
    // The approved texture fills the central disk. Clip generation bloom outside
    // that disk using an exact antialiased mask before registering its perspective.
    const meta = await sharp(file).metadata();
    const size = Math.floor(Math.min(meta.width, meta.height) * 0.86);
    const mask = Buffer.from(`<svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2 - 2}" fill="white"/></svg>`);
    prepared = await sharp(file).extract({ left: Math.floor((meta.width - size) / 2), top: Math.floor((meta.height - size) / 2), width: size, height: size }).composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer();
  } else prepared = await clean(file);
  const image = await sharp(prepared).resize(w, h, { fit: 'fill' }).png().toBuffer();
  const buffer = await empty(canvas.width, canvas.height).composite([{ input: image, left: Math.round((canvas.width - w) / 2), top: Math.round(cy - h / 2) }]).png().toBuffer();
  layers.set(name, buffer);
  await save('pizza-layers', name, buffer, { registration: canvas, zIndex: ['wooden-serving-board', 'raw-dough', 'baked-crust', 'tomato-sauce', 'melted-cheese'].indexOf(name) });
  const aliases = { 'wooden-serving-board': ['scenes/board.webp'], 'raw-dough': ['pizza/crust-raw.webp'], 'baked-crust': ['pizza/crust-baked.webp'], 'tomato-sauce': ['pizza/sauce-raw.webp', 'pizza/sauce-baked.webp'], 'melted-cheese': ['pizza/cheese-raw.webp', 'pizza/cheese-baked.webp'] };
  for (const path of aliases[name]) await runtime(buffer, path, 960);
}

for (const [index, name] of toppings.entries()) {
  if (!pieceBuffers.has(name)) continue;
  const piece = await sharp(pieceBuffers.get(name)).resize(196).png().toBuffer();
  const tiles = [];
  for (let i = 0; i < 7; i++) {
    const a = i * 2.399963 + index * 0.73;
    const r = Math.sqrt((i + 0.5) / 7);
    tiles.push({ input: piece, left: Math.round(768 + Math.cos(a) * r * 420 - 98), top: Math.round(535 + Math.sin(a) * r * 255 - 98) });
  }
  const buffer = await empty(canvas.width, canvas.height).composite(tiles).png().toBuffer();
  layers.set(name, buffer);
  await save('pizza-layers', `topping-${name}`, buffer, { registration: canvas, zIndex: 5 + index, ingredientId: ingredients[name] });
}

if (pieceBuffers.size === 9) {
  const tiles = [];
  for (const [row, name] of toppings.entries()) for (let col = 0; col < 4; col++) {
    const input = await fit(await clean(pieceBuffers.get(name)), 152, 152, 0.24 + col * 0.015);
    tiles.push({ input, left: col * 152, top: row * 152 });
  }
  await empty(608, 1368).composite(tiles).webp({ quality: 90, alphaQuality: 100 }).toFile(join(client, 'pizza/pieces.webp'));
}

// Compose environment-only backgrounds from the same reusable table and restaurant.
// No cards, labels, players, or gameplay are baked into these scenes.
const restaurant = available.get('backgrounds/italian-restaurant');
const tabletop = available.get('ui/oval-green-table');
if (restaurant && tabletop) {
  const table = await clean(tabletop);
  for (const [name, w, h] of [['table-wide', 2000, 900], ['table-standard', 1800, 1125], ['table-tall', 1600, 1280]]) {
    const tw = Math.round(Math.max(w * 1.3, h * 1.8));
    const full = await sharp(table).resize({ width: tw }).png().toBuffer();
    const meta = await sharp(full).metadata();
    const top = Math.round(h * 0.15);
    const visible = await sharp(full).extract({ left: Math.floor((tw - w) / 2), top: 0, width: w, height: Math.min(meta.height, h - top) }).png().toBuffer();
    const buffer = await sharp(restaurant).resize(w, h, { fit: 'cover' }).composite([{ input: visible, left: 0, top }]).png().toBuffer();
    await save('backgrounds', name, buffer);
    await runtime(buffer, `scenes/${name}.webp`, w);
    await sharp(buffer).avif({ quality: 62, effort: 5 }).toFile(join(client, `scenes/${name}.avif`));
  }
}

await mkdir(join(root, 'previews'), { recursive: true });
const qa = { assets: records.length, missing, transparentEdges: [], pizzaDimensions: canvas, composites: [] };
for (const record of records.filter((r) => r.alpha)) {
  const { data, info } = await sharp(join(root, record.png)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let edgeAlpha = 0;
  for (let x = 0; x < info.width; x++) edgeAlpha += data[x * 4 + 3] + data[((info.height - 1) * info.width + x) * 4 + 3];
  for (let y = 0; y < info.height; y++) edgeAlpha += data[(y * info.width) * 4 + 3] + data[(y * info.width + info.width - 1) * 4 + 3];
  if (edgeAlpha) qa.transparentEdges.push(record.id);
}
if (qa.transparentEdges.length) throw new Error(`Clipped asset edges: ${qa.transparentEdges.join(', ')}`);

const backgrounds = ['#f1e4ca', '#17432e', '#6a3920'];
for (const [i, names] of [[], ['onion'], ['mushrooms', 'black-olives', 'feta-cheese'], ['pineapple', 'tuna', 'artichoke'], ['sweet-potato', 'hot-pepper'], toppings].entries()) {
  const stack = ['wooden-serving-board', 'raw-dough', 'tomato-sauce', 'melted-cheese', ...names];
  if (stack.some((n) => !layers.has(n))) continue;
  const path = `previews/pizza-composite-${i}.png`;
  await sharp({ create: { width: canvas.width, height: canvas.height, channels: 4, background: backgrounds[i % 3] } }).composite(stack.map((n) => ({ input: layers.get(n), left: 0, top: 0 }))).png().toFile(join(root, path));
  qa.composites.push({ file: path, layers: stack });
}

const esc = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
for (const category of [...new Set(records.map((r) => r.category))]) {
  const group = records.filter((r) => r.category === category);
  const tw = 220, th = 250, columns = 4;
  const sheet = sharp({ create: { width: columns * tw, height: Math.ceil(group.length / columns) * th, channels: 4, background: '#e9ddc7' } });
  const tiles = [];
  for (const [i, r] of group.entries()) {
    const input = await sharp(join(root, r.png)).resize(200, 210, { fit: 'contain', background: '#00000000' }).png().toBuffer();
    const x = (i % columns) * tw, y = Math.floor(i / columns) * th;
    tiles.push({ input, left: x + 10, top: y + 5 });
    tiles.push({ input: Buffer.from(`<svg width="220" height="30"><text x="110" y="20" font-size="13" text-anchor="middle" fill="#193b29">${esc(r.name)}</text></svg>`), left: x, top: y + 215 });
  }
  await sheet.composite(tiles).png().toFile(join(root, `previews/${category}.png`));
}

await writeFile(join(root, 'manifest.json'), JSON.stringify({ name: 'Dough District', version: 1, generator: 'Built-in image_gen; deterministic Sharp registration and export', colorSpace: 'sRGB', alpha: 'straight/unpremultiplied', pizza: canvas, runtimeIngredientMap: ingredients, runtimeActionMap: actions, assets: records }, null, 2) + '\n');
await writeFile(join(root, 'qa-report.json'), JSON.stringify(qa, null, 2) + '\n');
await writeFile(join(root, 'previews/index.html'), `<!doctype html><meta charset="utf-8"><title>Dough District asset QA</title><style>body{margin:32px;background:#173c2b;color:#fff5de;font:16px system-ui}h1{font-size:28px}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:16px}figure{margin:0;padding:12px;background:#e9ddc7;border-radius:12px;color:#163e2a}img{width:100%;height:180px;object-fit:contain}figcaption{font-size:12px;overflow-wrap:anywhere}a{color:inherit}</style><h1>Dough District — asset QA</h1><p>${records.length} individual assets. PNG masters and WebP exports. Images contain no UI labels.</p><div class="grid">${records.map((r) => `<figure><a href="../${r.png}"><img src="../${r.webp}"></a><figcaption>${r.id}<br>${r.width} × ${r.height}</figcaption></figure>`).join('')}</div>`);
console.log(JSON.stringify({ exported: records.length, missing, alphaEdges: qa.transparentEdges, composites: qa.composites.length }));
