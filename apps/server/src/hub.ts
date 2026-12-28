import type { Server, Socket } from 'socket.io';
import type { ClientEvents, FriendStatus, ServerEvents } from '@dough/shared';
import type { User } from './db/users.ts';

export interface SocketData {
  user: User;
  sessionId: string;
  ip: string;
}
export type GameServer = Server<ClientEvents, ServerEvents, Record<string, never>, SocketData>;
export type GameSocket = Socket<ClientEvents, ServerEvents, Record<string, never>, SocketData>;

/** More windows than anybody needs. Whoever opens yet another one loses the oldest. */
const MOST_WINDOWS = 10;

/** Knows who is connected. One person may have several windows open; all of them stay in step. */
export class Hub {
  private readonly sockets = new Map<string, Set<GameSocket>>();

  /** Returns true when this is the first window of the player. */
  add(socket: GameSocket): boolean {
    const { id } = socket.data.user;
    const mine = this.sockets.get(id) ?? new Set();
    this.sockets.set(id, mine.add(socket));
    if (mine.size > MOST_WINDOWS) [...mine][0]!.disconnect(true);
    return mine.size === 1;
  }

  /** Returns true when the player has no window left. */
  remove(socket: GameSocket): boolean {
    const { id } = socket.data.user;
    const mine = this.sockets.get(id);
    mine?.delete(socket);
    if (mine?.size) return false;
    this.sockets.delete(id);
    return true;
  }

  isConnected(userId: string): boolean {
    return this.sockets.has(userId);
  }

  send<E extends keyof ServerEvents>(userId: string, event: E, ...args: Parameters<ServerEvents[E]>): void {
    for (const socket of this.sockets.get(userId) ?? []) socket.emit(event, ...args);
  }

  /** Keeps the name and picture of a connected player current. */
  refresh(user: User): void {
    for (const socket of this.sockets.get(user.id) ?? []) socket.data.user = user;
  }

  endSession(sessionId: string): void {
    for (const sockets of this.sockets.values()) for (const s of [...sockets]) if (s.data.sessionId === sessionId) s.disconnect(true);
  }

  disconnectUser(userId: string): void {
    for (const s of [...(this.sockets.get(userId) ?? [])]) s.disconnect(true);
  }

  status(userId: string, playing: boolean): FriendStatus {
    return !this.isConnected(userId) ? 'offline' : playing ? 'playing' : 'online';
  }
}
