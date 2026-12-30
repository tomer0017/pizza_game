/**
 * Asks a running server for everything a player depends on: pages, files, headers, the certificate, the API, and a game
 * between two guests over WebSockets. Takes a few seconds and leaves no open room behind.
 *
 *   node infrastructure/verify.mjs https://game.example.com [version or commit]
 */
import { randomUUID } from 'node:crypto';
import tls from 'node:tls';
import { createRequire } from 'node:module';
const { io } = createRequire(new URL('../apps/client/package.json', import.meta.url))('socket.io-client');

const [address, version] = process.argv.slice(2);
if (!address) {
  console.error('usage: node infrastructure/verify.mjs <address> [version]');
  process.exit(2);
}
const site = new URL(address);
const { origin } = site;
const secure = site.protocol === 'https:';
let failed = 0;
const check = (name, ok, found = '') => {
  if (!ok) failed++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${ok || found === '' ? '' : `: ${found}`}`);
};
/** Some networks drop a new connection now and then; that says nothing about the server. */
async function get(path, options = {}) {
  for (let left = 4; ; left--) {
    try {
      return await fetch(new URL(path, origin), { redirect: 'manual', signal: AbortSignal.timeout(20_000), ...options, headers: { 'accept-encoding': 'br, gzip', ...options.headers } });
    } catch (error) {
      if (left === 0) throw error;
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}
const of = (response, name) => response.headers.get(name) ?? '';

// ------------------------------------------------------------- pages and files
const home = await get('/');
const html = await home.text();
check('the page answers', home.status === 200 && html.includes('id="root"'), home.status);
check('the page is always asked for again', of(home, 'cache-control') === 'no-cache', of(home, 'cache-control'));
const policy = of(home, 'content-security-policy');
check('content security policy, once', policy.includes("script-src 'self'") && policy.includes("frame-ancestors 'none'") && !policy.includes(', '), policy);
for (const [name, value] of [['x-content-type-options', 'nosniff'], ['referrer-policy', 'strict-origin-when-cross-origin'], ['permissions-policy', 'camera=()']]) check(name, of(home, name).startsWith(value) && !of(home, name).includes(`, ${value}`), of(home, name));
if (secure) check('strict transport security', /max-age=\d{8}/.test(of(home, 'strict-transport-security')), of(home, 'strict-transport-security'));
check('the server does not say what it is made of', !of(home, 'x-powered-by'));

const script = /src="(\/assets\/[^"]+\.js)"/.exec(html)?.[1];
const style = /href="(\/assets\/[^"]+\.css)"/.exec(html)?.[1];
for (const [name, path, type] of [['script', script, 'text/javascript'], ['styles', style, 'text/css']]) {
  const file = await get(path);
  await file.arrayBuffer();
  check(`${name}: type, compression, caching`, file.status === 200 && of(file, 'content-type').startsWith(type) && /br|gzip/.test(of(file, 'content-encoding')) && /immutable/.test(of(file, 'cache-control')), [...file.headers].join(' '));
}
const worker = await get('/sw.js');
check('the service worker is always asked for again', worker.status === 200 && of(worker, 'cache-control') === 'no-cache' && of(worker, 'content-type').startsWith('text/javascript'), of(worker, 'cache-control'));
const manifest = await get('/manifest.webmanifest');
const { icons = [] } = manifest.status === 200 ? await manifest.json() : {};
check('the manifest and its icons', icons.length > 0 && (await Promise.all(icons.map((i) => get(i.src)))).every((r) => r.status === 200 && of(r, 'content-type').startsWith('image/')));
const invitation = await get('/join/123456');
const picture = /property="og:image" content="([^"]+)"/.exec(await invitation.text())?.[1] ?? '';
check('an invitation link opens the page', invitation.status === 200);
check('an invitation link has a picture for messengers', picture.startsWith(`${origin}/`) && of(await get(picture), 'content-type') === 'image/jpeg', picture);
check('a missing file is missing', (await get('/assets/gone.js')).status === 404);
check('no hidden files', (await Promise.all(['/.env', '/release.env', '/server.mjs', '/assets/../../release.env', '/%2e%2e/release.env'].map(async (p) => { const r = await get(p); return r.status === 404 || !/APP_VERSION|DATABASE/.test(await r.text()); }))).every(Boolean));

// ------------------------------------------------------------- the API
const health = await (await get('/api/health')).json();
check(`it is version ${version ?? health.version}`, health.status === 'ok' && (!version || health.version.includes(version)), health.version);
check('it has its database', (await get('/api/ready')).status === 200);
const nobody = await get('/api/me');
check('whoever is new is nobody yet', nobody.status === 200 && (await nobody.json()).user === null && of(nobody, 'cache-control') === 'no-store');
const post = (path, body, headers = {}) => get(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', origin, ...headers } });
check('requests from other sites are refused', (await post('/api/guest', { name: 'x', avatar: 'marco', locale: 'he' }, { origin: 'https://evil.example' })).status === 403);
check('friends are private', (await get('/api/friends')).status === 401);

// ------------------------------------------------------------- two guests and a game
class Guest {
  room = null;
  view = null;
  heard = new Set();
  static async enter(name) {
    const guest = new Guest();
    const answer = await post('/api/guest', { name, avatar: 'marco', locale: 'he' });
    const [cookie] = answer.headers.getSetCookie();
    guest.cookie = cookie?.split(';')[0];
    guest.flags = cookie ?? '';
    guest.id = (await answer.json()).user.id;
    return guest;
  }
  async connect(headers = {}) {
    this.socket = io(origin, { path: '/socket', transports: ['websocket'], forceNew: true, reconnection: false, timeout: 15_000, extraHeaders: { cookie: this.cookie, origin, ...headers } });
    this.socket.on('room:state', (room) => this.note(() => (this.room = room)));
    this.socket.on('game:update', (update) => this.note(() => ((this.view = update.view), (this.gameId = update.gameId))));
    await new Promise((resolve, reject) => {
      this.socket.once('connect', resolve);
      this.socket.once('connect_error', reject);
    });
  }
  note(change) {
    change();
    for (const look of [...this.heard]) look();
  }
  until(test, what) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`waited too long for ${what}`)), 15_000);
      const look = () => {
        if (!test()) return;
        clearTimeout(timer);
        this.heard.delete(look);
        resolve();
      };
      this.heard.add(look);
      look();
    });
  }
  ask = (name, body) => this.socket.timeout(15_000).emitWithAck(name, body);
  act = (action) => this.ask('game:action', { gameId: this.gameId, actionId: randomUUID(), action });
}
const guests = [];
try {
  guests.push(await Guest.enter('Check A'), await Guest.enter('Check B'));
  const [a, b] = guests;
  check('the session cookie is out of reach of scripts', /httponly/i.test(a.flags) && /samesite=lax/i.test(a.flags) && (!secure || /;\s*secure/i.test(a.flags)), a.flags.replace(/=[^;]+/, '=…'));
  const stranger = Object.assign(new Guest(), { cookie: a.cookie });
  check('sockets of other sites are refused', await stranger.connect({ origin: 'https://evil.example' }).then(() => false, () => true));
  stranger.socket.close();
  await Promise.all([a.connect(), b.connect()]);
  check('live connections open', a.socket.io.engine.transport.name === 'websocket');
  const settings = { edition: 'classic', seats: 2, trading: true, turnSeconds: 0, showScores: false, fillWithBots: false, botLevel: 'normal' };
  const made = await a.ask('room:create', { settings, leaveCurrent: false });
  check('a room opens with a code of six digits', made.ok && /^\d{6}$/.test(made.data.code), JSON.stringify(made));
  const joined = await b.ask('room:join', { code: made.data.code, leaveCurrent: false });
  check('a second player joins with the code', joined.ok, JSON.stringify(joined));
  check('the game starts', (await a.ask('room:start', {})).ok);
  await Promise.all([a.until(() => a.view, 'the table'), b.until(() => b.view, 'the table')]);
  // Everybody chooses their opening numbers and a gift. Releases before 1.1.0 begin with the first turn.
  const prepares = Boolean(a.view.setup);
  while (a.view.setup) {
    const { seq, turn, setup } = a.view;
    const now = turn.player === a.id ? a : b;
    const { suppliers } = a.view.players.find((p) => p.id === turn.player);
    const free = ['dough', 'sauce', 'cheese'].find((id) => !suppliers[id].length);
    const action = { take: { type: 'take-number', slot: 0 }, draw: { type: 'take-number', slot: null }, place: { type: 'place-number', number: setup.hand[0], ingredient: free }, gift: { type: 'take-gift', ingredient: 'dough' } }[setup.step];
    if (setup.step === 'take') action.slot = setup.open.findIndex((n) => n !== null);
    const reply = await now.act(action);
    if (!reply.ok) throw new Error(`${action.type}: ${reply.error}`);
    await Promise.all([a, b].map((p) => p.until(() => p.view.seq > seq, 'the next step of the preparation')));
  }
  if (prepares) check('both begin with three numbers and one ingredient', a.view.players.every((p) => Object.values(p.suppliers).flat().length === 3 && Object.values(p.stock).reduce((x, n) => x + n, 0) === 1));
  const first = a.view.turn.player === a.id ? a : b;
  const other = first === a ? b : a;
  check('nobody plays out of turn', !(await other.act({ type: 'roll' })).ok);
  check('the first player rolls the dice', (await first.act({ type: 'roll' })).ok);
  await Promise.all([a, b].map((p) => p.until(() => p.view.turn.dice, 'the dice')));
  check('both see the same dice', a.view.turn.dice.join() === b.view.turn.dice.join(), `${a.view.turn.dice} and ${b.view.turn.dice}`);
} catch (error) {
  check('two guests play', false, error.message);
} finally {
  for (const g of guests) {
    if (g.socket?.connected) await g.ask('room:leave', {}).catch(() => {});
    g.socket?.close();
    if (g.cookie) await post('/api/logout', {}, { cookie: g.cookie }).catch(() => {});
  }
}

// ------------------------------------------------------------- the certificate
if (secure) {
  const plain = await get(`http://${site.host}/join/123456?a=1&b=2`);
  check('http moves to https, address intact', plain.status === 301 && of(plain, 'location') === `${origin}/join/123456?a=1&b=2`, `${plain.status} ${of(plain, 'location')}`);
  const certificate = await new Promise((resolve, reject) => {
    const socket = tls.connect({ host: site.hostname, port: 443, servername: site.hostname }, () => {
      resolve({ ...socket.getPeerCertificate(), trusted: socket.authorized, protocol: socket.getProtocol() });
      socket.end();
    });
    socket.on('error', reject);
  });
  const days = Math.round((new Date(certificate.valid_to) - Date.now()) / 86_400_000);
  check(`the certificate is trusted, for ${days} more days (${certificate.protocol})`, certificate.trusted && days > 14);
}

console.log(failed ? `${failed} checks failed` : 'all checks passed');
process.exit(failed ? 1 : 0);
