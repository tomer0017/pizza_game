import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '@dough/shared';
import type { GameStore } from '../../src/db/games.ts';
import { Hub } from '../../src/hub.ts';
import { network } from '../../src/limits.ts';
import { createLog } from '../../src/log.ts';
import { Rooms } from '../../src/rooms/rooms.ts';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

describe('a room that everybody has left', () => {
  const nothing = async () => {};
  const store = { saveRoom: nothing, addGame: nothing, updateGame: nothing, finishGame: nothing, abandonGame: nothing } as unknown as GameStore;
  let rooms: Rooms;
  const person = () => ({ id: randomUUID(), name: 'נועה', avatar: 'marco' as const });
  /** Opens a room or a game and closes the page. */
  const leave = (solo: boolean) => {
    const user = person();
    const { code } = rooms.create(user, { ...DEFAULT_SETTINGS, fillWithBots: true }, { leaveCurrent: false, solo });
    rooms.disconnected(user.id);
    return { user, code };
  };
  beforeEach(() => {
    vi.useFakeTimers();
    rooms = new Rooms({ store, hub: new Hub(), log: createLog('silent'), speed: 1 });
  });
  afterEach(async () => {
    vi.useRealTimers();
    await rooms.stop();
  });

  it('is kept for as long as somebody might come back', () => {
    const waiting = leave(false);
    const solo = leave(true);
    const together = leave(false);
    rooms.start(together.user.id);
    const kept = () => [waiting, solo, together].map(({ code }) => rooms.find(code) !== null);
    vi.advanceTimersByTime(9 * MINUTE);
    expect(kept()).toEqual([true, true, true]);
    vi.advanceTimersByTime(3 * MINUTE);
    expect(kept(), 'the waiting room after ten minutes').toEqual([false, true, true]);
    vi.advanceTimersByTime(DAY);
    expect(kept(), 'the game among people after a day').toEqual([false, true, false]);
    vi.advanceTimersByTime(5 * DAY);
    expect(kept()).toEqual([false, true, false]);
    vi.advanceTimersByTime(DAY);
    expect(kept(), 'the game against the computer after a week').toEqual([false, false, false]);
    expect(rooms.roomOf(solo.user.id)).toBe(null);
  });

  it('goes early when there are thousands of them, the oldest first', () => {
    const old = [leave(false), leave(false)];
    vi.advanceTimersByTime(1_000);
    const others = Array.from({ length: 5_000 }, () => leave(false));
    vi.advanceTimersByTime(MINUTE);
    expect(old.map(({ code }) => rooms.find(code))).toEqual([null, null]);
    expect(others.every(({ code }) => rooms.find(code))).toBe(true);
  });
});

describe('the network that limits are counted for', () => {
  it('is the address itself, and with IPv6 everything that belongs to one connection', () => {
    expect(network('203.0.113.7')).toBe('203.0.113.7');
    expect(network('::ffff:203.0.113.7')).toBe('203.0.113.7');
    const home = ['2001:db8:1:2::1', '2001:db8:1:2:ffff:0:0:9', '2001:0DB8:0001:0002::a:b'];
    expect(new Set(home.map(network))).toEqual(new Set(['2001:db8:1:2::/64']));
    expect(network('2001:db8:1:3::1')).toBe('2001:db8:1:3::/64');
    expect(network('::1')).toBe('0:0:0:0::/64');
    expect(network('fe80::1')).toBe('fe80:0:0:0::/64');
    expect(network(undefined)).toBe('');
  });
});
