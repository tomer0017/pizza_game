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

function measure(): Viewport {
  const style = probe.isConnected ? getComputedStyle(probe) : null;
  const inset = (side: 'top' | 'right' | 'bottom' | 'left') => Number.parseFloat(style?.getPropertyValue(`padding-${side}`) ?? '') || 0;
  return {
    width: document.documentElement.clientWidth || window.innerWidth,
    height: window.innerHeight,
    top: inset('top'), right: inset('right'), bottom: inset('bottom'), left: inset('left'),
    touch: coarse.matches,
  };
}

export const useViewport = create<Viewport>(() => measure());

const update = () => {
  const next = measure();
  const now = useViewport.getState();
  if ((Object.keys(next) as (keyof Viewport)[]).some((k) => next[k] !== now[k])) useViewport.setState(next);
};

export function watchViewport(): void {
  document.body.append(probe);
  update();
  // The probe covers the page, so it notices a new size in the same moment as the page. Browsers report it later.
  new ResizeObserver(update).observe(probe);
  window.addEventListener('resize', update);
  window.addEventListener('orientationchange', () => {
    update();
    // iOS reports the old size for a moment after a turn.
    for (const ms of [100, 300, 700]) setTimeout(update, ms);
  });
  coarse.addEventListener('change', update);
}

/** A phone or tablet held upright. A narrow desktop window counts too; the table simply does not fit in there. */
export const isPortrait = (v: Viewport): boolean => v.height > v.width * 1.05;

/** iPhones cannot do it, an installed app already has the whole screen, and on a desktop it is the player's business. */
export const fullscreenPossible = (): boolean => coarse.matches && document.fullscreenEnabled && !window.matchMedia('(display-mode: standalone)').matches;

/** Phones get the whole screen. Must be called from a tap. Not every device can; the game works without it. */
export async function enterFullscreen(wanted: boolean): Promise<void> {
  if (!wanted || !fullscreenPossible() || document.fullscreenElement) return;
  try {
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape');
  } catch {
    // Refused by the browser: fine.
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
