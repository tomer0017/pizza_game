import type { FriendsResponse } from '@dough/shared';
import { create } from 'zustand';
import { words } from '../i18n/index.ts';
import { api } from './api.ts';
import { go } from './nav.ts';
import { ask, socket } from './net.ts';
import { useRooms } from './rooms.ts';
import { onIdentity } from './session.ts';
import { toast, toastError } from './toast.ts';

const none: FriendsResponse = { friends: [], incoming: [], outgoing: [], blocked: [] };
export const useFriends = create<FriendsResponse & { loaded: boolean; /** Friends that were invited a moment ago. */ invited: string[] }>(() => ({ ...none, loaded: false, invited: [] }));

export async function loadFriends(): Promise<void> {
  try {
    useFriends.setState({ ...(await api.friends()), loaded: true });
  } catch {
    // Shown as an empty list; the next change loads it again.
  }
}
onIdentity((me) => {
  useFriends.setState({ ...none, loaded: false, invited: [] });
  if (me) void loadFriends();
});
socket.on('friends:changed', () => void loadFriends());
socket.on('friend:presence', ({ id, status }) => useFriends.setState((s) => ({ friends: s.friends.map((f) => (f.id === id ? { ...f, status } : f)) })));

const underway = new Set<string>();
/** Changes something about one person and shows the answer of the server. Whoever taps twice asks once. */
export async function edit(work: (id: string) => Promise<FriendsResponse>, id: string): Promise<void> {
  if (underway.has(id)) return;
  underway.add(id);
  try {
    useFriends.setState(await work(id));
  } catch (error) {
    toastError(error);
  } finally {
    underway.delete(id);
  }
}

export async function addFriend(query: string): Promise<boolean> {
  try {
    const { result } = await api.addFriend(query);
    const t = words().friends;
    toast(result === 'accepted' ? t.accepted : result === 'maybe' ? t.maybe : t.sent, 'good');
    await loadFriends();
    return true;
  } catch (error) {
    toastError(error);
    return false;
  }
}

/** Invites a friend to the current waiting room, or to a new one. */
export async function inviteFriend(userId: string): Promise<void> {
  if (useFriends.getState().invited.includes(userId)) return;
  const forget = () => useFriends.setState((s) => ({ invited: s.invited.filter((id) => id !== userId) }));
  useFriends.setState((s) => ({ invited: [...s.invited, userId] }));
  try {
    const room = await ask('friend:invite', { userId });
    useRooms.setState({ room });
    setTimeout(forget, 20_000);
    go('room');
  } catch (error) {
    forget();
    toastError(error);
  }
}
