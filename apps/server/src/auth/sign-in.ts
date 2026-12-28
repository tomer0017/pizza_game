import type { AvatarId, Locale } from '@dough/shared';
import { transaction, type Db } from '../db/pool.ts';
import { addIdentity, createUser, findIdentity, findUser, findUserByEmail, registerUser, type User } from '../db/users.ts';

export interface Proof {
  provider: 'google' | 'email';
  /** The permanent id of the account at the provider. */
  subject: string;
  /** An address the provider has verified, or null. */
  email: string | null;
  name?: string;
}

/**
 * Finds the player behind a proven identity.
 *  - Known identity, or a known verified address: that account. Whoever was playing as a guest switches to it.
 *  - New identity while playing as a guest: the guest becomes the registered account and keeps everything.
 *  - New identity without a guest: a new account.
 */
export async function signIn(db: Db, proof: Proof, current: User | null, fallback: { name: string; avatar: AvatarId; locale: Locale }): Promise<User> {
  return transaction(db, async (tx) => {
    const known = await findIdentity(tx, proof.provider, proof.subject);
    if (known) return (await findUser(tx, known))!;
    const sameEmail = proof.email ? await findUserByEmail(tx, proof.email) : null;
    let user: User;
    if (sameEmail) user = sameEmail;
    else if (current?.guest) user = await registerUser(tx, current.id, proof.email);
    // Somebody who is already signed in adds a second way to sign in, but keeps the first address.
    else if (current) user = current.email ? current : await registerUser(tx, current.id, proof.email);
    else user = await createUser(tx, { name: proof.name ?? fallback.name, avatar: fallback.avatar, locale: fallback.locale, email: proof.email, guest: false });
    await addIdentity(tx, proof.provider, proof.subject, user.id);
    return user.guest ? registerUser(tx, user.id, proof.email) : user;
  });
}
