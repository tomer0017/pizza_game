import { create } from 'zustand';

/** The part of the window that the game may use, in CSS pixels. */
export interface Viewport {
  width: number;
  height: number;
  /** Space taken by a notch, rounded corners or the home indicator. */
  top: number;
  right: number;
  bottom: number;
  left: number;
  touch: boolean;
}

const probe = document.createElement('div');
probe.className = 'safe-probe';
const coarse = window.matchMedia('(pointer: coarse)');
/** A phone or tablet. With a mouse, a pen or an old browser it may say that its pointer is a fine one, so its name counts too. */
const handheld = (): boolean => coarse.matches || /Android|iPhone|iPad|iPod/.test(navigator.userAgent);

function measure(): Viewport {
  const style = probe.isConnected ? getComputedStyle(probe) : null;
  const inset = (side: 'top' | 'right' | 'bottom' | 'left') => Number.parseFloat(style?.getPropertyValue(`padding-${side}`) ?? '') || 0;
  return {
    width: document.documentElement.clientWidth || window.innerWidth,
    height: window.innerHeight,
    top: inset('top'), right: inset('right'), bottom: inset('bottom'), left: inset('left'),
    touch: handheld(),
  };
}

export const useViewport = create<Viewport>(() => measure());

function take(next: Viewport): void {
  // The unit of the menus comes first: whatever is drawn for the new size may be measured at once.
  const unit = Math.min((next.width - next.left - next.right) / 760, (next.height - next.top - next.bottom) / 372, 1.75);
  document.documentElement.style.setProperty('--m', `${unit}px`);
  useViewport.setState(next);
}
/** Somebody writes with the keyboard of the device. */
const writing = (): boolean => handheld() && document.activeElement instanceof HTMLInputElement;
const update = () => {
  const next = measure();
  const now = useViewport.getState();
  // In some browsers the keyboard makes the page lower. That is no reason to draw everything smaller for a moment.
  if (writing() && next.width === now.width && next.height < now.height) return;
  if ((Object.keys(next) as (keyof Viewport)[]).some((k) => next[k] !== now[k])) take(next);
};

/** How far the page is moved up at the moment. */
let lift = 0;
/**
 * The keyboard of a phone held sideways covers more than half of the page, or takes that much away from it.
 * The page keeps its size and moves until the field that is written in stands in the middle of the rest.
 */
function keepFieldInSight(): void {
  const view = window.visualViewport;
  const root = document.getElementById('root')!;
  const { height } = useViewport.getState();
  const move = (by: number, lower = false) => {
    lift = by;
    // A moved page is the frame of everything that is fixed in it, so windows keep their size and move along.
    root.style.translate = lower || by ? `0 ${-by}px` : '';
    root.style.height = lower ? `${height}px` : '';
    root.style.setProperty('--lift', `${by}px`);
  };
  if (!view || !writing() || view.scale > 1.02) {
    update();
    move(0);
    root.scrollTop = document.body.scrollTop = 0;
    return;
  }
  const lower = window.innerHeight < height;
  move(lift, lower);
  const field = document.activeElement!.getBoundingClientRect();
  const top = field.top + lift - view.offsetTop;
  // If there is not even room for the field, its upper edge counts.
  move(top >= 0 && top + field.height <= view.height ? 0 : Math.round(top - Math.max(6, (view.height - field.height) / 2)), lower);
}

let timer = 0;
/** Android closes a keyboard again when the page moves while it is still coming up, so this waits for the last event. */
const lookForField = (ms = 150): void => {
  clearTimeout(timer);
  timer = window.setTimeout(keepFieldInSight, ms);
};

export function watchViewport(): void {
  document.body.append(probe);
  take(measure());
  // The probe covers the page, so it notices a new size in the same moment as the page. Browsers report it later.
  new ResizeObserver(update).observe(probe);
  window.addEventListener('resize', update);
  window.addEventListener('orientationchange', () => {
    update();
    // iOS reports the old size for a moment after a turn.
    for (const ms of [100, 300, 700]) setTimeout(update, ms);
  });
  coarse.addEventListener('change', update);
  window.visualViewport?.addEventListener('resize', () => lookForField());
  window.visualViewport?.addEventListener('scroll', () => lookForField());
  // Some browsers scroll what cannot be scrolled by hand.
  document.addEventListener('scroll', () => writing() && lookForField(), true);
  document.addEventListener('focusin', () => lookForField());
  // A tap on a button takes the focus from the field first. The button must not move away below the finger.
  document.addEventListener('focusout', () => lookForField(400));
}

/** A phone or tablet held upright. A narrow desktop window counts too; the table simply does not fit in there. */
export const isPortrait = (v: Viewport): boolean => v.height > v.width * 1.05;

/** iPhones cannot do it, an installed app already has the whole screen, and on a desktop it is the player's business. */
export const fullscreenPossible = (): boolean => handheld() && document.fullscreenEnabled && !window.matchMedia('(display-mode: standalone)').matches;

type Lockable = ScreenOrientation & { lock?: (orientation: string) => Promise<void> };

/** Phones get the whole screen. Must be called from a tap. Not every device can; the game works without it. */
export async function enterFullscreen(wanted: boolean): Promise<void> {
  if (wanted && fullscreenPossible() && !document.fullscreenElement) await turnSideways();
}
/** Android can turn a page that has the whole screen, also when the owner has locked the rotation. */
export const turnPossible = (): boolean => fullscreenPossible() && Boolean((screen.orientation as Lockable | undefined)?.lock);

/** The whole screen, sideways. Must be called from a tap. False when the browser refuses. */
export async function turnSideways(): Promise<boolean> {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    const orientation = screen.orientation as Lockable | undefined;
    await orientation?.lock?.('landscape');
    return Boolean(orientation?.lock);
  } catch {
    return false;
  }
}
export async function leaveFullscreen(): Promise<void> {
  if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
}

let lock: WakeLockSentinel | null = null;
let wanted = false;
/** Keeps the screen on during a game, also after coming back from another app. */
export async function keepAwake(on: boolean): Promise<void> {
  wanted = on;
  try {
    if (on && !lock && document.visibilityState === 'visible') {
      lock = (await navigator.wakeLock?.request('screen')) ?? null;
      lock?.addEventListener('release', () => (lock = null));
    } else if (!on) {
      await lock?.release();
      lock = null;
    }
  } catch {
    // Low battery or not supported.
  }
}
document.addEventListener('visibilitychange', () => {
  if (wanted) void keepAwake(true);
});
