import { cardOf, customerOf, type GameEvent, type GameView, type PlayerId } from '@dough/game-engine';
import type { IngredientId } from '@dough/game-config';
import { showTime, type GameUpdate } from '@dough/shared';
import { words } from '../i18n/index.ts';
import { art } from '../lib/art.ts';
import { play, type Sound } from '../lib/audio.ts';
import { reducedMotion } from '../lib/prefs.ts';
import { toast } from '../lib/toast.ts';
import { burst, clearFx, fly, make, place, wait } from './fx.ts';
import { emptyTable, staysOpen, useTable, who, type Panel } from './store.ts';

/**
 * Turns what the server says has happened into what the player sees. Updates wait in a queue; each one is played event by
 * event, and at the right moment of the animation the screen takes over the server's view. Nothing here decides
 * anything about the game.
 */

const queue: GameUpdate[] = [];
let running = false;
/** Goes up when the table is replaced, so that animations of the old one no longer touch it. */
let scene = 0;
/** Waiting for the table to show this state of the game. */
let expected = 0;

/** More than this waiting in the queue, and the player gets the result at once instead of a film about the past. */
const TOO_LATE = 9000;
const HURRY = 3200;

const get = useTable.getState;
const set = useTable.setState;
const css = getComputedStyle(document.documentElement);
/** The size of one unit on the table, for things that fly. */
const unit = () => Number.parseFloat(css.getPropertyValue('--u')) || 1;

export function receive(update: GameUpdate): void {
  const { clock } = update;
  set({ skew: clock.now - Date.now(), turnEndsAt: clock.turnEndsAt, tradeEndsAt: clock.tradeEndsAt });
  if (update.sync || get().gameId !== update.gameId) return begin(update);
  queue.push(update);
  if (!running) void run();
}

/** The window that is still of use when the table jumps to this state. */
function windowIn(view: GameView): Panel | null {
  const { panel, view: before } = get();
  return before?.turn.number === view.turn.number ? panel : staysOpen(panel, view.turn.player === view.you);
}

/** Shows a state without a story: after opening the page, after a lost connection and at the start of a game. */
function begin(update: GameUpdate): void {
  scene++;
  queue.length = 0;
  clearFx();
  const same = get().gameId === update.gameId;
  const fresh = update.events.some((e) => e.type === 'game-started');
  const { view } = update;
  set({
    ...emptyTable,
    gameId: update.gameId,
    rules: update.rules ?? (same ? get().rules : null),
    view,
    skew: get().skew,
    turnEndsAt: update.clock.turnEndsAt,
    tradeEndsAt: update.clock.tradeEndsAt,
    dice: { values: view.turn.dice, rolling: false, roll: 0 },
    panel: same ? windowIn(view) : null,
    intro: fresh,
  });
  expected = 0;
  if (fresh) void opening(scene, view);
  else sayWhoseTurn();
}

/** Takes over an update that nobody was there to watch, or that has been waiting for too long. */
function skip({ view, events }: GameUpdate): void {
  const rolled = events.findLast((e) => e.type === 'dice-rolled');
  set((s) => ({ dice: { ...s.dice, values: rolled?.dice ?? s.dice.values, rolling: false }, lit: null, spot: null, panel: windowIn(view) }));
  apply(view);
  sayWhoseTurn();
}

async function opening(mine: number, view: GameView): Promise<void> {
  const t = words();
  set({ spot: { kind: 'banner', text: t.said.began, tone: 'start' }, caption: t.said.began });
  play('bell');
  for (let i = 0; i < 6; i++) {
    await wait(reducedMotion() ? 60 : 260);
    if (scene !== mine) return;
    play('card');
  }
  set({ intro: false, spot: null });
  if (view.turn.player === view.you && !view.setup) announceTurn();
}

export function reset(): void {
  scene++;
  queue.length = 0;
  clearFx();
  set({ ...emptyTable }, true);
}

async function run(): Promise<void> {
  running = true;
  try {
    while (queue.length) {
      const behind = queue.reduce((sum, u) => sum + u.events.reduce((s, e) => s + showTime(e), 0), 0);
      const update = queue.shift()!;
      if (document.hidden || behind > TOO_LATE) skip(update);
      else await present(update, behind > HURRY ? 2 : 1);
    }
  } finally {
    running = false;
  }
}

interface Stage {
  before: GameView;
  after: GameView;
  /** Takes over the new view. `air` holds what is still flying and must not be counted yet. */
  commit(air?: Record<string, number>): void;
  /** Counts something that has just landed. */
  land(key: string, amount: number, sound?: Sound): void;
  /** Milliseconds, shorter while the table has to catch up. */
  pause(ms: number): Promise<void>;
  /** True while this is still the table on the screen. */
  alive(): boolean;
  fast: number;
}

function apply(view: GameView, air: Record<string, number> = {}): void {
  set({ view, air, serving: null, happy: null, ...(view.seq >= expected && { waiting: false }) });
}

async function present(update: GameUpdate, fast: number): Promise<void> {
  const mine = scene;
  const before = get().view!;
  let committed = false;
  const stage: Omit<Stage, 'land'> = {
    before,
    after: update.view,
    fast,
    alive: () => scene === mine,
    commit(air = {}) {
      if (committed || scene !== mine) return;
      committed = true;
      apply(update.view, air);
    },
    pause: (ms) => wait(ms / fast),
  };
  for (const event of update.events) {
    if (scene !== mine) return;
    let over = false;
    const land: Stage['land'] = (key, amount, sound) => {
      if (over || scene !== mine) return;
      set((s) => ({ air: { ...s.air, [key]: (s.air[key] ?? 0) + amount }, flash: { ...s.flash, [key]: Date.now() } }));
      if (sound) play(sound);
    };
    // The server waits for showTime before a computer player moves again, so no scene may take longer.
    await Promise.race([(show[event.type] as (e: GameEvent, s: Stage) => Promise<void> | void)(event, { ...stage, land }), wait((showTime(event) + 60) / fast)]);
    // On a slow device something may still be in the air. From here on it counts as landed, and not once more when it does.
    over = true;
    if (committed && scene === mine) set({ air: {} });
  }
  stage.commit();
}

const say = (caption: string): void => set({ caption });
const itemsOf = (stock: Partial<Record<IngredientId, number>>) => (Object.entries(stock) as [IngredientId, number][]).filter(([, n]) => n > 0);
const nameOfIngredient = (id: IngredientId) => words().ingredients[id];
const isMe = (id: PlayerId) => get().view?.you === id;
const turnOf = (id: PlayerId) => (isMe(id) ? words().game.yourTurn : words().game.turnOf(who(id)));
const sayWhoseTurn = (): void => {
  const { status, turn } = get().view!;
  say(status === 'playing' ? turnOf(turn.player) : '');
};
/** Something the player must not miss. A window would hide it, so then it is said above the window as well. */
const tell = (text: string): void => {
  say(text);
  if (get().panel) toast(text);
};
/** The table is needed now, by these players at least. Everybody else may go on looking at what they have open. */
const clearFor = (...players: PlayerId[]): void => {
  if (players.some(isMe)) set((s) => ({ panel: staysOpen(s.panel, true) }));
};
const cell = (player: PlayerId, ingredient: IngredientId) => `${player}/stock/${ingredient}`;

const ingredientCard = (id: IngredientId) => make.ingredient(art.ingredient(id), nameOfIngredient(id));
const flyIngredient = (id: IngredientId, from: string, to: string, options: { delay?: number; ms?: number; hold?: number } = {}) =>
  fly({ from, to, node: ingredientCard(id), size: 54 * unit(), ratio: 1.22, shrink: 0.45, grow: 1.12, ...options });
const flyCoins = (n: number, from: string, to: string, landed?: (value: number) => void, delay = 0) => {
  const count = Math.min(6, n);
  return Promise.all(
    Array.from({ length: count }, async (_, i) => {
      await fly({ from, to, node: make.picture(art.prop('coin')), size: 34 * unit(), shrink: 0.6, spin: 260, ms: 430, delay: delay + i * 55, arc: 0.3 });
      landed?.(Math.floor(n / count) + (i < n % count ? 1 : 0));
    }),
  );
};
const flyTruck = (id: IngredientId, from: string, to: string, ms = 760) => {
  const [a, b] = [place(from), place(to)];
  // The truck always drives forwards.
  const mirrored = Boolean(a && b && b.left < a.left);
  return fly({ from: a, to: b, node: make.truck(art.prop('truck'), art.prop('truck-front'), art.ingredient(id), mirrored), size: 118 * unit(), shrink: 0.5, ms, arc: 0.06, hold: 120 });
};

/** What the player has carried to the board by hand does not fly there once more. */
let carried: IngredientId | null = null;
export const carry = (id: IngredientId | null): void => void (carried = id);

let bannerTimer: ReturnType<typeof setTimeout>;
/** A few large words in the middle of the table, about the turn of this player. */
function banner(text: string, tone: 'mine' | 'other', ms: number): void {
  set({ caption: text, spot: { kind: 'banner', text, tone } });
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => set((s) => (s.spot?.kind === 'banner' ? { spot: null } : {})), ms);
}
function announceTurn(): void {
  play('turn');
  banner(words().game.yourTurn, 'mine', reducedMotion() ? 700 : 1100);
}

let rolledAt = 0;
/** The dice start to roll with the tap. Their numbers come from the server. */
export function startRolling(): void {
  rolledAt = Date.now();
  set((s) => ({ dice: { ...s.dice, rolling: true, roll: s.dice.roll + 1 }, lit: null, spot: null }));
  play('dice');
}
export const stopRolling = (): void => set((s) => ({ dice: { ...s.dice, rolling: false } }));

let litTimer: ReturnType<typeof setTimeout>;
function light(total: number): void {
  clearTimeout(litTimer);
  set({ lit: total });
}
const dim = (ms: number): void => void (litTimer = setTimeout(() => set({ lit: null }), ms));

const show: { [T in GameEvent['type']]: (e: Extract<GameEvent, { type: T }>, s: Stage) => Promise<void> | void } = {
  'game-started': () => {},
  'setup-turn': async (e, s) => {
    set((t) => ({ panel: staysOpen(t.panel, isMe(e.player)) }));
    s.commit();
    say(turnOf(e.player));
    if (isMe(e.player)) play('turn');
    await s.pause(240);
  },
  'number-taken': async (e, s) => {
    s.commit();
    say(words().said.numberTaken(who(e.player), e.number));
    play('card');
    await s.pause(360);
  },
  'number-placed': async (e, s) => {
    say(words().said.number(who(e.player), nameOfIngredient(e.ingredient), e.number));
    await fly({ from: 'setup/hand', to: `setup/${e.ingredient}`, node: make.number(e.number), size: 46 * unit(), shrink: 0.8, ms: 340 / s.fast });
    s.commit();
    play('pop');
  },
  'gift-taken': async (e, s) => {
    say(words().said.took(who(e.player), nameOfIngredient(e.ingredient)));
    await flyIngredient(e.ingredient, `setup/${e.ingredient}`, `${e.player}/seat`, { ms: 520 / s.fast });
    s.commit();
    play('good');
  },
  'turn-started': async (e, s) => {
    set((t) => ({ panel: staysOpen(t.panel, isMe(e.player)) }));
    s.commit();
    if (isMe(e.player)) announceTurn();
    else say(turnOf(e.player));
    await s.pause(340);
  },
  'turn-skipped': async (e, s) => {
    // Whoever has been waiting for this turn has to understand why it does not come.
    if (isMe(e.player)) banner(words().game.skipped, 'other', 1800);
    else say(words().said.skipped(who(e.player)));
    play('close');
    await s.pause(800);
  },
  'dice-rolled': async (e, s) => {
    if (!get().dice.rolling) startRolling();
    await s.pause(Math.max(120, (reducedMotion() ? 200 : 760) - (Date.now() - rolledAt)));
    if (!s.alive()) return;
    set((t) => ({ dice: { ...t.dice, values: e.dice, rolling: false } }));
    light(e.total);
    play('land');
    say(words().said.rolled(who(e.player), e.total));
    await s.pause(340);
  },
  'suppliers-paid': async (e, s) => {
    const air: Record<string, number> = {};
    for (const g of e.grants) air[cell(g.player, g.ingredient)] = -g.amount;
    s.commit(air);
    dim(e.grants.length ? 1500 : 700);
    if (!e.grants.length) {
      if (e.total !== 7) say(words().said.nobody);
      return s.pause(300);
    }
    const flights = e.grants.map(async (g, i) => {
      await flyIngredient(g.ingredient, 'centre', cell(g.player, g.ingredient), { delay: (i * 60) / s.fast, ms: 580 / s.fast });
      s.land(cell(g.player, g.ingredient), g.amount, i < 5 || isMe(g.player) ? 'pop' : undefined);
    });
    await Promise.all(flights);
  },
  'seven-taken': async (e, s) => {
    const key = e.take === 'coins' ? `${e.player}/coins` : cell(e.player, e.take);
    s.commit({ [key]: -e.amount });
    say(words().said.took(who(e.player), e.take === 'coins' ? words().common.coinsCount(e.amount) : nameOfIngredient(e.take)));
    if (e.take === 'coins') await flyCoins(e.amount, 'centre', key, (n) => s.land(key, n, 'coin'));
    else {
      await flyIngredient(e.take, 'centre', key);
      s.land(key, e.amount, 'pop');
    }
  },
  'supplier-bought': async (e, s) => {
    say(words().said.bought(who(e.player), nameOfIngredient(e.ingredient)));
    s.land(`${e.player}/coins`, -e.price);
    void flyCoins(Math.min(3, e.price), `${e.player}/coins`, 'centre');
    play('whoosh');
    await flyTruck(e.ingredient, 'centre', cell(e.player, e.ingredient), 720 / s.fast);
    s.commit();
    s.land(cell(e.player, e.ingredient), 0, 'good');
  },
  'number-bought': async (e, s) => {
    say(words().said.number(who(e.player), nameOfIngredient(e.ingredient), e.number));
    s.land(`${e.player}/coins`, -e.price);
    void flyCoins(Math.min(3, e.price), `${e.player}/coins`, 'centre');
    await fly({ from: 'centre', to: cell(e.player, e.ingredient), node: make.number(e.number), size: 56 * unit(), shrink: 0.4, grow: 1.2, ms: 620 / s.fast, hold: 100 });
    s.commit();
    s.land(cell(e.player, e.ingredient), 0, 'good');
  },
  'card-bought': async (e, s) => {
    say(words().said.card(who(e.player)));
    s.land(`${e.player}/coins`, -e.price);
    void flyCoins(Math.min(3, e.price), `${e.player}/coins`, 'centre');
    play('card');
    if (e.card) return reveal(e.card, e.player, s);
    const key = `${e.player}/cards`;
    s.commit({ [key]: -1 });
    await fly({ from: 'centre', to: key, node: make.picture(art.back, 'fx-back'), size: 52 * unit(), ratio: 1.4, shrink: 0.4, ms: 640 / s.fast });
    s.land(key, 1);
  },
  exchanged: async (e, s) => {
    const [from, to] = [cell(e.player, e.give), cell(e.player, e.get)];
    say(words().said.exchanged(who(e.player), e.amount, nameOfIngredient(e.give), nameOfIngredient(e.get)));
    s.commit({ [to]: -1 });
    play('card');
    void Promise.all(Array.from({ length: e.amount }, (_, i) => flyIngredient(e.give, from, 'centre', { delay: i * 60, ms: 340 / s.fast })));
    await flyIngredient(e.get, 'centre', to, { delay: 330 / s.fast, ms: 420 / s.fast });
    s.land(to, 1, 'pop');
  },
  'trade-offered': async (e, s) => {
    s.commit();
    say(words().said.offered(who(e.from), who(e.to)));
    play('offer');
    await s.pause(380);
  },
  'trade-countered': async (e, s) => {
    s.commit();
    say(words().said.countered(who(e.by)));
    play('offer');
    await s.pause(380);
  },
  'trade-accepted': async (e, s) => {
    clearFor(e.from, e.to);
    say(words().said.agreed(who(e.from), who(e.to)));
    const goods = [...itemsOf(e.give).map(([id, n]) => [e.from, e.to, id, n] as const), ...itemsOf(e.get).map(([id, n]) => [e.to, e.from, id, n] as const)];
    const air: Record<string, number> = {};
    for (const [, to, id, n] of goods) air[cell(to, id)] = -n;
    s.commit(air);
    play('good');
    await Promise.all(
      goods.map(async ([from, to, id, n], i) => {
        await flyIngredient(id, cell(from, id), cell(to, id), { delay: i * 70, ms: 700 / s.fast });
        s.land(cell(to, id), n, 'pop');
      }),
    );
  },
  'trade-rejected': async (e, s) => {
    s.commit();
    (isMe(e.from) && !isMe(e.by) ? tell : say)(words().said.refused(who(e.by)));
    play('bad');
    await s.pause(380);
  },
  'trade-cancelled': (e, s) => {
    s.commit();
    if (e.reason !== 'turn-ended') say(words().said.cancelled);
  },
  'pizza-started': async (e, s) => {
    s.commit();
    say(words().said.baking(who(e.player)));
    play('card');
    if (!isMe(e.player)) await s.pause(420);
  },
  'ingredient-added': async (e, s) => {
    const mine = isMe(e.player);
    if (mine && carried === e.ingredient) carry(null);
    else {
      play('whoosh');
      await flyIngredient(e.ingredient, cell(e.player, e.ingredient), mine ? 'board' : 'stage', { ms: (mine ? 250 : 330) / s.fast });
    }
    s.commit();
    play('pop');
  },
  'ingredients-removed': (_e, s) => s.commit(),
  'pizza-cleared': (_e, s) => s.commit(),
  'pizza-served': async (e, s) => {
    const mine = isMe(e.player);
    const customer = e.target === 'central' ? 'central' : `${e.player}/order`;
    clearFor(e.player);
    set({ serving: { player: e.player, target: e.target } });
    say(words().said.served(who(e.player), e.paid));
    play('sizzle');
    await s.pause(reducedMotion() ? 250 : 620);
    const board = document.querySelector<HTMLCanvasElement>(`[data-at="${mine ? 'board' : 'stage'}"] canvas`);
    if (board && s.alive()) {
      const copy = document.createElement('canvas');
      copy.width = board.width;
      copy.height = board.height;
      if (board.width) copy.getContext('2d')?.drawImage(board, 0, 0);
      const rect = board.getBoundingClientRect();
      board.style.visibility = 'hidden';
      play('serve');
      await fly({ from: rect, to: customer, node: copy, size: rect.width, ratio: rect.height / rect.width, shrink: 0.35, ms: 440 / s.fast, arc: 0.18 });
      // The empty board stays until the next customer comes; then this canvas is gone anyway.
      if (!s.alive()) board.style.visibility = '';
    }
    if (!s.alive()) return;
    set((t) => ({ happy: e.customer, serving: t.serving }));
    burst(customer, 'fx-spark', 12, 80 * unit());
    const coins = `${e.player}/coins`;
    const score = `${e.player}/score`;
    // Both have to land before the next customer comes: the numbers of the server that arrive then include them already.
    await Promise.all([
      fly({ from: customer, to: score, node: make.picture(art.prop('star')), size: 46 * unit(), shrink: 0.5, spin: 360, ms: 620, delay: 160 }).then(() => s.land(score, 1)),
      flyCoins(e.paid, customer, coins, (n) => s.land(coins, n, 'coin')),
    ]);
  },
  'customer-arrived': async (_e, s) => {
    s.commit();
    play('bell');
    await s.pause(420);
  },
  'card-played': async (e, s) => {
    const rules = get().rules!;
    clearFor(e.player);
    set({ spot: { kind: 'card', card: e.card, by: e.player, ...(e.rival && { rival: e.rival }), ...(e.ingredient && { ingredient: e.ingredient }) } });
    const { title } = words().cards[cardOf(rules, e.card).kind];
    say(words().said.played(who(e.player), title));
    play('card');
    await s.pause(1450);
    set((t) => (t.spot?.kind === 'card' ? { spot: null } : {}));
    await s.pause(120);
  },
  'ingredient-gained': async (e, s) => {
    const to = cell(e.player, e.ingredient);
    s.commit({ [to]: -e.amount });
    say(words().said.gained(who(e.player), nameOfIngredient(e.ingredient)));
    await flyTruck(e.ingredient, 'centre', to, 480 / s.fast);
    s.land(to, e.amount, 'pop');
  },
  'ingredient-stolen': async (e, s) => {
    const [from, to] = [cell(e.rival, e.ingredient), cell(e.player, e.ingredient)];
    s.commit({ [to]: -e.amount });
    say(words().said.stolen(who(e.player), nameOfIngredient(e.ingredient), who(e.rival)));
    play('sneak');
    void fly({ from, to, node: make.picture(art.prop('raccoon')), size: 64 * unit(), shrink: 0.7, ms: 700 / s.fast, arc: 0.24 });
    await flyIngredient(e.ingredient, from, to, { ms: 700 / s.fast, delay: 60 });
    s.land(to, e.amount, 'pop');
  },
  'ingredient-expired': async (e, s) => {
    const at = cell(e.rival, e.ingredient);
    say(words().said.expired(nameOfIngredient(e.ingredient), who(e.rival)));
    play('bad');
    burst(at, 'fx-puff', 9, 46 * unit());
    s.commit();
    s.land(at, 0);
    await s.pause(820);
  },
  'numbers-swapped': async (e, s) => {
    const [mine, theirs] = [cell(e.player, e.mine.ingredient), cell(e.rival, e.theirs.ingredient)];
    say(words().said.swapped(who(e.player), who(e.rival)));
    play('whoosh');
    const chip = (n: number, from: string, to: string) => fly({ from, to, node: make.number(n), size: 48 * unit(), shrink: 0.5, grow: 1.4, ms: 820 / s.fast, hold: 80 });
    await Promise.all([chip(e.mine.number, mine, theirs), chip(e.theirs.number, theirs, mine)]);
    s.commit();
    s.land(mine, 0, 'good');
    s.land(theirs, 0);
  },
  'customers-swapped': async (e, s) => {
    const rules = get().rules!;
    say(words().said.swapped(who(e.player), who(e.rival)));
    play('whoosh');
    const walk = (id: string | null, from: PlayerId, to: PlayerId) =>
      id && fly({ from: `${from}/order`, to: `${to}/order`, node: make.face(art.person(customerOf(rules, id).character)), size: 78 * unit(), shrink: 0.7, grow: 1.2, ms: 880 / s.fast });
    await Promise.all([walk(e.mine, e.player, e.rival), walk(e.theirs, e.rival, e.player)]);
    s.commit();
    play('bell');
  },
  'pizzeria-closed': async (e, s) => {
    s.commit();
    say(words().said.closed(who(e.rival)));
    play('close');
    await s.pause(850);
  },
  'happy-customer': async (e, s) => {
    const score = `${e.player}/score`;
    const rules = get().rules!;
    s.commit({ [score]: -1 });
    say(words().said.happy(who(e.player)));
    play('bell');
    void fly({ from: 'centre', to: `${e.player}/seat`, node: make.face(art.person(customerOf(rules, e.customer).character, true)), size: 84 * unit(), shrink: 0.5, ms: 900 / s.fast, hold: 160 });
    await fly({ from: 'centre', to: score, node: make.picture(art.prop('star')), size: 46 * unit(), shrink: 0.5, spin: 360, ms: 800 / s.fast, delay: 220 });
    s.land(score, 1, 'good');
  },
  'supplier-stolen': async (e, s) => {
    const [from, to] = [cell(e.rival, e.ingredient), cell(e.player, e.ingredient)];
    say(words().said.supplier(who(e.player), nameOfIngredient(e.ingredient), who(e.rival)));
    play('sneak');
    await flyTruck(e.ingredient, from, to, 1050 / s.fast);
    s.commit();
    s.land(to, 0, 'good');
  },
  'card-stolen': async (e, s) => {
    say(words().said.hidden(who(e.player), who(e.rival)));
    play('sneak');
    const key = `${e.player}/cards`;
    await fly({ from: `${e.rival}/cards`, to: key, node: make.picture(art.back, 'fx-back'), size: 56 * unit(), ratio: 1.4, shrink: 0.5, grow: 1.3, ms: 820 / s.fast });
    s.commit();
    s.land(key, 0, 'card');
    // Only the new owner learns which card it is.
    if (e.card) void reveal(e.card, e.player, s);
  },
  'choice-offered': (_e, s) => s.commit(),
  'choice-made': async (e, s) => {
    const rules = get().rules!;
    say(e.kept ? words().said.kept(who(e.player)) : words().said.declined(who(e.player)));
    if (e.kept && e.kind === 'number' && e.ingredient && typeof e.after === 'number') {
      await fly({ from: 'centre', to: cell(e.player, e.ingredient), node: make.number(e.after), size: 52 * unit(), shrink: 0.45, ms: 560 / s.fast });
    } else if (e.kept && typeof e.after === 'string') {
      await fly({ from: 'centre', to: `${e.player}/order`, node: make.face(art.person(customerOf(rules, e.after).character)), size: 80 * unit(), shrink: 0.6, ms: 560 / s.fast });
    }
    s.commit();
    play(e.kept ? 'good' : 'card');
    await s.pause(180);
  },
  'time-up': async (e, s) => {
    (isMe(e.player) ? tell : say)(words().said.timeUp(who(e.player)));
    play('bad');
    await s.pause(560);
  },
  'seat-changed': (e, s) => {
    if (e.bot) say(words().said.left(who(e.player)));
    s.commit();
  },
  'game-finished': async (e, s) => {
    s.commit();
    set({ panel: null, spot: null });
    say(isMe(e.winner) ? words().finish.won : words().finish.lost(who(e.winner)));
    play(isMe(e.winner) ? 'win' : 'lose');
    await s.pause(1500);
  },
};

let revealTimer: ReturnType<typeof setTimeout>;
/** Shows the player a card that only they may see, and puts it into their hand. */
async function reveal(card: string, player: PlayerId, s: Stage): Promise<void> {
  s.commit();
  set({ spot: { kind: 'card', card, by: player } });
  clearTimeout(revealTimer);
  revealTimer = setTimeout(() => set((t) => (t.spot?.kind === 'card' && t.spot.card === card ? { spot: null } : {})), 1500);
  await s.pause(500);
}

/** Remembers which state of the game answers the player's own action. */
export function expect(seq: number): void {
  expected = seq;
  if ((get().view?.seq ?? 0) >= seq) set({ waiting: false });
}
