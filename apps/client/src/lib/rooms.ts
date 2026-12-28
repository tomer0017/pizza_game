import type { Invite, RequestBody, RequestName, RoomSettings, RoomView } from '@dough/shared';
import { create } from 'zustand';
import { words } from '../i18n/index.ts';
import { ApiError } from './api.ts';
import { go, useNav } from './nav.ts';
import { ask, socket } from './net.ts';
import { onIdentity } from './session.ts';
import { toast, toastError } from './toast.ts';

interface Rooms {
  /** Null while there is none; `undefined` until the server has said so. */
  room: RoomView | null | undefined;
  invites: Invite[];
  /** Asks before a new room ends a running game. */
  confirm: { proceed: () => void } | null;
  busy: boolean;
}
export const useRooms = create<Rooms>(() => ({ room: undefined, invites: [], confirm: null, busy: false }));
onIdentity(() => useRooms.setState({ room: undefined, invites: [], confirm: null, busy: false }));

socket.on('room:state', (room) => {
  const before = useRooms.getState().room;
  useRooms.setState({ room });
  // The room is gone while this player was looking at it.
  if (!room && useNav.getState().screen === 'room') go('home', { replace: true });
  if (room && before && room.code !== before.code && useNav.getState().screen === 'room') go('room', { replace: true });
});
socket.on('room:removed', () => toast(words().lobby.removed, 'bad'));
socket.on('friend:invited', (invite) => {
  useRooms.setState((s) => ({ invites: [...s.invites.filter((i) => i.id !== invite.id && i.from.id !== invite.from.id), invite] }));
});
socket.on('friend:invite-closed', ({ id, reason }) => {
  useRooms.setState((s) => ({ invites: s.invites.filter((i) => i.id !== id) }));
  if (reason === 'declined') toast(words().friends.declined);
});

/** Runs a request that needs the player to be in no other game, and asks first if there is one. */
async function enter(work: (leaveCurrent: boolean) => Promise<RoomView>, leaveCurrent = false): Promise<void> {
  if (useRooms.getState().busy) return;
  useRooms.setState({ busy: true, confirm: null });
  try {
    const room = await work(leaveCurrent);
    useRooms.setState({ room });
    go('room', { replace: useNav.getState().screen !== 'home' });
  } catch (error) {
    if (error instanceof ApiError && error.code === 'already-in-game') useRooms.setState({ confirm: { proceed: () => void enter(work, true) } });
    else toastError(error);
  } finally {
    useRooms.setState({ busy: false });
  }
}

export const playNow = (settings: RoomSettings) => enter((leaveCurrent) => ask('room:quick', { settings, leaveCurrent }));
export const createRoom = (settings: RoomSettings) => enter((leaveCurrent) => ask('room:create', { settings, leaveCurrent }));
export const joinRoom = (code: string) => enter((leaveCurrent) => ask('room:join', { code, leaveCurrent }));
export const acceptInvite = (invite: Invite) => {
  useRooms.setState((s) => ({ invites: s.invites.filter((i) => i.id !== invite.id) }));
  return joinRoom(invite.code);
};
export const declineInvite = (invite: Invite) => {
  useRooms.setState((s) => ({ invites: s.invites.filter((i) => i.id !== invite.id) }));
  void ask('friend:decline', { inviteId: invite.id }).catch(() => {});
};

const underway = new Set<string>();
/** Changes the current room; the new state comes back by itself. Whoever taps twice asks once. */
export async function change<N extends RequestName>(name: N, body: RequestBody<N>): Promise<boolean> {
  const request = `${name} ${JSON.stringify(body)}`;
  if (underway.has(request)) return false;
  underway.add(request);
  try {
    await ask(name, body);
    return true;
  } catch (error) {
    toastError(error);
    return false;
  } finally {
    underway.delete(request);
  }
}
export async function leaveRoom(): Promise<void> {
  if (await change('room:leave', {})) {
    useRooms.setState({ room: null });
    go('home', { replace: true });
  }
}

export const roomLink = (code: string): string => `${location.origin}/join/${code}`;
