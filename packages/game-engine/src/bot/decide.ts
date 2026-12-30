import { BASE_INGREDIENTS, isBase, waysToRoll, type BotSettings, type IngredientId, type Ruleset } from '@dough/game-config';
import type { CardPicks, GameAction } from '../actions.ts';
import { amount, cardOf, customerOf, exchangeRate, recipeOf } from '../lookup.ts';
import { suggestSetup } from '../setup.ts';
import type { OrderTarget, PlayerId, Stock } from '../state.ts';
import type { GameView, PlayerPublic } from '../view.ts';
import { canFinish, gainOfNumber, recipes, threatOf, tradeGain, worthOfNext } from './value.ts';

/** What a bot remembers between its decisions. Nothing in here comes from hidden information. */
export interface BotMemory {
  turn: number;
  /** Kinds of moves it overlooks in this turn. */
  overlooked: Record<string, boolean>;
  /** The round in which it last asked each player for a trade, so that nobody is asked all the time. */
  asked: Record<PlayerId, number>;
}
export const newMemory = (): BotMemory => ({ turn: 0, overlooked: {}, asked: {} });

interface Mind {
  rules: Ruleset;
  view: GameView;
  me: PlayerPublic;
  rivals: PlayerPublic[];
  settings: BotSettings;
  memory: BotMemory;
  random: () => number;
}

/**
 * The next action of a computer player, or null when it has nothing to do. A bot sees exactly the view that a person
 * in its seat would get, and its actions go through the same rules.
 */
export function decide(rules: Ruleset, view: GameView, settings: BotSettings, memory: BotMemory, random: () => number): GameAction | null {
  const me = view.players.find((p) => p.id === view.you)!;
  const mind: Mind = { rules, view, me, rivals: view.players.filter((p) => p.id !== me.id), settings, memory, random };
  if (memory.turn !== view.turn.number) Object.assign(memory, { turn: view.turn.number, overlooked: {} });
  const { legal } = view;
  if (legal.trade.answer) return answer(mind);
  if (legal.setup) return suggestSetup(view.setup!, me.suppliers, random);
  if (legal.roll) return { type: 'roll' };
  if (legal.seven) return { type: 'seven', take: seven(mind) };
  if (legal.choose) return { type: 'choose', keep: keepOffered(mind) };
  if (!legal.endTurn) return null;
  // While somebody thinks about an offer, the bot waits; the server withdraws offers that take too long.
  if (view.trade) return null;
  return cook(mind) ?? playCard(mind) ?? convert(mind) ?? trade(mind) ?? buy(mind) ?? { type: 'end-turn' };
}

const overlooks = ({ settings, memory, random }: Mind, kind: string): boolean => (memory.overlooked[kind] ??= random() < settings.oversight);
const best = <T>(items: T[], value: (item: T) => number): T | undefined => {
  let found: T | undefined;
  let top = -Infinity;
  for (const item of items) {
    const v = value(item);
    if (v > top) [found, top] = [item, v];
  }
  return found;
};
const anyOf = <T>(random: () => number, items: T[]): T | undefined => items[Math.floor(random() * items.length)];

/** Orders the player may still serve, the most finished first. */
function openOrders({ rules, view, me }: Mind): { target: OrderTarget; recipe: IngredientId[]; missing: IngredientId[]; pays: number; blocked: boolean }[] {
  return (['personal', 'central'] as const)
    .flatMap((target) => {
      const id = target === 'personal' ? me.order : view.central;
      if (!id) return [];
      const customer = customerOf(rules, id);
      const { missing, blocked } = view.legal.orders[target];
      return [{ target, recipe: recipeOf(customer), missing, pays: customer.pays, blocked: blocked !== null }];
    })
    .sort((a, b) => a.missing.length - b.missing.length || b.pays - a.pays);
}

// ---------------------------------------------------------------- pizza

function cook(mind: Mind): GameAction | null {
  const { rules, view, me, rivals } = mind;
  const { draft, legal } = view;
  if (draft) {
    if (legal.serve) return { type: 'serve' };
    const next = legal.add[0];
    return next ? { type: 'add', ingredient: next } : { type: 'clear' };
  }
  const ready = openOrders(mind).filter((o) => !o.blocked && !o.missing.length);
  if (!ready.length) return null;
  // The shared customer goes first when somebody else could take it, because the own customer will wait.
  const contested = view.central !== null && rivals.some((r) => recipeOf(customerOf(rules, view.central!)).filter((id) => amount(r.stock, id) < 1).length <= 1);
  const enoughForBoth = ready.length === 2 && ready[0]!.recipe.every((id) => amount(me.stock, id) >= (ready[1]!.recipe.includes(id) ? 2 : 1));
  const first = enoughForBoth ? ready[0]! : (best(ready, (o) => o.pays + (o.target === 'central' && contested && mind.settings.plansAhead ? 3 : 0))!);
  return { type: 'prepare', target: first.target };
}

function seven({ rules, view, me, settings, random }: Mind): 'coins' | IngredientId {
  const available = rules.ingredients.map((i) => i.id).filter((id) => amount(view.bank.stock, id) > 0);
  if (!available.length) return 'coins';
  if (random() < settings.oversight) return anyOf(random, available)!;
  const wanted = best(available, (id) => worthOfNext(rules, view, me, me.stock, id))!;
  const almostRichEnough = [rules.economy.numberPrice, rules.economy.supplierPrice].includes(me.coins + rules.economy.sevenCoins);
  return worthOfNext(rules, view, me, me.stock, wanted) < (almostRichEnough ? 1.2 : 0.4) && view.bank.coins > 0 ? 'coins' : wanted;
}

function keepOffered({ rules, view, me }: Mind): boolean {
  const { choice } = view;
  if (!choice) return false;
  if (choice.kind === 'number') return waysToRoll(choice.offered) > waysToRoll(choice.current);
  if (!choice.current) return true;
  const effort = (id: string) => {
    const customer = customerOf(rules, id);
    return recipeOf(customer).reduce((sum, i) => sum + (amount(me.stock, i) > 0 ? 0 : 1 + (me.suppliers[i] ? 0 : 0.8)), 0) - customer.pays * 0.12;
  };
  return effort(choice.offered) < effort(choice.current);
}

// ---------------------------------------------------------------- action cards

function playCard(mind: Mind): GameAction | null {
  const { rules, view, me, settings, random } = mind;
  const orders = openOrders(mind);
  const missing = new Set(orders.filter((o) => !o.blocked).flatMap((o) => o.missing));
  const nearlyDone = new Set(orders.filter((o) => !o.blocked && o.missing.length === 1).flatMap((o) => o.missing));
  const rivalById = (id: PlayerId) => view.players.find((p) => p.id === id)!;
  const crowded = view.hand.length >= rules.turn.handLimit - 1;

  for (const id of view.hand) {
    const legal = view.legal.cards[id]!;
    if (legal.blocked) continue;
    const card = cardOf(rules, id);
    const play = (picks: CardPicks = {}): GameAction => ({ type: 'play', card: id, picks });
    if (card.kind === 'happy-customer') return play();
    if (overlooks(mind, card.kind)) continue;
    const targets = legal.rivals.map((r) => ({ ...r, player: rivalById(r.id) }));
    const strongest = settings.picksTargets ? best(targets, (r) => threatOf(rules, view, r.player)) : anyOf(random, targets);

    switch (card.kind) {
      case 'gain-ingredient':
        if (missing.has(card.ingredient!) || crowded) return play();
        break;
      case 'steal-ingredient': {
        const options = targets.flatMap((r) => r.ingredients.map((ingredient) => ({ rival: r.id, ingredient, player: r.player })));
        const pick = best(options, (o) => worthOfNext(rules, view, me, me.stock, o.ingredient) + (settings.picksTargets ? threatOf(rules, view, o.player) * 0.2 : random() * 0.3));
        if (pick && (nearlyDone.has(pick.ingredient) || (missing.has(pick.ingredient) && random() < 0.5) || crowded)) return play({ rival: pick.rival, ingredient: pick.ingredient });
        break;
      }
      case 'swap-customer-rival': {
        const mine = orders.find((o) => o.target === 'personal');
        const effort = (order: string | null) => (order ? recipeOf(customerOf(rules, order)).filter((i) => amount(me.stock, i) < 1).length : 9);
        const pick = best(targets, (r) => -effort(r.player.order));
        if (mine && pick && effort(pick.player.order) <= mine.missing.length - (crowded ? 0 : 2)) return play({ rival: pick.id });
        break;
      }
      case 'swap-customer-bank': {
        const mine = orders.find((o) => o.target === 'personal');
        if (mine && (mine.missing.length >= 3 || crowded)) return play();
        break;
      }
      case 'swap-number-bank': {
        const worst = best(numbersOf(me), (n) => -waysToRoll(n.number) + (isBase(n.ingredient) ? 0.5 : 0));
        if (worst && waysToRoll(worst.number) <= 2) return play({ mine: worst });
        break;
      }
      case 'swap-number-rival': {
        const worst = best(numbersOf(me), (n) => -waysToRoll(n.number) + (isBase(n.ingredient) ? 0.5 : 0));
        const options = targets.flatMap((r) => numbersOf(r.player).map((n) => ({ ...n, rival: r.id, threat: threatOf(rules, view, r.player) })));
        const pick = best(options, (n) => waysToRoll(n.number) + (settings.picksTargets ? n.threat * 0.2 : random()));
        if (worst && pick && waysToRoll(pick.number) - waysToRoll(worst.number) >= 2)
          return play({ rival: pick.rival, mine: worst, theirs: { ingredient: pick.ingredient, number: pick.number } });
        break;
      }
      case 'expired': {
        const options = targets.flatMap((r) => r.ingredients.map((ingredient) => ({ rival: r.id, ingredient, units: amount(r.player.stock, ingredient), player: r.player })));
        const pick = best(options, (o) => o.units + (settings.picksTargets ? threatOf(rules, view, o.player) * 0.4 : 0));
        if (pick && (pick.units >= 3 || crowded)) return play({ rival: pick.rival, ingredient: pick.ingredient });
        break;
      }
      case 'shutdown':
        if (strongest) return play({ rival: strongest.id });
        break;
      case 'steal-supplier': {
        const options = targets.flatMap((r) => r.ingredients.map((ingredient) => ({ rival: r.id, ingredient, ways: (r.player.suppliers[ingredient] ?? []).reduce((s, n) => s + waysToRoll(n), 0) })));
        const pick = best(options, (o) => o.ways + (missing.has(o.ingredient) ? 2 : 0));
        if (pick) return play({ rival: pick.rival, ingredient: pick.ingredient });
        break;
      }
      case 'steal-card': {
        const pick = best(targets, (r) => r.player.cards);
        if (pick) return play({ rival: pick.id });
        break;
      }
    }
  }
  return null;
}

const numbersOf = (player: PlayerPublic) =>
  (Object.entries(player.suppliers) as [IngredientId, number[]][]).flatMap(([ingredient, numbers]) => numbers.map((number) => ({ ingredient, number })));

// ---------------------------------------------------------------- the bank

/** Turns what the own orders do not need into something they do. */
function convert(mind: Mind): GameAction | null {
  const { rules, view, me, settings } = mind;
  if (!settings.usesExchanges || !view.legal.exchange.length || overlooks(mind, 'exchange')) return null;
  for (const order of openOrders(mind).filter((o) => !o.blocked)) {
    const get = order.missing.find((id) => amount(view.bank.stock, id) > 0);
    if (!get) continue;
    const spare = (id: IngredientId) => amount(me.stock, id) - (order.recipe.includes(id) ? 1 : 0);
    const give = view.legal.exchange.filter((id) => id !== get && spare(id) >= exchangeRate(rules, id));
    const swaps = give.reduce((sum, id) => sum + Math.floor(spare(id) / exchangeRate(rules, id)), 0);
    if (!give.length) continue;
    // Finishing a pizza is always worth it; otherwise only a full shelf is worth emptying.
    const overflowing = give.some((id) => spare(id) >= exchangeRate(rules, id) + 2);
    if (swaps >= order.missing.length || overflowing) return { type: 'exchange', give: best(give, spare)!, get };
  }
  return null;
}

// ---------------------------------------------------------------- trade

function trade(mind: Mind): GameAction | null {
  const { rules, view, me, rivals, settings, memory, random } = mind;
  if (view.legal.trade.offer || view.players.length < 2 || overlooks(mind, 'trade')) return null;
  const askedNow = Object.values(memory.asked).filter((round) => round === view.turn.round).length;
  if (askedNow >= settings.tradeOffers) return null;
  const missing = new Set(openOrders(mind).flatMap((o) => o.missing));
  const spare = (Object.keys(me.stock) as IngredientId[]).filter((id) => amount(me.stock, id) > recipes(rules, view, me).filter((r) => r.includes(id)).length);
  const offers: { to: PlayerId; give: Stock; get: Stock; mine: number; theirs: number }[] = [];
  for (const rival of rivals) {
    // People are asked at most every other round.
    if (memory.asked[rival.id] !== undefined && view.turn.round - memory.asked[rival.id]! < (rival.bot ? 1 : 2)) continue;
    for (const wanted of missing) {
      if (amount(rival.stock, wanted) < 1) continue;
      for (const id of spare) {
        for (const units of [1, 2]) {
          if (id === wanted || amount(me.stock, id) < units) continue;
          const [give, get]: [Stock, Stock] = [{ [id]: units }, { [wanted]: 1 }];
          offers.push({ to: rival.id, give, get, mine: tradeGain(rules, view, me, give, get), theirs: tradeGain(rules, view, rival, get, give) });
        }
      }
    }
  }
  const pick = best(offers.filter((o) => o.mine > 0.35 && o.theirs > 0.05), (o) => o.mine + Math.min(o.theirs, 0.6) + random() * 0.05);
  if (!pick) return null;
  memory.asked[pick.to] = view.turn.round;
  return { type: 'offer', to: pick.to, give: pick.give, get: pick.get };
}

function answer(mind: Mind): GameAction {
  const { rules, view, me, settings, random } = mind;
  const offer = view.trade!;
  const other = view.players.find((p) => p.id === (offer.from === me.id ? offer.to : offer.from))!;
  const [give, get] = offer.from === me.id ? [offer.give, offer.get] : [offer.get, offer.give];
  const after = (player: PlayerPublic, minus: Stock, plus: Stock): Stock => {
    const stock = { ...player.stock };
    for (const [id, n] of Object.entries(minus) as [IngredientId, number][]) stock[id] = amount(stock, id) - n;
    for (const [id, n] of Object.entries(plus) as [IngredientId, number][]) stock[id] = amount(stock, id) + n;
    return stock;
  };
  let gain = tradeGain(rules, view, me, give, get);
  if (settings.plansAhead) {
    // A trade that hands somebody else a finished pizza has to be worth it.
    const helps = !canFinish(rules, view, other, other.stock) && canFinish(rules, view, other, after(other, get, give));
    if (helps && !canFinish(rules, view, me, after(me, give, get))) gain -= 0.7;
  }
  if (random() < settings.oversight) gain += random() - 0.5;
  if (gain >= settings.tradeMargin) return { type: 'answer', accept: true };
  if (settings.plansAhead && view.legal.trade.counter) {
    const wanted = best((Object.keys(other.stock) as IngredientId[]).filter((id) => amount(other.stock, id) > 0 && !give[id]), (id) => worthOfNext(rules, view, me, me.stock, id));
    if (wanted) {
      const terms = { give, get: { [wanted]: 1 } as Stock };
      const fairForMe = tradeGain(rules, view, me, terms.give, terms.get) >= settings.tradeMargin;
      if (fairForMe && tradeGain(rules, view, other, terms.get, terms.give) > 0) return { type: 'counter', ...terms };
    }
  }
  return { type: 'answer', accept: false };
}

// ---------------------------------------------------------------- shop

interface Purchase {
  action: GameAction;
  price: number;
  value: number;
}

/** What a random surprise card is worth on the same scale as a number on a supplier. */
const CARD_WORTH = 0.24;

function buy(mind: Mind): GameAction | null {
  const { rules, view, me, settings, random } = mind;
  const { economy } = rules;
  if (me.coins < Math.min(economy.actionCardPrice, economy.numberPrice, economy.supplierPrice) || overlooks(mind, 'buy')) return null;
  const { shop } = view.legal;
  const reachable = (blocked: string | null) => blocked === null || blocked === 'not-enough-coins';
  const options: Purchase[] = [];
  const slots = view.market.map((number, slot) => ({ number, slot }));
  for (const s of shop.suppliers) {
    const at = best(slots, (n) => waysToRoll(n.number));
    if (reachable(s.blocked) && at) options.push({ action: { type: 'buy-supplier', ingredient: s.ingredient, slot: at.slot }, price: economy.supplierPrice, value: gainOfNumber(rules, view, me, s.ingredient, at.number) });
  }
  for (const s of shop.numbers) {
    const at = best(slots, (n) => waysToRoll(n.number));
    if (reachable(s.blocked) && at) options.push({ action: { type: 'buy-number', ingredient: s.ingredient, slot: at.slot }, price: economy.numberPrice, value: gainOfNumber(rules, view, me, s.ingredient, at.number) });
  }
  if (reachable(shop.card)) options.push({ action: { type: 'buy-card' }, price: economy.actionCardPrice, value: CARD_WORTH });
  const affordable = options.filter((o) => o.price <= me.coins);
  if (!affordable.length) return null;

  if (settings.plansAhead) {
    // Close to the end a supplier no longer pays for itself, and quick help is worth more.
    const late = (me.score ?? 0) >= rules.turn.customersToWin - 2;
    const rate = (o: Purchase) => (o.value * (late && o.action.type !== 'buy-card' ? 0.4 : 1)) / o.price;
    const top = best(options, rate)!;
    if (top.price <= me.coins) return top.action;
    // Saves up for something clearly better instead of spending the coins on whatever is affordable.
    const now = best(affordable, rate)!;
    return rate(top) > rate(now) * 1.35 ? null : now.action;
  }
  if (settings.picksTargets) {
    const missing = new Set(openOrders(mind).flatMap((o) => o.missing));
    const useful = affordable.filter((o) => o.action.type === 'buy-card' || missing.has((o.action as { ingredient: IngredientId }).ingredient) || BASE_INGREDIENTS.some((b) => b === (o.action as { ingredient: IngredientId }).ingredient));
    const pick = best(useful, (o) => o.value / o.price + random() * 0.04);
    return pick && (pick.action.type !== 'buy-card' || me.coins >= economy.numberPrice || random() < 0.3) ? pick.action : null;
  }
  return random() < 0.6 ? anyOf(random, affordable)!.action : null;
}
