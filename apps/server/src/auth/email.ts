import { createHash, randomBytes } from 'node:crypto';
import nodemailer, { type Transporter } from 'nodemailer';
import type { Locale } from '@dough/shared';
import type { Db } from '../db/pool.ts';

const LINK_MINUTES = 15;
const LINKS_PER_ADDRESS = 3;
const hash = (token: string) => createHash('sha256').update(token).digest();

const TEXT = {
  he: {
    subject: 'קישור הכניסה שלך ל־Dough District',
    intro: 'לחיצה על הכפתור תכניס אותך למשחק.',
    button: 'כניסה למשחק',
    note: `הקישור תקף ל־${LINK_MINUTES} דקות ולשימוש אחד. אם לא ביקשת להיכנס, אפשר להתעלם מההודעה.`,
  },
  en: {
    subject: 'Your sign-in link for Dough District',
    intro: 'Press the button to sign in to the game.',
    button: 'Sign in',
    note: `The link works once, for ${LINK_MINUTES} minutes. If you did not ask for it, you can ignore this message.`,
  },
} as const;

/** Sign-in without a password: a link that works once, sent to the address that is being proven. */
export class EmailSignIn {
  private readonly transport: Transporter;
  private readonly from: string;
  private readonly publicUrl: string;
  private readonly db: Db;

  constructor(db: Db, mail: { url: string; from: string }, publicUrl: string) {
    this.db = db;
    this.transport = nodemailer.createTransport(mail.url);
    this.from = mail.from;
    this.publicUrl = publicUrl;
  }

  /** Returns false, and sends nothing, when this address already got several links a moment ago. */
  async send(email: string, locale: Locale, askedBy: string | null): Promise<boolean> {
    const token = randomBytes(32).toString('base64url');
    const { rowCount } = await this.db.query(
      `insert into magic_links (token_hash, email, expires_at, user_id)
       select $1, $2, now() + make_interval(mins => $3), $5::uuid
        where (select count(*) from magic_links where email = $2 and created_at > now() - make_interval(mins => $3)) < $4`,
      [hash(token), email, LINK_MINUTES, LINKS_PER_ADDRESS, askedBy],
    );
    if (!rowCount) return false;
    // After the # the token stays in the browser: it reaches no server log and no Referer header. The page sends it
    // with a POST, so mail programs that open every link do not use it up.
    const link = `${this.publicUrl}/login#${token}`;
    const t = TEXT[locale];
    const dir = locale === 'he' ? 'rtl' : 'ltr';
    await this.transport.sendMail({
      from: this.from,
      to: email,
      subject: t.subject,
      text: `${t.intro}\n\n${link}\n\n${t.note}\n`,
      html: `<div dir="${dir}" style="font-family:Arial,sans-serif;font-size:17px;color:#2b1a10;max-width:480px;margin:auto;padding:24px">
<h1 style="color:#1f5236;font-size:26px">Dough District</h1><p>${t.intro}</p>
<p><a href="${link}" style="display:inline-block;background:#23693f;color:#fff;text-decoration:none;font-weight:bold;padding:14px 28px;border-radius:14px">${t.button}</a></p>
<p style="font-size:14px;color:#6d5a4a">${t.note}</p></div>`,
    });
    return true;
  }

  /** The address behind a link, and who asked for it. A link works once. */
  async redeem(token: string): Promise<{ email: string; askedBy: string | null } | null> {
    const { rows } = await this.db.query<{ email: string; askedBy: string | null }>('delete from magic_links where token_hash = $1 and expires_at > now() returning email, user_id as "askedBy"', [hash(token)]);
    return rows[0] ?? null;
  }
}
