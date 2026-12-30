import { isBase, type Ruleset } from '@dough/game-config';
import { amount, lookup, recipeOf, customerOf, score } from './lookup.ts';
import type { GameState } from './state.ts';

const same = (a: (string | number)[], b: (string | number)[]): boolean => {
  if (a.length !== b.length) return false;
  const [x, y] = [[...a].sort(), [...b].sort()];
  return x.every((v, i) => v === y[i]);
};

/**
 * Everything that must hold after every single action: nothing is created, lost, copied or negative. Returns the
 * broken rules as text, so tests and simulations can show what went wrong.
 */
export function brokenInvariants(rules: Ruleset, state: GameState): string[] {
  const broken: string[] = [];
  const check = (ok: boolean, text: string) => void (ok || broken.push(text));
  const { players, bank, numbers, customers, actions, turn, choice, draft, trade, setup } = state;

  for (const { id, supply } of rules.ingredients) {
    const total = amount(bank.stock, id) + players.reduce((sum, p) => sum + amount(p.stock, id), 0);
    check(total === supply, `${id}: ${total} units instead of ${supply}`);
    check(amount(bank.stock, id) >= 0 && players.every((p) => amount(p.stock, id) >= 0), `${id}: a negative amount`);
    if (isBase(id)) check(players.every((p) => p.suppliers[id]), `${id}: a base supplier is missing`);
    else {
      const boards = amount(bank.suppliers, id) + players.filter((p) => p.suppliers[id]).length;
      check(boards === amount(rules.supplierCopies, id), `${id}: ${boards} supplier boards`);
    }
  }
  const coins = bank.coins + players.reduce((sum, p) => sum + p.coins, 0);
  check(coins === rules.economy.coinValue, `${coins} coins instead of ${rules.economy.coinValue}`);
  check(bank.coins >= 0 && players.every((p) => p.coins >= 0), 'negative coins');

  const heldNumbers = players.flatMap((p) => Object.values(p.suppliers).flat());
  check(same([...numbers.deck, ...numbers.market, ...numbers.discard, ...heldNumbers, ...(setup ? [...setup.open.filter((n) => n !== null), ...setup.hand] : []), ...(choice?.kind === 'number' ? [choice.offered] : [])], rules.numbers), 'number cards were lost or copied');
  const people = [...customers.deck, ...customers.discard, ...players.flatMap((p) => [...p.served, ...(p.order ? [p.order] : [])])];
  if (customers.central) people.push(customers.central);
  if (choice?.kind === 'customer') people.push(choice.offered);
  check(same(people, rules.customers.map((c) => c.id)), 'customer cards were lost or copied');
  check(same([...actions.deck, ...actions.discard, ...players.flatMap((p) => p.hand)], rules.actionCards.map((c) => c.id)), 'action cards were lost or copied');

  check(players.every((p) => p.hand.length <= rules.turn.handLimit), 'a hand is over the limit');
  check(players.every((p) => Object.values(p.suppliers).every((n) => n.length <= rules.turn.numbersPerSupplier)), 'a supplier has too many numbers');
  check(turn.personalServed <= rules.turn.personalServesPerTurn && turn.centralServed <= rules.turn.centralServesPerTurn, 'too many customers in one turn');
  check((turn.phase === 'choice') === (choice !== null) || state.status === 'finished', 'a choice without a card or a card without a choice');
  check((turn.phase === 'setup') === Boolean(setup), 'a preparation that does not end or never began');
  if (draft) {
    const recipe = recipeOf(customerOf(rules, draft.customer));
    const cook = players[turn.player]!;
    check(new Set(draft.placed).size === draft.placed.length && draft.placed.every((i) => recipe.includes(i) && amount(cook.stock, i) > 0), 'the pizza holds something it cannot');
  }
  if (trade) check(trade.from === players[turn.player]!.id && [trade.from, trade.to].includes(trade.awaiting), 'a trade without the active player');

  const winners = players.filter((p) => score(p) >= rules.turn.customersToWin);
  if (state.status === 'playing') check(winners.length === 0, 'somebody won and the game went on');
  else {
    check(state.winner !== null, 'finished without a winner');
    if (state.endReason === 'customers') check(winners.length === 1 && winners[0]!.id === state.winner, `${winners.length} winners`);
  }
  check(lookup(rules).ingredients.length === rules.ingredients.length, 'ingredient table');
  return broken;
}
