import { z } from 'zod';
import type { BotLevel, Ruleset } from '@dough/game-config';
import type { GameEvent, GameView, RuleErrorCode } from '@dough/game-engine';
import { gameAction } from './actions.ts';
import { userId, type FriendStatus } from './profile.ts';
import { roomSettings, type RoomSettings } from './settings.ts';

// ------------------------------------------------------------ rooms

export const roomCode = z
  .string()
  .transform((s) => s.replace(/\D/g, ''))
  .pipe(z.string().length(6));

export interface Seat {
  id: string;
  name: string;
  avatar: string;
  bot: BotLevel | null;
  connected: boolean;
  /** After a game: wants to play another one. */
  again: boolean;
}

export interface RoomView {
  code: string;
  hostId: string;
  status: 'lobby' | 'playing' | 'finished';
  /** A game against the computer only; there is nobody to invite and no code to show. */
  solo: boolean;
  settings: RoomSettings;
  seats: Seat[];
  gameId: string | null;
}

// ------------------------------------------------------------ the game

/** Times are on the server's clock; `now` lets a client work out the difference to its own. */
export interface Clock {
  now: number;
  turnEndsAt: number | null;
  /** When an open trade is turned down by itself. */
  tradeEndsAt: number | null;
}

export interface GameUpdate {
  gameId: string;
  /** The rules this very game is played by. Only in a full synchronisation. */
  rules?: Ruleset;
  /** What just happened, in order. Empty in a full synchronisation. */
  events: GameEvent[];
  view: GameView;
  clock: Clock;
  /** True when the client should simply show `view`, without animating how it came about. */
  sync: boolean;
}

export interface Invite {
  id: string;
  from: { id: string; name: string; avatar: string };
  code: string;
  expiresAt: number;
}

// ------------------------------------------------------------ requests

export type ErrorCode =
  | RuleErrorCode
  | 'bad-request'
  | 'too-many-requests'
  | 'not-signed-in'
  | 'server-error'
  | 'room-not-found'
  | 'room-full'
  | 'room-started'
  | 'not-in-room'
  | 'not-host'
  | 'already-in-game'
  | 'not-enough-players'
  | 'no-game'
  | 'time-up'
  | 'not-friends'
  | 'friend-offline'
  | 'friend-busy'
  | 'already-invited'
  | 'invite-expired'
  | 'user-not-found'
  | 'already-friends'
  | 'username-taken'
  | 'link-expired'
  | 'unavailable';

export type Reply<T = void> = { ok: true; data: T } | { ok: false; error: ErrorCode };

/** Leave the game I am still in, if there is one. Without it the server refuses, so nobody loses a game by accident. */
const leaveCurrent = z.boolean().default(false);

export const requests = {
  'room:create': z.strictObject({ settings: roomSettings, leaveCurrent }),
  'room:quick': z.strictObject({ settings: roomSettings, leaveCurrent }),
  'room:join': z.strictObject({ code: roomCode, leaveCurrent }),
  'room:leave': z.strictObject({}),
  'room:update': z.strictObject({ settings: roomSettings }),
  'room:add-bot': z.strictObject({}),
  'room:remove': z.strictObject({ id: z.string().min(1).max(64) }),
  'room:start': z.strictObject({}),
  'room:rematch': z.strictObject({ again: z.boolean() }),
  'game:sync': z.strictObject({}),
  'game:action': z.strictObject({ gameId: z.uuid(), actionId: z.string().min(8).max(64), action: gameAction }),
  'friend:invite': z.strictObject({ userId }),
  'friend:decline': z.strictObject({ inviteId: z.uuid() }),
} as const;

export type Requests = typeof requests;
export type RequestName = keyof Requests;
export type RequestBody<N extends RequestName> = z.input<Requests[N]>;

export interface ReplyData {
  'room:create': RoomView;
  'room:quick': RoomView;
  'room:join': RoomView;
  'room:leave': void;
  'room:update': void;
  'room:add-bot': void;
  'room:remove': void;
  'room:start': void;
  'room:rematch': void;
  'game:sync': void;
  'game:action': { seq: number };
  'friend:invite': RoomView;
  'friend:decline': void;
}

export type ClientEvents = {
  [N in RequestName]: (body: RequestBody<N>, reply: (answer: Reply<ReplyData[N]>) => void) => void;
};

/** Everything the server sends without being asked. */
export interface ServerEvents {
  /** The room this player is in, or null. Sent on every connection and after every change. */
  'room:state': (room: RoomView | null) => void;
  'game:update': (update: GameUpdate) => void;
  'friends:changed': () => void;
  'friend:presence': (change: { id: string; status: FriendStatus }) => void;
  'friend:invited': (invite: Invite) => void;
  'friend:invite-closed': (closed: { id: string; reason: 'expired' | 'declined' | 'accepted' | 'room-closed' }) => void;
  /** The host removed this player from the waiting room. */
  'room:removed': () => void;
}
