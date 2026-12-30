import { BASE_INGREDIENTS, waysToRoll, type BotLevel, type IngredientId, type Ruleset } from '@dough/game-config';
import { refuse, type GameAction } from './actions.ts';
import type { GameEvent } from './events.ts';
import { activePlayer, amount, customerOf } from './lookup.ts';
import { randomInt, seedRng, shuffle, type RngState } from './rng.ts';
import type { GameState, PlayerId, PlayerState, Setup, SetupStep, Stock, Suppliers } from './state.ts';
import { announce, drawCustomer, drawNumber, fillMarket, payFromBank, takeFromBank, type Table } from './table.ts';

export interface PlayerSetup {
  id: PlayerId;
  name: string;
  avatar: string;
  bot: BotLevel | null;
}

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 5;

export function createGame(rules: Ruleset, players: PlayerSetup[], seed: string): { state: GameState; events: GameEvent[] } {
  if (players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) throw new Error(`cannot start a game with ${players.length} players`);
  if (new Set(players.map((p) => p.id)).size !== players.length) throw new Error('player ids must be unique');
  const rng = seedRng(seed);
  const seats = shuffle(rng, [...players]);
  const { rolls, first } = rollForStart(rng, seats.map((p) => p.id));
  const state: GameState = {
    seq: 0,
    rng,
    status: 'playing',
    // Chance decides who sits where. Whoever rolled the highest total begins, and the others follow round the table.
    players: [...seats.slice(first), ...seats.slice(0, first)].map(seat),
    turn: { player: 0, number: 0, round: 1, phase: 'setup', dice: null, personalServed: 0, centralServed: 0, cardsPlayed: 0, offersMade: 0, cardsBought: [] },
    bank: {
      coins: rules.economy.coinValue,
      stock: Object.fromEntries(rules.ingredients.map((i) => [i.id, i.supply])) as Stock,
      suppliers: { ...rules.supplierCopies },
    },
    numbers: { deck: shuffle(rng, [...rules.numbers]), market: [], discard: [] },
    customers: { deck: shuffle(rng, rules.customers.map((c) => c.id)), discard: [], central: null },
    actions: { deck: shuffle(rng, rules.actionCards.map((c) => c.id)), discard: [] },
    setup: { open: [], hand: [], rolls },
    draft: null,
    trade: null,
    choice: null,
    winner: null,
    endReason: null,
  };
  const t: Table = { rules, state, events: [] };
  for (const player of state.players) {
    payFromBank(t, player, rules.economy.startingCoins);
    player.order = firstCustomer(t);
    for (const id of BASE_INGREDIENTS) player.suppliers[id] = [];
  }
  for (let i = 0; i < players.length + rules.turn.openNumbersExtra; i++) state.setup!.open.push(drawNumber(t)!);
  state.customers.central = drawCustomer(t);
  announce(t, { type: 'game-started', order: state.players.map((p) => p.id) });
  announce(t, { type: 'setup-turn', player: state.players[0]!.id });
  return { state, events: t.events };
}

const seat = (setup: PlayerSetup): PlayerState => ({
  ...setup,
  coins: 0,
  stock: {},
  suppliers: {},
  order: null,
  hand: [],
  served: [],
  closed: 0,
  stats: { pizzas: 0, coinsEarned: 0, ingredients: 0, trades: 0, cards: 0 },
});

/** Everybody starts with an easy customer who wants no toppings. */
function firstCustomer({ rules, state }: Table): string | null {
  const { deck } = state.customers;
  const at = deck.findLastIndex((id) => customerOf(rules, id).toppings.length === 0);
  return (at < 0 ? deck.pop() : deck.splice(at, 1)[0]) ?? null;
}

// ---------------------------------------------------------------- the numbers and the gift

/** Everybody rolls two dice. Those who share the highest total roll again, until one of them is alone at the top. */
function rollForStart(rng: RngState, ids: PlayerId[]): { rolls: Setup['rolls']; first: number } {
  const rolls: Setup['rolls'] = Object.fromEntries(ids.map((id) => [id, []]));
  let left = ids;
  while (left.length > 1) {
    const totals = left.map((id) => {
      const dice: [number, number] = [randomInt(rng, 6) + 1, randomInt(rng, 6) + 1];
      rolls[id]!.push(dice);
      return dice[0] + dice[1];
    });
    const top = Math.max(...totals);
    left = left.filter((_id, i) => totals[i] === top);
  }
  return { rolls, first: ids.indexOf(left[0]!) };
}

/** The base suppliers that still wait for their number. */
export const vacant = (suppliers: Suppliers): IngredientId[] => BASE_INGREDIENTS.filter((id) => !suppliers[id]?.length);

/** One number of choice goes to its supplier first. Then two come from the pile, and each of them finds its place. */
export function setupStep(suppliers: Suppliers, hand: number[]): SetupStep {
  const left = vacant(suppliers).length;
  if (!left) return 'gift';
  if (left === BASE_INGREDIENTS.length) return hand.length ? 'place' : 'take';
  return hand.length < left ? 'draw' : 'place';
}

type SetupAction = Extract<GameAction, { type: 'take-number' | 'place-number' | 'take-gift' }>;
export const isSetupAction = (action: GameAction): action is SetupAction => action.type === 'take-number' || action.type === 'place-number' || action.type === 'take-gift';

export function prepareTable(t: Table, me: PlayerState, action: SetupAction): void {
  const setup = t.state.setup!;
  const step = setupStep(me.suppliers, setup.hand);
  if (action.type === 'take-number') {
    if (step !== 'take' && step !== 'draw') refuse('choose-first');
    let number: number | null | undefined;
    if (action.slot === null) number = drawNumber(t);
    else {
      // Only one of the face-up numbers is for each player.
      if (step !== 'take') refuse('no-number');
      number = setup.open[action.slot];
      if (number) setup.open[action.slot] = null;
    }
    if (!number) refuse('no-number');
    setup.hand.push(number);
    return announce(t, { type: 'number-taken', player: me.id, number, slot: action.slot });
  }
  if (action.type === 'place-number') {
    if (step !== 'place') refuse('nothing-to-choose');
    if (!setup.hand.includes(action.number)) refuse('no-number');
    if (!vacant(me.suppliers).includes(action.ingredient)) refuse('supplier-full');
    place(t, me, action.number, action.ingredient);
    // The last number has only one place to go.
    const [last, ...others] = vacant(me.suppliers);
    if (last && !others.length && setup.hand.length === 1) place(t, me, setup.hand[0]!, last);
    if (setupStep(me.suppliers, setup.hand) === 'gift' && t.rules.turn.startingGift < 1) nextToPrepare(t);
    return;
  }
  if (step !== 'gift') refuse('choose-first');
  if (!(BASE_INGREDIENTS as readonly IngredientId[]).includes(action.ingredient)) refuse('unknown-ingredient');
  if (amount(t.state.bank.stock, action.ingredient) < 1) refuse('bank-empty');
  const given = takeFromBank(t, me, action.ingredient, t.rules.turn.startingGift);
  announce(t, { type: 'gift-taken', player: me.id, ingredient: action.ingredient, amount: given });
  nextToPrepare(t);
}

function place(t: Table, me: PlayerState, number: number, ingredient: IngredientId): void {
  const { hand } = t.state.setup!;
  hand.splice(hand.indexOf(number), 1);
  me.suppliers[ingredient] = [number];
  announce(t, { type: 'number-placed', player: me.id, number, ingredient });
}

function nextToPrepare(t: Table): void {
  const { state } = t;
  const { turn, numbers } = state;
  turn.player += 1;
  if (turn.player < state.players.length) return announce(t, { type: 'setup-turn', player: activePlayer(state).id });
  // The face-up numbers that nobody took go back into the pile.
  numbers.deck.push(...state.setup!.open.filter((n) => n !== null));
  numbers.deck = shuffle(state.rng, numbers.deck);
  state.setup = null;
  fillMarket(t);
  Object.assign(turn, { player: 0, number: 1, phase: 'roll' });
  announce(t, { type: 'turn-started', player: activePlayer(state).id, turn: 1, round: 1 });
}

/** A sensible next step, for computer players and for people whose time is up. */
export function suggestSetup({ open, hand }: Pick<Setup, 'open' | 'hand'>, suppliers: Suppliers, random: () => number): SetupAction {
  const ways = (n: number | null | undefined) => (n ? waysToRoll(n) : -1);
  const free = vacant(suppliers);
  switch (setupStep(suppliers, hand)) {
    case 'take':
      return { type: 'take-number', slot: open.reduce<number>((best, n, i) => (ways(n) > ways(open[best]) ? i : best), 0) };
    case 'draw':
      return { type: 'take-number', slot: null };
    case 'place':
      return { type: 'place-number', number: hand[0]!, ingredient: free[Math.floor(random() * free.length)]! };
    case 'gift':
      // What the dice will bring the least often.
      return { type: 'take-gift', ingredient: [...BASE_INGREDIENTS].sort((a, b) => ways(suppliers[a]?.[0]) - ways(suppliers[b]?.[0]))[0]! };
  }
}

/** Finishes the preparation of the player whose turn it is. */
export function prepareForThem(t: Table): void {
  const me = activePlayer(t.state);
  while (t.state.setup && activePlayer(t.state) === me) prepareTable(t, me, suggestSetup(t.state.setup, me.suppliers, () => 0));
}

/** The whole preparation at once, without asking anybody. For tests that are about the game itself. */
export function dealOut(rules: Ruleset, before: GameState): { state: GameState; events: GameEvent[] } {
  const t: Table = { rules, state: structuredClone(before), events: [] };
  while (t.state.setup) prepareForThem(t);
  t.state.seq += 1;
  return { state: t.state, events: t.events };
}
