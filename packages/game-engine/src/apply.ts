import type {} from './globals.d.ts';
import { BASE_INGREDIENTS, isBase, type BotLevel, type IngredientId, type Ruleset } from '@dough/game-config';
import { RuleError, refuse, type CardPicks, type GameAction, type RuleErrorCode } from './actions.ts';
import { CARD_RULES, isDuplicate, resolvePicks } from './cards.ts';
import type { GameEvent } from './events.ts';
import { activePlayer, amount, cardOf, change, customerOf, entries, exchangeRate, lookup, missingFor, playerById, recipeOf, score, yieldOf } from './lookup.ts';
import type { GameState, OrderTarget, PlayerId, PlayerState, Stock, Trade } from './state.ts';
import { announce, cardsLeft, checkVictory, drawCard, drawCustomer, finish, payFromBank, payToBank, refreshMarket, returnToBank, takeFromBank, takeFromMarket, type Table } from './table.ts';
import { randomInt } from './rng.ts';
import { isSetupAction, prepareForThem, prepareTable } from './setup.ts';

export type ApplyResult = { ok: true; state: GameState; events: GameEvent[] } | { ok: false; error: RuleErrorCode };

/** Tries an action on a copy of the state. A refused action changes nothing. */
export function applyAction(rules: Ruleset, state: GameState, player: PlayerId, action: GameAction): ApplyResult {
  const next = structuredClone(state);
  try {
    return { ok: true, state: next, events: performAction(rules, next, player, action) };
  } catch (error) {
    if (error instanceof RuleError) return { ok: false, error: error.code };
    throw error;
  }
}

/** The same, in place. Only for callers that own the state, such as the simulator. */
export function performAction(rules: Ruleset, state: GameState, player: PlayerId, action: GameAction): GameEvent[] {
  const t: Table = { rules, state, events: [] };
  if (state.status !== 'playing') refuse('game-over');
  const me = playerById(state, player);
  if (action.type === 'answer' || action.type === 'counter') answerTrade(t, me, action);
  else {
    if (activePlayer(state).id !== me.id) refuse('not-your-turn');
    act(t, me, action);
  }
  settle(t);
  state.seq += 1;
  return t.events;
}

type OwnTurnAction = Exclude<GameAction, { type: 'answer' | 'counter' }>;

function act(t: Table, me: PlayerState, action: OwnTurnAction): void {
  const { turn } = t.state;
  if (isSetupAction(action)) {
    if (turn.phase !== 'setup') refuse('nothing-to-choose');
    return prepareTable(t, me, action);
  }
  if (turn.phase === 'setup') refuse('choose-first');
  if (action.type === 'roll') {
    if (turn.phase !== 'roll') refuse('already-rolled');
    return roll(t, me);
  }
  if (turn.phase === 'roll') refuse('roll-first');
  if (action.type === 'seven') {
    if (turn.phase !== 'seven') refuse('nothing-to-choose');
    return takeSeven(t, me, action.take);
  }
  if (action.type === 'choose') {
    if (turn.phase !== 'choice') refuse('nothing-to-choose');
    return choose(t, me, action.keep);
  }
  if (turn.phase !== 'main') refuse('choose-first');
  switch (action.type) {
    case 'buy-supplier':
      return buySupplier(t, me, action.ingredient, action.slot);
    case 'buy-number':
      return buyNumber(t, me, action.ingredient, action.slot);
    case 'buy-card':
      return buyCard(t, me);
    case 'exchange':
      return exchange(t, me, action.give, action.get);
    case 'offer':
      return offer(t, me, action.to, action.give, action.get);
    case 'cancel-trade':
      if (!t.state.trade) refuse('no-trade');
      return cancelTrade(t, 'withdrawn');
    case 'prepare':
      return prepare(t, me, action.target);
    case 'add':
      return add(t, me, action.ingredient);
    case 'undo':
      return undo(t, me);
    case 'clear':
      if (!t.state.draft) refuse('no-draft');
      return clearDraft(t, me);
    case 'serve':
      return serve(t, me);
    case 'play':
      return play(t, me, action.card, action.picks);
    case 'end-turn':
      return endTurn(t);
  }
}

// ---------------------------------------------------------------- dice

function roll(t: Table, me: PlayerState): void {
  const { state } = t;
  const dice: [number, number] = [randomInt(state.rng, 6) + 1, randomInt(state.rng, 6) + 1];
  const total = dice[0] + dice[1];
  state.turn.dice = dice;
  announce(t, { type: 'dice-rolled', player: me.id, dice, total });
  // A seven leaves a choice, unless the bank has nothing at all to give.
  if (total === 7 && (state.bank.coins > 0 || lookup(t.rules).ingredients.some((id) => amount(state.bank.stock, id) > 0))) {
    state.turn.phase = 'seven';
    return;
  }
  state.turn.phase = 'main';
  paySuppliers(t, total);
}

/**
 * Every supplier with the rolled number delivers, whoever rolled it. When the bank runs short, it serves the players
 * in the order of play, starting with the one who rolled.
 */
function paySuppliers(t: Table, total: number): void {
  const { state, rules } = t;
  const grants: { player: PlayerId; ingredient: IngredientId; amount: number }[] = [];
  const short = new Set<IngredientId>();
  for (let i = 0; i < state.players.length; i++) {
    const player = state.players[(state.turn.player + i) % state.players.length]!;
    for (const id of lookup(rules).ingredients) {
      const due = (player.suppliers[id] ?? []).filter((n) => n === total).length * yieldOf(rules, id);
      if (!due) continue;
      const given = takeFromBank(t, player, id, due);
      if (given) grants.push({ player: player.id, ingredient: id, amount: given });
      if (given < due) short.add(id);
    }
  }
  announce(t, { type: 'suppliers-paid', total, grants, short: [...short] });
}

function takeSeven(t: Table, me: PlayerState, take: 'coins' | IngredientId): void {
  const { economy } = t.rules;
  let received: number;
  if (take === 'coins') {
    if (t.state.bank.coins < 1) refuse('bank-empty');
    received = payFromBank(t, me, economy.sevenCoins);
  } else {
    known(t, take);
    if (amount(t.state.bank.stock, take) < 1) refuse('bank-empty');
    received = takeFromBank(t, me, take, economy.sevenIngredients);
  }
  t.state.turn.phase = 'main';
  announce(t, { type: 'seven-taken', player: me.id, take, amount: received });
}

// ---------------------------------------------------------------- shop

const known = (t: Table, id: IngredientId): void => {
  if (!lookup(t.rules).ingredients.includes(id)) refuse('unknown-ingredient');
};

function buySupplier(t: Table, me: PlayerState, id: IngredientId, slot: number): void {
  const { state, rules } = t;
  known(t, id);
  if (me.suppliers[id]) refuse('already-owned');
  if (amount(state.bank.suppliers, id) < 1) refuse('sold-out');
  if (me.coins < rules.economy.supplierPrice) refuse('not-enough-coins');
  if (state.numbers.market[slot] === undefined) refuse('no-number');
  payToBank(t, me, rules.economy.supplierPrice);
  change(state.bank.suppliers, id, -1);
  const number = takeFromMarket(t, slot)!;
  me.suppliers[id] = [number];
  announce(t, { type: 'supplier-bought', player: me.id, ingredient: id, number, price: rules.economy.supplierPrice });
}

function buyNumber(t: Table, me: PlayerState, id: IngredientId, slot: number): void {
  const { state, rules } = t;
  known(t, id);
  const numbers = me.suppliers[id] ?? refuse('not-owned');
  if (numbers.length >= rules.turn.numbersPerSupplier) refuse('supplier-full');
  if (me.coins < rules.economy.numberPrice) refuse('not-enough-coins');
  const wanted = state.numbers.market[slot] ?? refuse('no-number');
  if (!rules.turn.sameNumberTwiceOnSupplier && numbers.includes(wanted)) refuse('duplicate-number');
  payToBank(t, me, rules.economy.numberPrice);
  const number = takeFromMarket(t, slot)!;
  numbers.push(number);
  announce(t, { type: 'number-bought', player: me.id, ingredient: id, number, price: rules.economy.numberPrice });
}

function buyCard(t: Table, me: PlayerState): void {
  const { state, rules } = t;
  if (cardsLeft(state) < 1) refuse('sold-out');
  if (me.hand.length >= rules.turn.handLimit) refuse('hand-full');
  if (me.coins < rules.economy.actionCardPrice) refuse('not-enough-coins');
  payToBank(t, me, rules.economy.actionCardPrice);
  const card = drawCard(t)!;
  me.hand.push(card);
  state.turn.cardsBought.push(card);
  announce(t, { type: 'card-bought', player: me.id, price: rules.economy.actionCardPrice, card });
}

function exchange(t: Table, me: PlayerState, give: IngredientId, get: IngredientId): void {
  known(t, give);
  known(t, get);
  if (give === get) refuse('same-ingredient');
  const rate = exchangeRate(t.rules, give);
  if (amount(me.stock, give) < rate) refuse('not-enough-ingredients');
  if (amount(t.state.bank.stock, get) < 1) refuse('bank-empty');
  returnToBank(t, me, give, rate);
  takeFromBank(t, me, get, 1);
  announce(t, { type: 'exchanged', player: me.id, give, amount: rate, get });
}

// ---------------------------------------------------------------- trade

function checkTerms(t: Table, giver: PlayerState, taker: PlayerState, give: Stock, get: Stock): void {
  for (const terms of [give, get]) {
    if (!entries(terms).length) refuse('empty-trade');
    for (const [id, units] of entries(terms)) {
      known(t, id);
      if (!Number.isInteger(units)) refuse('empty-trade');
    }
  }
  if (entries(give).some(([id]) => amount(get, id) > 0)) refuse('same-ingredient');
  if (entries(give).some(([id, units]) => amount(giver.stock, id) < units)) refuse('not-enough-ingredients');
  if (entries(get).some(([id, units]) => amount(taker.stock, id) < units)) refuse('rival-lacks');
}

function offer(t: Table, me: PlayerState, to: PlayerId, give: Stock, get: Stock): void {
  const { state, rules } = t;
  if (state.trade) refuse('trade-open');
  if (state.turn.offersMade >= rules.turn.tradeOffersPerTurn) refuse('trade-limit');
  const rival = playerById(state, to);
  if (rival.id === me.id) refuse('unknown-player');
  checkTerms(t, me, rival, give, get);
  state.turn.offersMade += 1;
  const terms = { give: Object.fromEntries(entries(give)) as Stock, get: Object.fromEntries(entries(get)) as Stock };
  state.trade = { id: state.seq + 1, from: me.id, to, ...terms, awaiting: to, counters: 0 };
  announce(t, { type: 'trade-offered', from: me.id, to, by: me.id, ...terms });
}

function answerTrade(t: Table, me: PlayerState, action: Extract<GameAction, { type: 'answer' | 'counter' }>): void {
  const { state } = t;
  const trade: Trade = state.trade ?? refuse('no-trade');
  if (trade.awaiting !== me.id) refuse(trade.from === me.id || trade.to === me.id ? 'not-your-turn' : 'no-trade');
  const [from, to] = [playerById(state, trade.from), playerById(state, trade.to)];
  if (action.type === 'counter') {
    if (trade.counters >= t.rules.turn.tradeCounterLimit) refuse('trade-limit');
    // The terms arrive from the point of view of whoever makes them and are stored from the point of view of `from`.
    const mine = { give: Object.fromEntries(entries(action.give)) as Stock, get: Object.fromEntries(entries(action.get)) as Stock };
    checkTerms(t, me, me === from ? to : from, mine.give, mine.get);
    const terms = me === from ? mine : { give: mine.get, get: mine.give };
    Object.assign(trade, terms, { awaiting: me === from ? to.id : from.id, counters: trade.counters + 1 });
    return announce(t, { type: 'trade-countered', from: from.id, to: to.id, by: me.id, ...terms });
  }
  if (!action.accept) {
    state.trade = null;
    return announce(t, { type: 'trade-rejected', from: from.id, to: to.id, by: me.id });
  }
  // Both sides are checked again at the last moment, and then everything moves at once.
  checkTerms(t, from, to, trade.give, trade.get);
  for (const [id, units] of entries(trade.give)) {
    change(from.stock, id, -units);
    change(to.stock, id, units);
  }
  for (const [id, units] of entries(trade.get)) {
    change(to.stock, id, -units);
    change(from.stock, id, units);
  }
  from.stats.trades += 1;
  to.stats.trades += 1;
  state.trade = null;
  announce(t, { type: 'trade-accepted', from: from.id, to: to.id, give: trade.give, get: trade.get });
}

function cancelTrade(t: Table, reason: 'withdrawn' | 'turn-ended' | 'goods-gone'): void {
  const { trade } = t.state;
  if (!trade) return;
  t.state.trade = null;
  announce(t, { type: 'trade-cancelled', from: trade.from, to: trade.to, reason });
}

// ---------------------------------------------------------------- pizza

/** Whether the rules let this player serve that customer now. The ingredients are a separate question. */
export function eligibility(rules: Ruleset, state: GameState, me: PlayerState, target: OrderTarget): RuleErrorCode | null {
  const { turn } = state;
  if (!(target === 'personal' ? me.order : state.customers.central)) return 'no-customer';
  if (target === 'personal') return turn.personalServed >= rules.turn.personalServesPerTurn ? 'already-served' : null;
  if (turn.centralServed >= rules.turn.centralServesPerTurn) return 'already-served';
  return score(me) < rules.turn.centralNeedsServed ? 'not-eligible' : null;
}

function prepare(t: Table, me: PlayerState, target: OrderTarget): void {
  const refusal = eligibility(t.rules, t.state, me, target);
  if (refusal) refuse(refusal);
  if (t.state.draft?.target === target) return;
  if (t.state.draft) clearDraft(t, me);
  const customer = (target === 'personal' ? me.order : t.state.customers.central)!;
  t.state.draft = { target, customer, placed: [] };
  announce(t, { type: 'pizza-started', player: me.id, target, customer });
}

/** Dough first, then sauce, then cheese, and then the toppings in any order. */
export function nextToPlace(rules: Ruleset, draft: { customer: string; placed: IngredientId[] }): IngredientId[] {
  const base = BASE_INGREDIENTS.find((id) => !draft.placed.includes(id));
  if (base) return [base];
  return customerOf(rules, draft.customer).toppings.filter((id) => !draft.placed.includes(id));
}

function add(t: Table, me: PlayerState, id: IngredientId): void {
  const draft = t.state.draft ?? refuse('no-draft');
  if (!recipeOf(customerOf(t.rules, draft.customer)).includes(id)) refuse('not-needed');
  if (draft.placed.includes(id)) refuse('already-placed');
  if (!nextToPlace(t.rules, draft).includes(id)) refuse('wrong-order');
  if (amount(me.stock, id) < 1) refuse('not-enough-ingredients');
  draft.placed.push(id);
  announce(t, { type: 'ingredient-added', player: me.id, ingredient: id, index: draft.placed.length - 1 });
}

function undo(t: Table, me: PlayerState): void {
  const draft = t.state.draft ?? refuse('no-draft');
  const last = draft.placed.pop() ?? refuse('no-draft');
  announce(t, { type: 'ingredients-removed', player: me.id, ingredients: [last] });
}

function clearDraft(t: Table, me: PlayerState): void {
  if (!t.state.draft) return;
  t.state.draft = null;
  announce(t, { type: 'pizza-cleared', player: me.id });
}

function serve(t: Table, me: PlayerState): void {
  const { state, rules } = t;
  const draft = state.draft ?? refuse('no-draft');
  const refusal = eligibility(rules, state, me, draft.target);
  if (refusal) refuse(refusal);
  const customer = customerOf(rules, draft.customer);
  const recipe = recipeOf(customer);
  if (nextToPlace(rules, draft).length) refuse('not-complete');
  if (missingFor(me.stock, recipe).length) refuse('not-enough-ingredients');
  for (const id of recipe) returnToBank(t, me, id, 1);
  const paid = payFromBank(t, me, customer.pays);
  me.served.push(customer.id);
  me.stats.pizzas += 1;
  me.stats.coinsEarned += paid;
  state.draft = null;
  announce(t, { type: 'pizza-served', player: me.id, target: draft.target, customer: customer.id, paid });
  const next = drawCustomer(t);
  if (draft.target === 'personal') {
    me.order = next;
    state.turn.personalServed += 1;
  } else {
    state.customers.central = next;
    state.turn.centralServed += 1;
  }
  checkVictory(t, me);
  if (state.status === 'playing' && next) announce(t, { type: 'customer-arrived', player: draft.target === 'personal' ? me.id : null, customer: next });
}

// ---------------------------------------------------------------- action cards

/** Why a card in hand cannot be played now, leaving its targets aside. */
export function cardTiming(rules: Ruleset, state: GameState, card: string): RuleErrorCode | null {
  if (state.turn.cardsPlayed >= rules.turn.actionCardsPerTurn) return 'card-limit';
  if (!rules.turn.playCardOnTurnBought && state.turn.cardsBought.includes(card)) return 'card-too-new';
  return null;
}

function play(t: Table, me: PlayerState, id: string, picks: CardPicks): void {
  const { state, rules } = t;
  if (!me.hand.includes(id)) refuse('unknown-card');
  const timing = cardTiming(rules, state, id);
  if (timing) refuse(timing);
  const card = cardOf(rules, id);
  const rule = CARD_RULES[card.kind];
  rule.usable?.(t, me, id);
  const resolved = resolvePicks(t, me, rule, picks);
  if (rule === CARD_RULES['swap-number-rival'] && (isDuplicate(t, me, resolved.mine, resolved.theirs.number) || isDuplicate(t, resolved.rival, resolved.theirs, resolved.mine.number)))
    refuse('duplicate-number');
  // From here on nothing can be refused: the card is used up, whatever comes out of it.
  me.hand.splice(me.hand.indexOf(id), 1);
  state.actions.discard.push(id);
  state.turn.cardsPlayed += 1;
  me.stats.cards += 1;
  announce(t, {
    type: 'card-played',
    player: me.id,
    card: id,
    kind: card.kind,
    ...(resolved.rival ? { rival: resolved.rival.id } : {}),
    ...((resolved.ingredient ?? card.ingredient) ? { ingredient: resolved.ingredient ?? card.ingredient } : {}),
  });
  rule.play(t, me, resolved, id);
}

function choose(t: Table, me: PlayerState, keep: boolean): void {
  const { state } = t;
  const choice = state.choice ?? refuse('nothing-to-choose');
  if (choice.kind === 'number') {
    const numbers = me.suppliers[choice.ingredient]!;
    const at = numbers.indexOf(choice.current);
    const taken = keep && !isDuplicate(t, me, { ingredient: choice.ingredient, number: choice.current }, choice.offered);
    if (taken) numbers[at] = choice.offered;
    state.numbers.discard.push(taken ? choice.current : choice.offered);
    announce(t, { type: 'choice-made', player: me.id, kind: 'number', kept: taken, ingredient: choice.ingredient, ...(taken ? { before: choice.current, after: choice.offered } : {}) });
  } else {
    if (keep) {
      if (choice.current) state.customers.discard.push(choice.current);
      me.order = choice.offered;
    } else state.customers.discard.push(choice.offered);
    announce(t, { type: 'choice-made', player: me.id, kind: 'customer', kept: keep, ...(keep ? { before: choice.current, after: choice.offered } : {}) });
  }
  state.choice = null;
  state.turn.phase = 'main';
}

// ---------------------------------------------------------------- turns

/** Keeps the pizza and the trade honest after anything that could have changed a shelf or a customer. */
function settle(t: Table): void {
  const { state } = t;
  if (state.status !== 'playing') return;
  const { draft, trade } = state;
  if (draft) {
    const me = activePlayer(state);
    const customer = draft.target === 'personal' ? me.order : state.customers.central;
    if (customer !== draft.customer) clearDraft(t, me);
    else {
      const gone = (id: IngredientId) => amount(me.stock, id) < 1;
      const firstLostBase = draft.placed.findIndex((id) => isBase(id) && gone(id));
      // Without its dough, sauce or cheese, whatever was on top of it comes off as well.
      const removed = draft.placed.filter((id, i) => (firstLostBase >= 0 && i >= firstLostBase) || gone(id));
      if (removed.length) {
        draft.placed = draft.placed.filter((id) => !removed.includes(id));
        announce(t, { type: 'ingredients-removed', player: me.id, ingredients: removed });
      }
    }
  }
  if (trade) {
    const [from, to] = [playerById(state, trade.from), playerById(state, trade.to)];
    const lacks = (p: PlayerState, stock: Stock) => entries(stock).some(([id, units]) => amount(p.stock, id) < units);
    if (lacks(from, trade.give) || lacks(to, trade.get)) cancelTrade(t, 'goods-gone');
  }
}

function endTurn(t: Table): void {
  const { state } = t;
  cancelTrade(t, 'turn-ended');
  if (state.draft) clearDraft(t, activePlayer(state));
  const { turn } = state;
  let { player, round } = turn;
  for (;;) {
    player += 1;
    if (player >= state.players.length) {
      player = 0;
      round += 1;
      if (round > t.rules.turn.maxRounds) return finish(t, leader(state), 'rounds');
    }
    const next = state.players[player]!;
    if (next.closed < 1) break;
    next.closed -= 1;
    announce(t, { type: 'turn-skipped', player: next.id });
  }
  state.turn = { player, number: turn.number + 1, round, phase: 'roll', dice: null, personalServed: 0, centralServed: 0, cardsPlayed: 0, offersMade: 0, cardsBought: [] };
  refreshMarket(t);
  announce(t, { type: 'turn-started', player: state.players[player]!.id, turn: state.turn.number, round });
}

const leader = (state: GameState): PlayerState => [...state.players].sort((a, b) => score(b) - score(a) || b.coins - a.coins)[0]!;

/** The useful answer to a seven for somebody who is not there: a missing ingredient, or else the coins. */
export function defaultSeven(t: Table, me: PlayerState): 'coins' | IngredientId {
  if (t.rules.turn.sevenDefault === 'ingredient') {
    for (const order of [me.order, t.state.customers.central]) {
      if (!order) continue;
      const missing = missingFor(me.stock, recipeOf(customerOf(t.rules, order))).find((id) => amount(t.state.bank.stock, id) > 0);
      if (missing) return missing;
    }
  }
  if (t.state.bank.coins > 0) return 'coins';
  return lookup(t.rules).ingredients.find((id) => amount(t.state.bank.stock, id) > 0) ?? 'coins';
}

/**
 * Ends the current turn when its time is up. The dice are still rolled, because everybody lives from them; open
 * questions get their default answer; an unfinished pizza goes back to the shelf without losing anything.
 */
export function timeUp(rules: Ruleset, state: GameState): ApplyResult {
  if (state.status !== 'playing') return { ok: false, error: 'game-over' };
  const next = structuredClone(state);
  const t: Table = { rules, state: next, events: [] };
  const me = activePlayer(next);
  announce(t, { type: 'time-up', player: me.id });
  if (next.turn.phase === 'setup') {
    prepareForThem(t);
    next.seq += 1;
    return { ok: true, state: next, events: t.events };
  }
  if (next.turn.phase === 'roll') roll(t, me);
  if (next.turn.phase === 'seven') takeSeven(t, me, defaultSeven(t, me));
  if (next.turn.phase === 'choice') choose(t, me, false);
  endTurn(t);
  next.seq += 1;
  return { ok: true, state: next, events: t.events };
}

/** Hands a seat to a computer player, or back to a person. */
export function changeSeat(state: GameState, player: PlayerId, bot: BotLevel | null): { state: GameState; events: GameEvent[] } {
  const next = structuredClone(state);
  playerById(next, player).bot = bot;
  next.seq += 1;
  return { state: next, events: [{ type: 'seat-changed', player, bot: bot !== null }] };
}
