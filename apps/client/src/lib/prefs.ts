import { DEFAULT_SETTINGS, type Locale, type RoomSettings } from '@dough/shared';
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

export const usePrefs = create<Prefs>(() => {
  const saved = recall<Partial<Prefs>>('prefs', {});
  return { ...initial, ...saved, solo: { ...DEFAULT_SETTINGS, ...saved.solo }, room: { ...DEFAULT_SETTINGS, ...saved.room } };
});
usePrefs.subscribe((s) => remember('prefs', s));

export const setPrefs = (change: Partial<Prefs>): void => usePrefs.setState(change);
export const reducedMotion = (): boolean => usePrefs.getState().fewerAnimations ?? calm.matches;
export const useReducedMotion = (): boolean => usePrefs((s) => s.fewerAnimations) ?? calm.matches;
