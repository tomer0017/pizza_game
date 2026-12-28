import { randomUUID } from 'node:crypto';
import type { Invite } from '@dough/shared';
import type { User } from './db/users.ts';
import type { Hub } from './hub.ts';
import { Refusal } from './refusal.ts';

const VALID_FOR = 120_000;

interface Open extends Invite {
  to: string;
  timer: NodeJS.Timeout;
}

/** Invitations live only as long as they are useful: two minutes, or until the room starts. */
export class Invites {
  private readonly open = new Map<string, Open>();
  private readonly hub: Hub;

  constructor(hub: Hub) {
    this.hub = hub;
  }

  send(from: Pick<User, 'id' | 'name' | 'avatar'>, to: string, code: string): void {
    for (const i of this.open.values()) {
      if (i.from.id !== from.id || i.to !== to) continue;
      if (i.code === code) throw new Refusal('already-invited');
      this.finish(i, 'expired');
    }
    const id = randomUUID();
    const invite: Open = {
      id,
      from: { id: from.id, name: from.name, avatar: from.avatar },
      code,
      expiresAt: Date.now() + VALID_FOR,
      to,
      timer: setTimeout(() => this.finish(invite, 'expired'), VALID_FOR).unref(),
    };
    this.open.set(id, invite);
    this.hub.send(to, 'friend:invited', this.public(invite));
  }

  /** Shows open invitations again after a reload. */
  resend(userId: string): void {
    for (const i of this.open.values()) if (i.to === userId) this.hub.send(userId, 'friend:invited', this.public(i));
  }

  decline(userId: string, id: string): void {
    const invite = this.open.get(id);
    if (invite?.to === userId) this.finish(invite, 'declined');
  }

  /** The invited player is in the room now, by whichever way. */
  joined(userId: string, code: string): void {
    for (const i of this.open.values()) if (i.to === userId && i.code === code) this.finish(i, 'accepted');
  }

  roomClosed(code: string): void {
    for (const i of this.open.values()) if (i.code === code) this.finish(i, 'room-closed');
  }

  /** Friendship ended or blocked: nothing stays on the screen. */
  drop(a: string, b: string): void {
    for (const i of this.open.values()) if ((i.from.id === a && i.to === b) || (i.from.id === b && i.to === a)) this.finish(i, 'expired');
  }

  private public({ id, from, code, expiresAt }: Open): Invite {
    return { id, from, code, expiresAt };
  }

  private finish(invite: Open, reason: 'expired' | 'declined' | 'accepted' | 'room-closed'): void {
    clearTimeout(invite.timer);
    this.open.delete(invite.id);
    this.hub.send(invite.to, 'friend:invite-closed', { id: invite.id, reason });
    if (reason === 'declined') this.hub.send(invite.from.id, 'friend:invite-closed', { id: invite.id, reason });
  }
}
