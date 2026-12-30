import type { GameEvent } from '@dough/game-engine';

/**
 * How long the table takes to show each event, in milliseconds. The client plays its animations in this time, and the
 * server lets a computer player wait for them, so both stay in step without talking about it.
 */
export function showTime(event: GameEvent): number {
  switch (event.type) {
    case 'game-started':
      return 2400;
    case 'setup-turn':
      return 300;
    case 'number-taken':
      return 420;
    case 'number-placed':
      return 480;
    case 'gift-taken':
      return 650;
    case 'turn-started':
      return 400;
    case 'turn-skipped':
      return 900;
    case 'dice-rolled':
      return 1150;
    case 'suppliers-paid':
      return event.grants.length ? 780 + Math.min(8, event.grants.length) * 60 : 350;
    case 'seven-taken':
      return 650;
    case 'supplier-bought':
      return 1000;
    case 'number-bought':
    case 'card-bought':
    case 'exchanged':
      return 780;
    case 'trade-offered':
    case 'trade-countered':
    case 'trade-rejected':
      return 450;
    case 'trade-cancelled':
      return 250;
    case 'trade-accepted':
      return 1100;
    case 'pizza-started':
      return 480;
    case 'ingredient-added':
      return 380;
    case 'ingredients-removed':
    case 'pizza-cleared':
      return 250;
    case 'pizza-served':
      return 1900;
    case 'customer-arrived':
      return 520;
    case 'card-played':
      return 1700;
    case 'ingredient-gained':
      return 700;
    case 'ingredient-stolen':
    case 'ingredient-expired':
    case 'pizzeria-closed':
      return 1000;
    case 'numbers-swapped':
    case 'customers-swapped':
    case 'card-stolen':
      return 1200;
    case 'supplier-stolen':
      return 1500;
    case 'happy-customer':
      return 1300;
    case 'choice-offered':
      return 300;
    case 'choice-made':
      return 850;
    case 'time-up':
      return 700;
    case 'game-finished':
      return 1800;
    case 'seat-changed':
      return 0;
  }
}

export const showTimeOf = (events: GameEvent[]): number => events.reduce((sum, e) => sum + showTime(e), 0);
