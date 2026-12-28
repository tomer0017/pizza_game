import { randomUUID } from 'node:crypto';
import { expect, test, type Player } from './fixtures.ts';

const address = () => `${randomUUID().slice(0, 8)}@example.com`;
const openProfile = async (p: Player) => {
  await p.button('פרופיל').click();
  return p.dialog('הפרופיל שלי');
};

test.describe('a guest', () => {
  test('is known again after a reload, in another tab and on the next day', async ({ enter }) => {
    const p = await enter('אורחת');
    const profile = await openProfile(p);
    await profile.getByLabel('שם במשחק').fill('השפית נועה');
    await profile.getByLabel('שם במשחק').press('Enter');
    await expect(p.page.locator('.toast')).toHaveText('נשמר');
    await profile.getByRole('radio', { name: 'דמות 5' }).click();
    await expect(profile.getByRole('radio', { name: 'דמות 5' })).toHaveAttribute('aria-checked', 'true');
    const me = await p.me();
    expect(me).toMatchObject({ name: 'השפית נועה', guest: true });
    const tab = await p.again();
    await expect(tab.page.locator('.me-chip')).toContainText('השפית נועה');
    expect(await tab.me()).toEqual(me);
    // Nothing that opens the account lies where scripts can read it.
    const stored = await p.page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage, cookie: document.cookie }));
    const [cookie] = (await p.page.context().cookies()).filter((c) => /dough/.test(c.name));
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Lax' });
    expect(cookie!.expires - Date.now() / 1000).toBeGreaterThan(89 * 86_400);
    expect(stored).not.toContain(cookie!.value);
    expect(stored).not.toMatch(/token|secret|session/i);
  });

  test('whose session has ended simply plays on as somebody new', async ({ enter }) => {
    const p = await enter('נשכח');
    await p.playNow();
    const id = await p.id();
    await p.server.sql('delete from sessions where user_id = $1', [id]);
    await p.page.goto('/');
    await expect(p.button('שחק עכשיו')).toBeVisible();
    await p.playNow();
    expect((await p.me())!.id).not.toBe(id);
  });
});

test.describe('an account', () => {
  test('with Google keeps the guest profile and opens it on another device', async ({ enter }) => {
    const [mail, p] = [address(), await enter('גוגל')];
    await p.playNow();
    const guest = (await p.me())!;
    await p.page.goto('/');
    await (await openProfile(p)).getByRole('link', { name: 'כניסה עם Google' }).click();
    await p.page.getByLabel('Name').fill('Google Name');
    await p.page.getByLabel('Email').fill(mail);
    await p.button('Continue').click();
    await expect(p.page.locator('.toast')).toHaveText('נכנסת בהצלחה!');
    expect(new URL(p.page.url()).search).toBe('');
    expect(await p.me()).toMatchObject({ id: guest.id, name: guest.name, guest: false, email: mail });
    // The running game is still there.
    await expect(p.button('חזרה למשחק')).toBeVisible();
    await expect(await openProfile(p)).toContainText(mail);

    const other = await enter('טלפון אחר');
    await (await openProfile(other)).getByRole('link', { name: 'כניסה עם Google' }).click();
    await other.page.getByLabel('Email').fill(mail);
    await other.button('Continue').click();
    await expect(other.page.locator('.toast')).toHaveText('נכנסת בהצלחה!');
    expect((await other.me())!.id).toBe(guest.id);

    await (await openProfile(other)).getByRole('button', { name: 'יציאה מהחשבון' }).click();
    await other.dialog().getByRole('button', { name: 'יציאה מהחשבון' }).click();
    await expect(other.dialog()).toHaveCount(0);
    await expect.poll(async () => other.me()).toBe(null);
    // Leaving on one device does not end the session on the other.
    expect((await p.me())!.id).toBe(guest.id);
  });

  test('is not opened when somebody changes their mind at Google', async ({ enter }) => {
    const p = await enter('מתחרטת');
    await (await openProfile(p)).getByRole('link', { name: 'כניסה עם Google' }).click();
    await p.button('Cancel').click();
    await expect(p.page.locator('.toast')).toHaveText('הכניסה לא הצליחה. אפשר לנסות שוב.');
    await expect(p.button('שחק עכשיו')).toBeVisible();
  });

  test('with a link in an email, which works once', async ({ enter }) => {
    const [mail, p] = [address(), await enter('אימייל')];
    const profile = await openProfile(p);
    await profile.getByLabel('האימייל שלך').fill(mail);
    await profile.getByRole('button', { name: 'שליחת קישור' }).click();
    await expect(profile).toContainText('שלחנו קישור כניסה');
    const link = await p.server.mailLink(mail);
    await p.page.goto(link);
    await expect(p.page.locator('.toast')).toHaveText('נכנסת בהצלחה!');
    expect(p.page.url()).toBe(`${p.server.url}/`);
    expect(await p.me()).toMatchObject({ guest: false, email: mail });
    const thief = await enter('מאוחר מדי', { path: new URL(link).pathname + new URL(link).hash });
    await expect(thief.page.locator('.toast')).toHaveText('הקישור כבר לא בתוקף. אפשר לבקש חדש.');
    expect(await thief.me()).toBe(null);
    thief.forgive(/status of 4\d\d/);
  });
});

test.describe('friends', () => {
  const meet = async (enter: Parameters<Parameters<typeof test>[2]>[0]['enter'], names: [string, string]): Promise<[Player, Player]> => {
    const [a, b] = await Promise.all(names.map((name) => enter(name))) as [Player, Player];
    // Everybody needs a name before others can find them.
    for (const p of [a, b]) {
      const profile = await openProfile(p);
      await profile.getByLabel('שם במשחק').fill(p.name);
      await profile.getByLabel('שם במשחק').press('Enter');
      await expect.poll(async () => (await p.me())?.name).toBe(p.name);
      await p.button('סגירה').click();
    }
    await a.button(/^חברים/).click();
    await a.page.getByLabel('הוספת חבר').fill((await b.me())!.username);
    await a.button('שליחת בקשה').click();
    // The request arrives without a reload.
    await b.button('חברים (1)').click();
    await b.dialog('חברים').locator('.friend', { hasText: a.name }).getByRole('button', { name: 'אישור' }).click();
    for (const [p, q] of [[a, b], [b, a]] as const) await expect(p.dialog('חברים').locator('.friend', { hasText: q.name })).toContainText('מחובר');
    return [a, b];
  };

  test('invite each other into a game with two taps', async ({ enter }) => {
    const [tomer, daniel] = await meet(enter, ['תומר', 'דניאל']);
    await daniel.button('סגירה').click();
    await tomer.button('הזמן למשחק').click();
    const code = (await tomer.page.locator('.lobby-code b').textContent())!;
    const invite = daniel.page.getByRole('alertdialog', { name: 'הזמנה למשחק מתומר' });
    await invite.getByRole('button', { name: 'הצטרף' }).click();
    await expect(daniel.page.locator('.lobby-code b')).toHaveText(code);
    await expect(tomer.page.locator('.lobby-seats')).toContainText('דניאל');
    await tomer.button('התחלת משחק').click();
    await Promise.all([tomer.calm(), daniel.calm()]);
    // Friends see that somebody is busy.
    const tab = await tomer.again();
    await tab.button(/^חברים/).click();
    await expect(tab.dialog('חברים').locator('.friend', { hasText: 'דניאל' })).toContainText('במשחק');
    await expect(tab.button('הזמן למשחק')).toHaveCount(0);
  });

  test('can say no, go offline and be blocked', async ({ enter }) => {
    const [a, b] = await meet(enter, ['מזמינה', 'עסוק']);
    await b.button('סגירה').click();
    await a.button('הזמן למשחק').click();
    await b.page.getByRole('alertdialog').getByRole('button', { name: 'לא עכשיו' }).click();
    await expect(a.page.locator('.toast').filter({ hasText: 'ההזמנה נדחתה.' })).toBeVisible();
    await expect(b.page.getByRole('alertdialog')).toHaveCount(0);
    await a.button('הזמנת חברים').click();
    const row = a.dialog('חברים').locator('.friend', { hasText: 'עסוק' });
    await b.page.goto('about:blank');
    await expect(row).toContainText('לא מחובר');
    await row.getByRole('button', { name: /הסרה \/ חסימה/ }).click();
    await row.getByRole('button', { name: 'חסימה', exact: true }).click();
    await expect(row).toContainText('חסומים');
    await b.page.goto('/');
    await b.button(/^חברים/).click();
    await expect(b.dialog('חברים').locator('.friend')).toHaveCount(0);
  });
});
