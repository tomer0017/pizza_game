import { AVATARS, type AvatarId, type Me, type MeResponse, type ProfileUpdate } from '@dough/shared';
import { create } from 'zustand';
import { words } from '../i18n/index.ts';
import { api, ApiError } from './api.ts';
import { setPrefs, usePrefs } from './prefs.ts';
import { recall, remember } from './storage.ts';
import { toast, toastError } from './toast.ts';

interface Session {
  phase: 'starting' | 'ready' | 'offline';
  me: Me | null;
  signIn: MeResponse['signIn'];
  version: string;
}
export const useSession = create<Session>(() => ({ phase: 'starting', me: null, signIn: { google: false, email: false }, version: '' }));

/** What the next guest on this device will be called; only a suggestion, never a credential. */
interface Card {
  name: string;
  avatar: AvatarId;
}
export function lastCard(): Card {
  const known = recall<Card | null>('card', null);
  if (known) return known;
  // Somebody new gets a character at random and keeps it from the first look on.
  remember('card', newcomer);
  return newcomer;
}
const newcomer: Card = { name: '', avatar: AVATARS[Math.floor(Math.random() * AVATARS.length)]! };

const listeners = new Set<(me: Me | null) => void>();
/** Called when somebody else, or nobody, is signed in from now on. */
export const onIdentity = (listener: (me: Me | null) => void): void => void listeners.add(listener);

export function accept(answer: MeResponse): void {
  const before = useSession.getState().me;
  useSession.setState({ phase: 'ready', me: answer.user, signIn: answer.signIn, version: answer.version });
  if (answer.user) {
    remember('card', { name: answer.user.name, avatar: answer.user.avatar });
    if (before?.id !== answer.user.id && answer.user.locale !== usePrefs.getState().locale && !recall('prefs', null)) setPrefs({ locale: answer.user.locale });
  }
  if (before?.id !== answer.user?.id) for (const l of listeners) l(answer.user);
}

/** The first thing the app does: finds out who is here. */
export async function identify(): Promise<void> {
  try {
    accept(await api.me());
  } catch (error) {
    useSession.setState({ phase: 'offline' });
    if (!(error instanceof ApiError)) throw error;
  }
}

let coming: Promise<Me> | null = null;
/**
 * Makes sure there is a player. A new guest needs nothing but a tap; a name can be given or changed at any time.
 * Whoever taps twice is still one guest.
 */
export const ensurePlayer = (name?: string): Promise<Me> => (coming ??= arrive(name).finally(() => (coming = null)));

async function arrive(name?: string): Promise<Me> {
  const { me } = useSession.getState();
  const wanted = name?.trim();
  if (me) {
    if (wanted && wanted !== me.name) accept(await api.update({ name: wanted }));
    return useSession.getState().me!;
  }
  const card = lastCard();
  accept(await api.guest({ name: wanted || card.name || `${words().common.guest} ${100 + Math.floor(Math.random() * 900)}`, avatar: card.avatar, locale: usePrefs.getState().locale }));
  return useSession.getState().me!;
}

export async function updateMe(change: ProfileUpdate): Promise<boolean> {
  try {
    if (!useSession.getState().me) await ensurePlayer(change.name);
    accept(await api.update(change));
    return true;
  } catch (error) {
    toastError(error);
    return false;
  }
}

export async function logout(): Promise<void> {
  try {
    accept(await api.logout());
  } catch (error) {
    toastError(error);
  }
}

/** Handles the return from Google and the link from an email. Both leave no trace in the address bar. */
export async function finishSignIn(): Promise<void> {
  const { pathname, search, hash } = location;
  const params = new URLSearchParams(search);
  if (pathname === '/login' && hash.length > 20) {
    history.replaceState({}, '', '/');
    try {
      accept(await api.verifyLink(hash.slice(1)));
      toast(words().profile.signedIn, 'good');
    } catch (error) {
      toastError(error);
    }
  } else if (params.has('signed-in') || params.has('sign-in-failed')) {
    history.replaceState({}, '', '/');
    if (params.has('signed-in')) toast(words().profile.signedIn, 'good');
    else toast(words().profile.failed, 'bad');
  } else if (pathname === '/login') history.replaceState({}, '', '/');
}
