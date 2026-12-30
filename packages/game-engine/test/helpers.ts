import { rulesetFor, type ActionKind, type Edition, type IngredientId, type Ruleset } from '@dough/game-config';
import { expect } from 'vitest';
import {
  activePlayer, applyAction, brokenInvariants, change, createGame, customerOf, dealOut, randomInt, recipeOf, seedRng,
  type GameAction, type GameEvent, type GameState, type PlayerId, type PlayerState, type RngState, type RuleErrorCode, type Stock,
} from '../src/index.ts';

/** A game on the table, with small helpers that keep the totals right while a test sets up its situation. */
export class TestTable {
  rules: Ruleset;
  state: GameState;
  events: GameEvent[] = [];

  /** The preparation is over, and nobody took a gift, so that every shelf starts empty. */
  constructor(players = 3, edition: Edition = 'classic', seed = 'test', rules?: Partial<Ruleset['turn']>) {
    this.rules = structuredClone(rulesetFor(edition));
    Object.assign(this.rules.turn, { startingGift: 0 }, rules);
    const seats = Array.from({ length: players }, (_, i) => ({ id: `p${i}`, name: `Player ${i}`, avatar: 'chef', bot: null }));
    ({ state: this.state, events: this.events } = dealOut(this.rules, createGame(this.rules, seats, seed).state));
  }

  get me(): PlayerState {
    return activePlayer(this.state);
  }
  /** The n-th player after the active one. */
  rival(n = 1): PlayerState {
    return this.state.players[(this.state.turn.player + n) % this.state.players.length]!;
  }

  /** Performs an action that has to succeed and returns what happened. */
  do(action: GameAction, player: PlayerId = this.me.id): GameEvent[] {
    const result = applyAction(this.rules, this.state, player, action);
    if (!result.ok) throw new Error(`${action.type} was refused: ${result.error}`);
    expect(brokenInvariants(this.rules, result.state)).toEqual([]);
    this.state = result.state;
    this.events = result.events;
    return result.events;
  }

  /** Performs an action that has to be refused, and makes sure that it left no trace. */
  refuses(action: GameAction, player: PlayerId = this.me.id): RuleErrorCode {
    const before = structuredClone(this.state);
    const result = applyAction(this.rules, this.state, player, action);
    expect(this.state).toEqual(before);
    if (result.ok) throw new Error(`${action.type} should have been refused`);
    return result.error;
  }

  /** Makes the next roll show these dice. */
  rig(a: number, b: number): this {
    for (let i = 0; i < 2000; i++) {
      const rng = seedRng(`rig-${i}`);
      const copy: RngState = [...rng];
      if (randomInt(copy, 6) + 1 === a && randomInt(copy, 6) + 1 === b) {
        this.state.rng = rng;
        return this;
      }
    }
    throw new Error(`no seed rolls ${a} and ${b}`);
  }

  /** Rolls a total that no supplier has any use for in the test, and moves on to the main part of the turn. */
  start(): this {
    for (const p of this.state.players) for (const id of Object.keys(p.suppliers) as IngredientId[]) this.numbers(p, id, []);
    this.rig(1, 1).do({ type: 'roll' });
    return this;
  }

  /** Moves ingredients from the bank to a player. */
  give(player: PlayerState, stock: Stock): this {
    for (const [id, n] of Object.entries(stock) as [IngredientId, number][]) {
      change(this.state.bank.stock, id, -n);
      change(player.stock, id, n);
    }
    return this;
  }

  coins(player: PlayerState, coins: number): this {
    this.state.bank.coins -= coins - player.coins;
    player.coins = coins;
    return this;
  }

  /** Replaces the numbers on a supplier; the old ones go back under the deck. */
  numbers(player: PlayerState, id: IngredientId, numbers: number[]): this {
    const { deck, market, discard } = this.state.numbers;
    if (player.suppliers[id]) deck.unshift(...player.suppliers[id]!);
    else change(this.state.bank.suppliers, id, -1);
    for (const n of numbers) {
      const pile = [deck, discard, market].find((p) => p.includes(n));
      if (!pile) throw new Error(`no card ${n} left`);
      pile.splice(pile.indexOf(n), 1);
    }
    player.suppliers[id] = numbers;
    return this;
  }

  /** Puts a card of this kind into a hand and returns its id. */
  card(player: PlayerState, kind: ActionKind, ingredient?: IngredientId): string {
    const { deck } = this.state.actions;
    const at = deck.findIndex((id) => this.rules.actionCards.some((c) => c.id === id && c.kind === kind && (!ingredient || c.ingredient === ingredient)));
    const [id] = deck.splice(at, 1);
    player.hand.push(id!);
    return id!;
  }

  /** Gives a player (or the middle of the table) a customer with exactly these toppings. */
  customer(where: PlayerState | 'central', toppings: IngredientId[]): string {
    const { customers } = this.state;
    const wanted = customers.deck.findIndex((id) => customerOf(this.rules, id).toppings.join() === toppings.join());
    if (wanted < 0) throw new Error(`no customer wants ${toppings.join()}`);
    const [id] = customers.deck.splice(wanted, 1);
    if (where === 'central') {
      if (customers.central) customers.deck.unshift(customers.central);
      customers.central = id!;
    } else {
      if (where.order) customers.deck.unshift(where.order);
      where.order = id!;
    }
    return id!;
  }

  /** Everything a customer's pizza needs, on the player's shelf. */
  stockFor(player: PlayerState, customer: string): this {
    return this.give(player, Object.fromEntries(recipeOf(customerOf(this.rules, customer)).map((id) => [id, 1])));
  }

  /** Lets a player serve one more pizza from start to finish. */
  serve(target: 'personal' | 'central' = 'personal'): GameEvent[] {
    const customer = target === 'personal' ? this.me.order! : this.state.customers.central!;
    this.stockFor(this.me, customer);
    this.do({ type: 'prepare', target });
    for (const ingredient of recipeOf(customerOf(this.rules, customer))) this.do({ type: 'add', ingredient });
    return this.do({ type: 'serve' });
  }

  /** Makes a player have this many satisfied customers. */
  score(player: PlayerState, points: number): this {
    while (player.served.length < points) player.served.push(this.state.customers.deck.shift()!);
    return this;
  }

  find<T extends GameEvent['type']>(type: T): Extract<GameEvent, { type: T }> {
    const found = this.events.find((e) => e.type === type);
    if (!found) throw new Error(`no ${type} among ${this.events.map((e) => e.type).join(', ')}`);
    return found as Extract<GameEvent, { type: T }>;
  }
}
