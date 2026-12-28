import { randomInt, randomUUID } from 'node:crypto';
import { rulesetFor, type BotLevel } from '@dough/game-config';
import { MIN_PLAYERS } from '@dough/game-engine';
import { AVATARS, BOT_NAMES, type AvatarId, type RoomSettings, type RoomView, type Seat } from '@dough/shared';
import type { GameStore } from '../db/games.ts';
import type { User } from '../db/users.ts';
import type { Hub } from '../hub.ts';
import type { Log } from '../log.ts';
import { Refusal } from '../refusal.ts';
import { GameSession, type Surroundings } from './game.ts';
import { Saver } from './saver.ts';

const MINUTE = 60_000;
/** How long a room without anybody in it is kept. */
const KEEP = { lobby: 10 * MINUTE, finished: 10 * MINUTE, playing: 24 * 60 * MINUTE, solo: 7 * 24 * 60 * MINUTE };
/** At most this many of them, about 250 MB. Beyond that the ones that were left first go early. */
const MOST_EMPTY = 5_000;

export interface RoomSeat {
  id: string;
  name: string;
  avatar: string;
  bot: BotLevel | null;
  again: boolean;
}

export interface RoomData {
  id: string;
  code: string;
  hostId: string;
  solo: boolean;
  status: 'lobby' | 'playing' | 'finished';
  settings: RoomSettings;
  seats: RoomSeat[];
  gameId: string | null;
}

export interface Room extends RoomData {
  game: GameSession | null;
  /** Since when nobody is here, or null. */
  emptySince: number | null;
}

const botId = () => `bot-${randomUUID()}`;

type Player = Pick<User, 'id' | 'name' | 'avatar'>;

/** All waiting rooms and running games. */
export class Rooms {
  private readonly rooms = new Map<string, Room>();
  private readonly byCode = new Map<string, Room>();
  private readonly byUser = new Map<string, Room>();
  private readonly saver: Saver;
  /** Running games that already have a row in the database. */
  private readonly stored = new Set<string>();
  private readonly store: GameStore;
  private readonly hub: Hub;
  private readonly log: Log;
  private readonly speed: number;
  private readonly sweeper: NodeJS.Timeout;
  /** Called when somebody starts or stops playing, so that friends can see it. */
  onStatus: (userId: string) => void = () => {};
  onClosed: (code: string) => void = () => {};

  constructor(deps: { store: GameStore; hub: Hub; log: Log; speed: number }) {
    this.store = deps.store;
    this.hub = deps.hub;
    this.log = deps.log;
    this.speed = deps.speed;
    this.saver = new Saver(deps.log);
    this.sweeper = setInterval(() => this.sweep(), MINUTE).unref();
  }

  // ---------------------------------------------------------- looking

  roomOf(userId: string): Room | null {
    return this.byUser.get(userId) ?? null;
  }

  isPlaying(userId: string): boolean {
    return this.byUser.get(userId)?.status === 'playing';
  }

  view(room: Room): RoomView {
    return {
      code: room.code,
      hostId: room.hostId,
      status: room.status,
      solo: room.solo,
      settings: room.settings,
      seats: room.seats.map((s): Seat => ({ ...s, connected: s.bot !== null || this.hub.isConnected(s.id) })),
      gameId: room.gameId,
    };
  }

  // ---------------------------------------------------------- coming and going

  create(user: Player, settings: RoomSettings, options: { leaveCurrent: boolean; solo?: boolean }): RoomView {
    this.makeFree(user.id, options.leaveCurrent);
    const room: Room = {
      id: randomUUID(),
      code: this.newCode(),
      hostId: user.id,
      solo: options.solo ?? false,
      status: 'lobby',
      settings,
      seats: [{ id: user.id, name: user.name, avatar: user.avatar, bot: null, again: false }],
      gameId: null,
      game: null,
      emptySince: null,
    };
    this.rooms.set(room.id, room);
    this.byCode.set(room.code, room);
    this.byUser.set(user.id, room);
    if (options.solo) this.start(user.id);
    else this.changed(room);
    return this.view(room);
  }

  /** Whether a code belongs to a room that can still be joined. */
  find(code: string): Room | null {
    return this.byCode.get(code) ?? null;
  }

  join(user: Player, code: string, leaveCurrent: boolean): RoomView {
    const room = this.byCode.get(code);
    if (!room || (room.solo && !this.has(room, user.id))) throw new Refusal('room-not-found');
    // Somebody who opens the link again simply comes back.
    if (this.has(room, user.id)) return this.view(room);
    if (room.status === 'playing') throw new Refusal('room-started');
    if (room.seats.length >= room.settings.seats && !this.dropBot(room)) throw new Refusal('room-full');
    this.makeFree(user.id, leaveCurrent);
    // Somebody who left the last game early finds a computer in their old chair; it gets a name tag of its own.
    for (const s of room.seats) if (s.id === user.id) s.id = botId();
    const avatar = this.faceFor(room, user);
    room.seats.push({ id: user.id, name: this.uniqueName(room, user.name), avatar, bot: null, again: false });
    this.byUser.set(user.id, room);
    this.changed(room);
    return this.view(room);
  }

  leave(userId: string): void {
    const room = this.byUser.get(userId);
    if (!room) return;
    this.byUser.delete(userId);
    const seat = room.seats.find((s) => s.id === userId)!;
    if (room.status === 'playing') {
      // The others keep playing against a computer in this chair. The chair gets an id of its own in the room, so the
      // person is free to come back to another game.
      seat.bot = room.settings.botLevel;
      room.game!.replaceByBot(userId, seat.bot);
    } else room.seats = room.seats.filter((s) => s !== seat);
    this.hub.send(userId, 'room:state', null);
    this.onStatus(userId);
    const people = room.seats.filter((s) => !s.bot);
    if (!people.length) return this.close(room);
    if (room.hostId === userId) room.hostId = (people.find((s) => this.hub.isConnected(s.id)) ?? people[0]!).id;
    this.changed(room);
    this.maybeRematch(room);
  }

  // ---------------------------------------------------------- the host decides

  update(userId: string, settings: RoomSettings): void {
    const room = this.hosted(userId);
    while (room.seats.length > settings.seats) if (!this.dropBot(room)) throw new Refusal('room-full');
    room.settings = settings;
    for (const s of room.seats) if (s.bot) s.bot = settings.botLevel;
    this.changed(room);
  }

  addBot(userId: string): void {
    const room = this.hosted(userId);
    if (room.seats.length >= room.settings.seats) throw new Refusal('room-full');
    room.seats.push(this.newBot(room));
    this.changed(room);
  }

  remove(userId: string, seatId: string): void {
    const room = this.hosted(userId);
    const seat = room.seats.find((s) => s.id === seatId && s.id !== userId);
    if (!seat) throw new Refusal('bad-request');
    room.seats = room.seats.filter((s) => s !== seat);
    if (!seat.bot) {
      this.byUser.delete(seat.id);
      this.hub.send(seat.id, 'room:removed');
      this.hub.send(seat.id, 'room:state', null);
    }
    this.changed(room);
  }

  start(userId: string): void {
    const room = this.hosted(userId);
    if (room.status === 'finished') this.gather(room);
    this.begin(room);
  }

  /** After a game: says whether this player wants another one. It begins as soon as everybody who is here agrees. */
  rematch(userId: string, again: boolean): void {
    const room = this.byUser.get(userId);
    if (!room) throw new Refusal('not-in-room');
    if (room.status !== 'finished') throw new Refusal('bad-request');
    room.seats.find((s) => s.id === userId)!.again = again;
    this.changed(room);
    this.maybeRematch(room);
  }

  private maybeRematch(room: Room): void {
    if (room.status !== 'finished') return;
    const here = room.seats.filter((s) => !s.bot && this.hub.isConnected(s.id));
    if (!here.length || !here.every((s) => s.again)) return;
    this.gather(room);
    if (room.seats.length < MIN_PLAYERS && !room.settings.fillWithBots) {
      room.status = 'lobby';
      this.changed(room);
    } else this.begin(room);
  }

  /** Whoever has left the page does not take part in the next game. */
  private gather(room: Room): void {
    const here = room.seats.filter((s) => !s.bot && this.hub.isConnected(s.id));
    for (const s of room.seats) {
      if (s.bot || here.includes(s)) continue;
      this.byUser.delete(s.id);
      this.onStatus(s.id);
    }
    room.seats = room.seats.filter((s) => s.bot || here.includes(s));
    for (const s of room.seats) if (s.bot && !s.id.startsWith('bot-')) s.id = botId();
    if (!here.some((s) => s.id === room.hostId)) room.hostId = here[0]!.id;
  }

  private begin(room: Room): void {
    if (room.settings.fillWithBots) while (room.seats.length < room.settings.seats) room.seats.push(this.newBot(room));
    if (room.seats.length < MIN_PLAYERS) throw new Refusal('not-enough-players');
    room.game?.stop();
    room.status = 'playing';
    for (const s of room.seats) s.again = false;
    const players = room.seats.map(({ id, name, avatar, bot }) => ({ id, name, avatar, bot }));
    room.game = GameSession.start(rulesetFor(room.settings.edition), room.settings, players, this.surroundings(room));
    room.gameId = room.game.id;
    // The order of play is drawn by the engine; the chairs follow it.
    room.seats = room.game.state.players.map((p) => room.seats.find((s) => s.id === p.id)!);
    const { game } = room;
    this.changed(room);
    this.saveGame(room, game);
    for (const s of room.seats) if (!s.bot) this.onStatus(s.id);
    this.log.info({ room: room.id, game: game.id, edition: room.settings.edition, people: room.seats.filter((s) => !s.bot).length, bots: room.seats.filter((s) => s.bot).length }, 'game started');
  }

  private surroundings(room: Room): Surroundings {
    return {
      send: (player, update) => this.hub.send(player, 'game:update', update),
      connected: (player) => this.byUser.get(player) === room && this.hub.isConnected(player),
      changed: (game) => this.saveGame(room, game),
      finished: (game) => this.finished(room, game),
      log: this.log,
      speed: this.speed,
    };
  }

  /** Every game has its own line of writes, so that a rematch cannot overtake the result of the game before. */
  private saveGame(room: Room, game: GameSession): void {
    this.saver.save(`game/${game.id}`, async () => {
      if (!this.stored.has(game.id)) {
        await this.store.addGame(room.id, game.save());
        this.stored.add(game.id);
      }
      if (game.over) {
        await this.store.finishGame(game.save());
        this.stored.delete(game.id);
      } else await this.store.updateGame(game.save());
    });
  }

  private saveRoom(room: Room): void {
    this.saver.save(`room/${room.id}`, () => this.store.saveRoom(this.data(room), this.rooms.has(room.id)));
  }

  private finished(room: Room, game: GameSession): void {
    room.status = 'finished';
    this.changed(room);
    for (const s of room.seats) if (!s.bot) this.onStatus(s.id);
    this.log.info({ game: game.id, rounds: game.state.turn.round, reason: game.state.endReason }, 'game finished');
  }

  // ---------------------------------------------------------- connections

  /** Somebody opened the game, or came back after losing the connection. */
  connected(userId: string): void {
    const room = this.byUser.get(userId);
    this.hub.send(userId, 'room:state', room ? this.view(room) : null);
    if (!room) return;
    room.emptySince = null;
    if (room.game && room.status !== 'lobby') {
      // First the clock starts again, if it stood still; then the player hears how late it is.
      room.game.presenceChanged(userId);
      room.game.synchronise(userId);
    }
    this.tell(room);
  }

  disconnected(userId: string): void {
    const room = this.byUser.get(userId);
    if (!room) return;
    if (!room.seats.some((s) => !s.bot && this.hub.isConnected(s.id))) room.emptySince = Date.now();
    room.game?.presenceChanged(userId);
    this.tell(room);
    this.maybeRematch(room);
  }

  synchronise(userId: string): void {
    const room = this.byUser.get(userId);
    this.hub.send(userId, 'room:state', room ? this.view(room) : null);
    if (room?.game && room.status !== 'lobby') room.game.synchronise(userId);
  }

  profileChanged(user: Player): void {
    const room = this.byUser.get(user.id);
    if (!room || room.status !== 'lobby') return;
    const seat = room.seats.find((s) => s.id === user.id)!;
    seat.avatar = this.faceFor(room, user);
    seat.name = this.uniqueName(room, user.name, user.id);
    this.changed(room);
  }

  // ---------------------------------------------------------- restarts and cleaning

  /** Brings back every open room and running game after a restart. */
  async restore(): Promise<void> {
    const { rooms, games } = await this.store.loadOpen();
    const saved = new Map(games.map((g) => [g.id, g]));
    for (const data of rooms) {
      const room: Room = { ...data, game: null, emptySince: Date.now() };
      const game = data.gameId ? saved.get(data.gameId) : undefined;
      if (room.status === 'playing') {
        if (!game) {
          this.saveRoom(room);
          continue;
        }
        saved.delete(game.id);
        this.stored.add(game.id);
        room.game = GameSession.resume(game, this.surroundings(room));
      } else if (room.status === 'finished') room.status = 'lobby';
      this.rooms.set(room.id, room);
      this.byCode.set(room.code, room);
      for (const s of room.seats) if (!s.bot) this.byUser.set(s.id, room);
    }
    for (const id of saved.keys()) await this.store.abandonGame(id);
    this.log.info({ rooms: this.rooms.size, abandoned: saved.size }, 'rooms restored');
  }

  private sweep(): void {
    const now = Date.now();
    const empty = [...this.rooms.values()].filter((r) => r.emptySince !== null).sort((a, b) => b.emptySince! - a.emptySince!);
    for (const [place, room] of empty.entries()) {
      const keep = room.status === 'playing' && room.solo ? KEEP.solo : KEEP[room.status];
      if (place >= MOST_EMPTY || now - room.emptySince! > keep) this.close(room);
    }
  }

  async stop(): Promise<void> {
    clearInterval(this.sweeper);
    for (const room of this.rooms.values()) {
      if (room.game && !room.game.over) this.saveGame(room, room.game);
      room.game?.stop();
    }
    await this.saver.flush();
  }

  /** For tests and the readiness check. */
  async flushed(): Promise<void> {
    await this.saver.flush();
  }

  // ---------------------------------------------------------- helpers

  private hosted(userId: string): Room {
    const room = this.byUser.get(userId);
    if (!room) throw new Refusal('not-in-room');
    if (room.hostId !== userId) throw new Refusal('not-host');
    if (room.status === 'playing') throw new Refusal('room-started');
    return room;
  }

  private makeFree(userId: string, leaveCurrent: boolean): void {
    const room = this.byUser.get(userId);
    if (!room) return;
    if (room.status === 'playing' && !leaveCurrent) throw new Refusal('already-in-game');
    this.leave(userId);
  }

  private has(room: Room, userId: string): boolean {
    return this.byUser.get(userId) === room;
  }

  private close(room: Room): void {
    this.rooms.delete(room.id);
    this.byCode.delete(room.code);
    room.game?.stop();
    for (const s of room.seats) {
      if (s.bot || this.byUser.get(s.id) !== room) continue;
      this.byUser.delete(s.id);
      this.hub.send(s.id, 'room:state', null);
      this.onStatus(s.id);
    }
    this.onClosed(room.code);
    this.saveRoom(room);
    if (room.status === 'playing' && room.gameId) {
      const { gameId } = room;
      this.stored.delete(gameId);
      this.saver.save(`game/${gameId}`, () => this.store.abandonGame(gameId));
    }
  }

  private data({ id, code, hostId, solo, status, settings, seats, gameId }: Room): RoomData {
    return { id, code, hostId, solo, status, settings, seats, gameId };
  }

  private changed(room: Room): void {
    this.tell(room);
    this.saveRoom(room);
  }

  private tell(room: Room): void {
    const view = this.view(room);
    for (const s of room.seats) if (!s.bot && this.byUser.get(s.id) === room) this.hub.send(s.id, 'room:state', view);
  }

  private newCode(): string {
    for (;;) {
      const code = String(randomInt(1_000_000)).padStart(6, '0');
      if (!this.byCode.has(code)) return code;
    }
  }

  /** There are more faces than chairs, so one is always free. */
  private freeFace(room: Room): AvatarId {
    const used = new Set(room.seats.map((s) => s.avatar));
    const free = AVATARS.filter((a) => !used.has(a));
    return free[randomInt(free.length)]!;
  }

  /**
   * The face of a person at this table: their own, unless somebody else was here with it first. Two people who look the
   * same are hard to tell apart. Computer players always give way.
   */
  private faceFor(room: Room, user: Player): string {
    room.seats = room.seats.map((s) => (s.bot && s.avatar === user.avatar ? this.newBot(room) : s));
    if (!room.seats.some((s) => s.id !== user.id && s.avatar === user.avatar)) return user.avatar;
    return room.seats.find((s) => s.id === user.id)?.avatar ?? this.freeFace(room);
  }

  private newBot(room: Room): RoomSeat {
    const avatar = this.freeFace(room);
    return { id: botId(), name: this.uniqueName(room, BOT_NAMES[avatar].he), avatar, bot: room.settings.botLevel, again: false };
  }

  /** A person who joins takes the chair of a computer player. */
  private dropBot(room: Room): boolean {
    const at = room.seats.findLastIndex((s) => s.bot);
    if (at < 0) return false;
    room.seats.splice(at, 1);
    return true;
  }

  private uniqueName(room: Room, name: string, self?: string): string {
    const taken = new Set(room.seats.filter((s) => s.id !== self).map((s) => s.name));
    if (!taken.has(name)) return name;
    for (let n = 2; ; n++) {
      const next = `${name.slice(0, 13)} ${n}`;
      if (!taken.has(next)) return next;
    }
  }
}
