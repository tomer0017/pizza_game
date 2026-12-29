import { z } from 'zod';

export const AVATARS = ['marco', 'sofia', 'luca', 'elena', 'gina', 'dario', 'rosa', 'beppe', 'nina', 'amir', 'isabella', 'enzo'] as const;
export type AvatarId = (typeof AVATARS)[number];

/** Who the computer players are. The avatar and the name belong together. */
export const BOT_NAMES: Record<AvatarId, { he: string; en: string }> = {
  marco: { he: 'מרקו', en: 'Marco' },
  sofia: { he: 'סופיה', en: 'Sofia' },
  luca: { he: 'לוקה', en: 'Luca' },
  elena: { he: 'אלנה', en: 'Elena' },
  gina: { he: 'ג׳ינה', en: 'Gina' },
  dario: { he: 'דריו', en: 'Dario' },
  rosa: { he: 'רוזה', en: 'Rosa' },
  beppe: { he: 'בפה', en: 'Beppe' },
  nina: { he: 'נינה', en: 'Nina' },
  amir: { he: 'אמיר', en: 'Amir' },
  isabella: { he: 'איזבלה', en: 'Isabella' },
  enzo: { he: 'אנזו', en: 'Enzo' },
};

/** Letters of any language, digits, spaces and a little punctuation. No control or direction characters. */
const NAME = /^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} .'’׳״"-]*$/u;
export const playerName = z
  .string()
  .transform((s) => s.normalize('NFC').replace(/\s+/gu, ' ').trim())
  .pipe(z.string().min(1).max(16).regex(NAME));

/** The public handle by which friends find each other. */
export const username = z
  .string()
  .transform((s) => s.normalize('NFC').trim().toLowerCase())
  .pipe(z.string().min(3).max(20).regex(/^[\p{Ll}\p{Lo}\p{N}][\p{Ll}\p{Lo}\p{N}._-]*$/u));

export const avatar = z.enum(AVATARS);
export const locale = z.enum(['he', 'en']);
export type Locale = z.infer<typeof locale>;
export const email = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email().max(200));

export const guestRequest = z.strictObject({ name: playerName, avatar, locale });
export const profileUpdate = z.strictObject({ name: playerName, avatar, username, locale }).partial();
export type ProfileUpdate = z.input<typeof profileUpdate>;
export const emailLoginRequest = z.strictObject({ email, locale });
export const emailVerifyRequest = z.strictObject({ token: z.string().regex(/^[\w-]{40,60}$/) });
/** A username, or the exact email address of a friend. */
export const friendRequest = z.strictObject({ query: z.string().trim().min(3).max(200) });
export const userId = z.uuid();

/** The signed-in player, as only they see themselves. */
export interface Me {
  id: string;
  name: string;
  avatar: AvatarId;
  username: string;
  locale: Locale;
  guest: boolean;
  email: string | null;
  games: number;
  wins: number;
}

export interface MeResponse {
  user: Me | null;
  /** Only ways to sign in that are really configured on this server. */
  signIn: { google: boolean; email: boolean };
  version: string;
}

export type FriendStatus = 'online' | 'playing' | 'offline';
/** What a friend may see. There is no email address in here, ever. */
export interface Friend {
  id: string;
  name: string;
  username: string;
  avatar: AvatarId;
  status: FriendStatus;
}
export interface FriendsResponse {
  friends: Friend[];
  incoming: Friend[];
  outgoing: Friend[];
  blocked: Friend[];
}
