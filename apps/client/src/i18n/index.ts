import type { Locale } from '@dough/shared';
import { usePrefs } from '../lib/prefs.ts';
import { en } from './en.ts';
import { he, type Dictionary } from './he.ts';

const dictionaries: Record<Locale, Dictionary> = { he, en };
export const words = (locale: Locale = usePrefs.getState().locale): Dictionary => dictionaries[locale];
/** The texts of the chosen language. Components that use it are drawn again when the language changes. */
export const useWords = (): Dictionary => dictionaries[usePrefs((s) => s.locale)];
export const errorText = (code: string): string => (words().errors as Record<string, string>)[code] ?? words().errors['server-error'];
export type { Dictionary };
