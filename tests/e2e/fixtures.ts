import { expect, test as base, type Browser, type BrowserContextOptions, type Locator, type Page } from '@playwright/test';
import type { GameState } from '@dough/game-engine';
import type { RoomSettings } from '@dough/shared';
import type { Wish } from './prepare.ts';

export { expect };

async function order<T = null>(path: string, body: object = {}): Promise<T> {
  const response = await fetch(`http://127.0.0.1:${process.env.E2E_PORT ?? 3499}${path}`, { method: 'POST', body: JSON.stringify(body) });
  if (!response.ok) throw new Error(await response.text());
  return (await response.json()) as T;
}

export interface Truth {
  gameId: string;
  status: string;
  seats: { id: string; name: string; bot: string | null }[];
  settings: RoomSettings;
  ingredients: string[];
  state: GameState;
}

/** A real server with a database of its own, driven from the outside. */
export class GameServer {
  readonly url: string;
  /** It takes orders from the tests. */
  readonly ours: boolean;
  private constructor(url: string, ours = true) {
    this.url = url;
    this.ours = ours;
  }
  static start = async (env: Record<string, string> = {}) => new GameServer((await order<{ url: string }>('/start', { env })).url);
  /** A server that runs somewhere else, such as the live one. Nothing but its pages can be used. */
  static at = (url: string) => new GameServer(url, false);
  stop = () => order('/stop', { url: this.url });
  restart = () => order('/restart', { url: this.url });
  truth = (code: string) => order<Truth>('/truth', { url: this.url, code });
  sql = <T>(sql: string, values: unknown[] = []) => order<T[]>('/sql', { url: this.url, sql, values });
  /** Puts the table of this player into a certain moment of a game. */
  prepare = async (player: Player, wish: Wish) => {
    await order('/prepare', { url: this.url, code: await player.code(), userId: await player.id(), wish });
    await player.calm();
  };
  mailLink = async (address: string) => `${this.url}/login#${(await order<{ token: string }>('/mail', { address })).token}`;
}

interface Setup extends BrowserContextOptions {
  /** Merged into the saved preferences before the first visit. */
  prefs?: Record<string, unknown>;
  path?: string;
}

/** Somebody with a browser of their own. */
export class Player {
  readonly name: string;
  readonly page: Page;
  readonly server: GameServer;
  /** Everything the console complained about. A test ends well only if this stays empty. */
  problems: string[] = [];
  /** Plays with a finger: the browser then makes a click out of a tap, which is not the same as a mouse. */
  private readonly touch: boolean;

  private constructor(name: string, page: Page, server: GameServer, touch: boolean) {
    this.name = name;
    this.page = page;
    this.server = server;
    this.touch = touch;
    page.on('console', (m) => m.type() === 'error' && this.problems.push(`${name}: ${m.text()} (${m.location().url})`));
    page.on('pageerror', (e) => {
      // Not an error: the size changed once more while the page was being laid out, and the observer hears of it one
      // frame later. It depends on the moment, so it made tests fail at random.
      if (/^ResizeObserver loop/.test(e.message)) return;
      // Errors of the browser itself come without a stack in Safari.
      this.problems.push(`${name}: ${e.stack || `${e.name}: ${e.message}`}`);
    });
  }

  static async enter(browser: Browser, server: GameServer, name: string, { prefs = {}, path = '/', ...options }: Setup = {}): Promise<Player> {
    const context = await browser.newContext({ baseURL: server.url, ...options });
    await context.addInitScript(
      (value) => {
        if (location.protocol !== 'about:' && !localStorage.getItem('dough.prefs')) localStorage.setItem('dough.prefs', JSON.stringify(value));
      },
      { music: false, fullscreen: false, hints: 'off', ...prefs },
    );
    const player = new Player(name, await context.newPage(), server, options.hasTouch ?? false);
    await player.page.goto(path);
    return player;
  }

  /** The same person opens another tab, or comes back later. */
  async again(path = '/'): Promise<Player> {
    const player = new Player(this.name, await this.page.context().newPage(), this.server, this.touch);
    await player.page.goto(path);
    return player;
  }

  async leaveBrowser(): Promise<void> {
    this.page.removeAllListeners('console');
    await this.page.context().close();
  }

  /** Complaints that belong to what a test does on purpose, such as a cut connection. */
  forgive(pattern: RegExp): void {
    this.problems = this.problems.filter((p) => !pattern.test(p));
  }

  // ------------------------------------------------------------- finding things

  button = (name: string | RegExp, exact = typeof name === 'string') => this.page.getByRole('button', { name, exact });
  dialog = (name?: string | RegExp) => this.page.getByRole('dialog', name === undefined ? {} : { name });
  get table(): Locator {
    return this.page.locator('.table');
  }
  get primary(): Locator {
    return this.page.locator('[data-at="primary"]');
  }
  at = (place: string) => this.page.locator(`[data-at="${place}"]`);

  /** Closes the window on top. */
  close = () => this.page.locator('.modal-close').last().click();

  // ------------------------------------------------------------- who and where

  async me(): Promise<{ id: string; name: string; username: string; guest: boolean; email: string | null } | null> {
    return ((await (await this.page.request.get('/api/me')).json()) as { user: never }).user;
  }
  private known: string | null = null;
  id = async () => (this.known ??= (await this.me())!.id);
  async code(): Promise<string> {
    // Asked again each time: whoever loses the session becomes somebody else.
    return (await order<{ code: string }>('/room-of', { url: this.server.url, userId: (await this.me())!.id })).code;
  }

  async openProfile(): Promise<Locator> {
    await this.button('פרופיל').click();
    return this.dialog('הפרופיל שלי');
  }

  // ------------------------------------------------------------- rooms

  async choose(group: string, option: string): Promise<void> {
    await this.page.getByRole('radiogroup', { name: group }).getByRole('radio', { name: option, exact: true }).click();
  }
  async turn(label: string, on: boolean): Promise<void> {
    const knob = this.page.getByRole('switch', { name: label });
    if ((await knob.getAttribute('aria-checked')) !== String(on)) await knob.click();
    await expect(knob).toHaveAttribute('aria-checked', String(on));
  }

  /** Starts a game against the computer with the button on the home screen. */
  async playNow(): Promise<void> {
    await this.button('שחק עכשיו').click();
    await expect(this.table).toBeVisible();
    await this.calm();
  }

  /** Opens a room through the screens and returns its code. */
  async createRoom({ seats = 4, edition = 'רגילה', timer = 'ללא', trading = true, bots = true, scores = false }: { seats?: number; edition?: string; timer?: string; trading?: boolean; bots?: boolean; scores?: boolean } = {}): Promise<string> {
    await this.button('צור חדר').click();
    await this.choose('שחקנים', String(seats));
    await this.choose('גרסה', edition);
    await this.choose('זמן לתור', timer);
    await this.turn('מחשב במקומות פנויים', bots);
    await this.turn('מסחר', trading);
    await this.turn('ניקוד יריבים גלוי', scores);
    const name = this.page.getByLabel('השם שלך');
    if (await name.isVisible()) await name.fill(this.name);
    await this.button('פתיחת החדר').click();
    const shown = this.page.locator('.lobby-code b');
    await expect(shown).toHaveText(/^\d{6}$/);
    return (await shown.textContent())!;
  }

  /** Types the code on the keypad of the screen, like somebody who hears it on the phone. */
  async joinByCode(code: string): Promise<void> {
    await this.button('הצטרף לחדר').click();
    const name = this.page.getByLabel('השם שלך');
    const isNew = await name.isVisible();
    if (isNew) await name.fill(this.name);
    for (const digit of code) await this.page.locator('.keypad').getByRole('button', { name: digit, exact: true }).click();
    // Whoever is known already goes in with the last digit.
    if (isNew) await this.button('כניסה').click();
    await expect(this.page.locator('.lobby-code b')).toHaveText(code);
  }

  /** Tries a code that does not work and reads why. Goes back to the home screen afterwards. */
  async joinByCodeFails(code: string, why: string): Promise<void> {
    await this.button('הצטרף לחדר').click();
    const name = this.page.getByLabel('השם שלך');
    const isNew = await name.isVisible();
    if (isNew) await name.fill(this.name);
    for (const digit of code) await this.page.locator('.keypad').getByRole('button', { name: digit, exact: true }).click();
    if (isNew) await this.button('כניסה').click();
    await expect(this.page.locator('.toast').filter({ hasText: why })).toBeVisible();
    await this.button('חזרה').click();
  }

  // ------------------------------------------------------------- the table

  private still = () => this.page.waitForFunction(() => document.querySelector('.table:not(.intro)') && !document.querySelector('.spot, .banner, .kitchen, .fx:not(.drag-ghost)'));
  /** Waits until the opening and all animations are over, and the first turn has begun. */
  async calm(): Promise<void> {
    await this.still();
    const setup = this.page.locator('.modal.setup');
    if (!(await setup.isVisible())) return;
    if (this.server.ours) await order('/deal', { url: this.server.url, code: await this.code() });
    else await this.play(async () => !(await setup.isVisible()));
    await expect(setup).toHaveCount(0);
    await this.still();
  }

  /** Pictures that should be on the screen and are not. */
  missing(): Promise<string[]> {
    return this.page.evaluate(() => {
      const pictures = [...document.images].filter((i) => i.getAttribute('src') && !(i.complete && i.naturalWidth)).map((i) => i.src);
      // A pizza is drawn from several pictures. In its middle there is always something.
      const pizzas = [...document.querySelectorAll<HTMLCanvasElement>('.order canvas.pizza')].filter((c) => !c.getContext('2d')!.getImageData(c.width / 2, c.height / 2, 1, 1).data[3]);
      return [...pictures, ...pizzas.map(() => 'a pizza')];
    });
  }

  /** What this screen shows of everybody's things: stock, supplier numbers, coins and cards. */
  shown(): Promise<Record<string, string>> {
    return this.page.evaluate(() => {
      const places: Record<string, string> = {};
      for (const node of document.querySelectorAll<HTMLElement>('.table > .tray [data-at]')) {
        const at = node.dataset.at!;
        if (/\/(stock\/\w+|coins|score)$/.test(at)) places[at] = node.querySelector('.count')?.textContent ?? '';
        if (/\/cards$/.test(at)) places[at] = node.querySelector('.count')?.textContent ?? '0';
        if (/\/stock\//.test(at)) places[`${at}#`] = [...node.querySelectorAll('.numbers em:not(.nobody)')].map((n) => n.textContent).join();
      }
      return places;
    });
  }

  /** Does the next sensible thing, like somebody who follows the big button and buys what they can afford. */
  async step(): Promise<boolean> {
    const next = await this.page.evaluate(() => {
      const ready = (selector: string) => {
        const node = document.querySelector<HTMLButtonElement>(selector);
        return node && !node.disabled ? selector : null;
      };
      const memory = window as unknown as { shopped?: string };
      const now = document.querySelector('.total')?.textContent ?? '';
      if (document.querySelector('.finish, .spot')) return null;
      if (document.querySelector('.modal.setup')) return ready('.setup-open button:not(:disabled)') ?? ready('.setup-pile button:not(:disabled)') ?? ready('.setup-supplier:not(:disabled)');
      if (document.querySelector('.modal.offer')) return ready('.modal.offer .btn-green');
      if (document.querySelector('.modal.seven')) return ready('.modal.seven .pick-item.wanted:not(:disabled)') ?? ready('.modal.seven .pick-item:not(:disabled)');
      if (document.querySelector('.modal.choose')) return ready('.modal.choose .choose-side');
      if (document.querySelector('.modal.shop')) return ready('.modal.shop .wide') ?? ready('.modal.shop .modal-close');
      if (document.querySelector('.modal.bank')) return ready('.modal.bank .deal .btn') ?? ready('.modal.bank .modal-close');
      if (ready('.c-main')) return '.c-main';
      if (!ready('.c-end')) return null;
      if (memory.shopped !== now) {
        if (ready('[data-at=exchange]') && document.querySelector('.my-order .miss')) return '[data-at=exchange]';
        memory.shopped = now;
        if (ready('[data-at=shop]')) return '[data-at=shop]';
      }
      return '.c-end';
    });
    if (!next) return false;
    // The table may move on between looking and pressing; then the next look decides again.
    const button = this.page.locator(next).first();
    await (this.touch ? button.tap({ timeout: 1500 }) : button.click({ timeout: 1500 })).catch(() => {});
    return true;
  }

  /** Plays until something is true. */
  async play(until: () => Promise<boolean>): Promise<void> {
    while (!(await until())) if (!(await this.step())) await this.page.waitForTimeout(40);
  }
  isOver = () => this.page.locator('.finish').isVisible();
  isMyTurn = () => this.primary.evaluate((n) => n.closest('.controls')!.getAttribute('data-kind') !== 'wait');
}

/**
 * Whose turn it is, once their screen says so as well. The server is asked first: a screen may still be showing the end
 * of the turn before. While it is the turn of a computer player, this waits.
 */
export async function activeOf(players: Player[]): Promise<Player> {
  const [first] = players as [Player, ...Player[]];
  const code = await first.code();
  for (;;) {
    const { state } = await first.server.truth(code);
    const id = state.players[state.turn.player]!.id;
    for (const p of players) if ((await p.id()) === id && (await p.isMyTurn())) return p;
    await first.page.waitForTimeout(40);
  }
}

/** Every screen shows exactly what the server knows, as far as it may be known. */
export async function expectSameTable(server: GameServer, code: string, players: Player[]): Promise<void> {
  await expect
    .poll(
      async () => {
        const { state, settings, ingredients } = await server.truth(code);
        const differences: string[] = [];
        for (const p of players) {
          const [shown, id] = [await p.shown(), await p.id()];
          const wanted: Record<string, string> = {};
          for (const x of state.players) {
            wanted[`${x.id}/coins`] = String(x.coins);
            wanted[`${x.id}/cards`] = String(x.hand.length);
            if (settings.showScores || x.id === id) wanted[`${x.id}/score`] = String(x.served.length);
            for (const i of ingredients as (keyof typeof x.stock)[]) {
              wanted[`${x.id}/stock/${i}`] = String(x.stock[i] ?? 0);
              wanted[`${x.id}/stock/${i}#`] = (x.suppliers[i] ?? []).join();
            }
          }
          for (const key of new Set([...Object.keys(wanted), ...Object.keys(shown)])) if (wanted[key] !== shown[key]) differences.push(`${p.name} sees ${key} = ${shown[key]}, but it is ${wanted[key]}`);
        }
        return differences;
      },
      { timeout: 12_000, intervals: [50, 100, 200] },
    )
    .toEqual([]);
}

/** People at one table who came through the screens: the first opens the room, the others type its code. */
export async function gather(enter: Enter, names: string[], room: Parameters<Player['createRoom']>[0] = {}): Promise<{ players: Player[]; code: string }> {
  const players = await Promise.all(names.map((name) => enter(name)));
  const [host, ...others] = players as [Player, ...Player[]];
  const code = await host.createRoom({ seats: names.length < 2 ? 2 : names.length, bots: false, ...room });
  await Promise.all(others.map((p) => p.joinByCode(code)));
  await expect(host.page.locator('.lobby-seat:not(.vacant)')).toHaveCount(names.length);
  await host.button('התחלת משחק').click();
  await Promise.all(players.map((p) => p.calm()));
  return { players, code };
}

/** Two people become friends through the screens: one asks by username, the other agrees. Both lists stay open. */
export async function befriend(a: Player, b: Player): Promise<void> {
  // Everybody needs a name before others can find them.
  for (const p of [a, b]) {
    const profile = await p.openProfile();
    await profile.getByLabel('שם במשחק').fill(p.name);
    await profile.getByLabel('שם במשחק').press('Enter');
    await expect.poll(async () => (await p.me())?.name).toBe(p.name);
    await p.close();
  }
  await a.button(/^חברים/).click();
  await a.page.getByLabel('הוספת חבר').fill((await b.me())!.username);
  await a.button('שליחת בקשה').click();
  // The request arrives without a reload.
  await b.button('חברים (1)').click();
  await b.dialog('חברים').locator('.friend', { hasText: a.name }).getByRole('button', { name: 'אישור' }).click();
  for (const [p, q] of [[a, b], [b, a]] as const) await expect(p.dialog('חברים').locator('.friend', { hasText: q.name })).toContainText('מחובר');
}

export type Enter = (name: string, setup?: Setup & { browser?: Browser; server?: GameServer }) => Promise<Player>;

export const test = base.extend<{ enter: Enter }, { speed: number; server: GameServer }>({
  /** How much faster than in reality the computer players and the clocks are. */
  speed: [1, { option: true, scope: 'worker' }],
  server: [
    async ({ speed }, use) => {
      const server = await GameServer.start({ GAME_SPEED: String(speed) });
      await use(server);
      await server.stop();
    },
    { scope: 'worker' },
  ],
  enter: async ({ browser, server, contextOptions }, use, test) => {
    const players: Player[] = [];
    await use(async (name, { browser: other, server: elsewhere, ...setup } = {}) => {
      const player = await Player.enter(other ?? browser, elsewhere ?? server, name, { ...contextOptions, ...setup });
      players.push(player);
      return player;
    });
    // Of a test that has failed the runner takes a picture, with a style that our content policy refuses in Safari.
    if (test.errors.length) for (const p of players) p.forgive(/Refused to apply a stylesheet/);
    const problems = players.flatMap((p) => p.problems);
    await Promise.all(players.map((p) => p.leaveBrowser().catch(() => {})));
    expect(problems, 'the browser console stays clean').toEqual([]);
  },
});
