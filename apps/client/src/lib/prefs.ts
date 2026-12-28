import { DEFAULT_SETTINGS, locale, roomSettings, type Locale, type RoomSettings } from '@dough/shared';
import { create } from 'zustand';
import { recall, remember } from './storage.ts';

const deviceLocale = (): Locale => (navigator.languages.some((l) => /^(he|iw)\b/.test(l)) || !navigator.languages.some((l) => /^en\b/.test(l)) ? 'he' : 'en');
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

interface Prefs {
  locale: Locale;
  music: boolean;
  sounds: boolean;
  /** Null follows the setting of the device. */
  fewerAnimations: boolean | null;
  fullscreen: boolean;
  /** The last choices for a game against the computer and for a room. */
  solo: RoomSettings;
  room: RoomSettings;
  /** Hints that were shown once, or 'off'. */
  hints: string[] | 'off';
}

const initial: Prefs = {
  locale: deviceLocale(),
  music: true,
  sounds: true,
  fewerAnimations: null,
  fullscreen: true,
  solo: DEFAULT_SETTINGS,
  room: DEFAULT_SETTINGS,
  hints: [],
};

/** What another version of the game has saved may mean nothing to this one, and no game would start with it. */
const settings = (saved?: RoomSettings): RoomSettings => roomSettings.safeParse({ ...DEFAULT_SETTINGS, ...saved }).data ?? DEFAULT_SETTINGS;

export const usePrefs = create<Prefs>(() => {
  const saved = recall<Partial<Prefs>>('prefs', {});
  return { ...initial, ...saved, locale: locale.safeParse(saved.locale).data ?? initial.locale, solo: settings(saved.solo), room: settings(saved.room) };
});
usePrefs.subscribe((s) => remember('prefs', s));

export const setPrefs = (change: Partial<Prefs>): void => usePrefs.setState(change);
export const reducedMotion = (): boolean => usePrefs.getState().fewerAnimations ?? calm.matches;
export const useReducedMotion = (): boolean => usePrefs((s) => s.fewerAnimations) ?? calm.matches;
