import { reducedMotion } from '../lib/prefs.ts';

/**
 * Things that fly over the table. They are plain elements in one layer that takes no clicks, moved with the browser's
 * own animations, so React has nothing to draw while they move.
 */
let layer: HTMLElement | null = null;
export const setLayer = (node: HTMLElement | null): void => void (layer = node);

export const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, Math.max(0, ms)));

/** Finds a place on the table by the name it carries in `data-at`. */
export function place(name: string): DOMRect | null {
  const node = document.querySelector(`[data-at="${CSS.escape(name)}"]`);
  const rect = node?.getBoundingClientRect();
  return rect && rect.width > 0 ? rect : null;
}
const middle = (r: DOMRect) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });

export interface Flight {
  from: string | DOMRect | null;
  to: string | DOMRect | null;
  /** What flies: an element made for this flight only. */
  node: HTMLElement;
  /** Its size in pixels at the start; the flight ends at `shrink` times that size. */
  size: number;
  ratio?: number;
  shrink?: number;
  grow?: number;
  ms?: number;
  delay?: number;
  /** How far the path bends upwards, as a part of its length. */
  arc?: number;
  spin?: number;
  /** Stays visible for a moment before it leaves. */
  hold?: number;
}

/** Sends something from one place to another. Resolves when it has landed. */
export async function fly({ from, to, node, size, ratio = 1, shrink = 0.5, grow = 1, ms = 520, delay = 0, arc = 0.22, spin = 0, hold = 0 }: Flight): Promise<void> {
  const a = typeof from === 'string' ? place(from) : from;
  const b = typeof to === 'string' ? place(to) : to;
  if (!layer || !a || !b || document.hidden || reducedMotion()) return wait(reducedMotion() ? delay * 0.3 : delay + ms);
  const [p, q] = [middle(a), middle(b)];
  const distance = Math.hypot(q.x - p.x, q.y - p.y);
  const [w, h] = [size, size * ratio];
  node.classList.add('fx');
  Object.assign(node.style, { width: `${w}px`, height: `${h}px`, left: `${-w / 2}px`, top: `${-h / 2}px`, opacity: '0' });
  layer.append(node);
  const total = ms + hold;
  const steps = 14;
  const path: Keyframe[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
    const lift = Math.sin(Math.PI * e) * distance * arc;
    const scale = (e < 0.4 ? 0.6 + e : 1 - ((e - 0.4) / 0.6) * (1 - shrink)) * (1 + Math.sin(Math.PI * e) * (grow - 1));
    path.push({ transform: `translate(${p.x + (q.x - p.x) * e}px, ${p.y + (q.y - p.y) * e - lift}px) rotate(${spin * e}deg) scale(${scale})`, opacity: t === 0 ? 0.2 : t > 0.97 ? 0.85 : 1, offset: (hold + ms * t) / total });
  }
  if (hold) path.unshift({ transform: `translate(${p.x}px, ${p.y}px) scale(0.4)`, opacity: 0, offset: 0 }, { transform: `translate(${p.x}px, ${p.y}px) scale(0.6)`, opacity: 1, offset: Math.min(0.2, hold / total / 2) });
  const animation = node.animate(path, { duration: total, delay, easing: 'linear', fill: 'backwards' });
  try {
    await animation.finished;
  } catch {
    // Cancelled together with the table.
  } finally {
    node.remove();
  }
}

/** The end of a drag: what was in the hand sinks into its place, or goes back to where it came from. */
export function letGo(node: HTMLElement, to: DOMRect): void {
  if (reducedMotion()) return node.remove();
  const { x, y } = middle(to);
  void node
    .animate([{}, { transform: `translate(${x}px, ${y}px) scale(0.5)`, opacity: 0.3 }], { duration: 190, easing: 'ease-in' })
    .finished.catch(() => {})
    .finally(() => node.remove());
}

/** A few small pieces that burst out of a place. */
export function burst(at: string | DOMRect | null, className: string, count = 10, reach = 60): void {
  const rect = typeof at === 'string' ? place(at) : at;
  if (!layer || !rect || document.hidden || reducedMotion()) return;
  const { x, y } = middle(rect);
  for (let i = 0; i < count; i++) {
    const node = document.createElement('i');
    node.className = `fx ${className}`;
    const angle = (i / count) * Math.PI * 2 + Math.random() * 0.5;
    const far = reach * (0.6 + Math.random() * 0.6);
    layer.append(node);
    void node
      .animate(
        [
          { transform: `translate(${x}px, ${y}px) scale(0.4)`, opacity: 1 },
          { transform: `translate(${x + Math.cos(angle) * far}px, ${y + Math.sin(angle) * far}px) scale(1)`, opacity: 1, offset: 0.55 },
          { transform: `translate(${x + Math.cos(angle) * far * 1.15}px, ${y + Math.sin(angle) * far * 1.15 + far * 0.35}px) scale(0.2)`, opacity: 0 },
        ],
        { duration: 620 + Math.random() * 200, easing: 'cubic-bezier(.15,.7,.4,1)' },
      )
      .finished.catch(() => {})
      .finally(() => node.remove());
  }
}

export const clearFx = (): void => layer?.replaceChildren();

const picture = (url: string, className = ''): HTMLElement => {
  const img = document.createElement('img');
  img.src = url;
  img.alt = '';
  img.draggable = false;
  if (className) img.className = className;
  return img;
};

/** Makes the things that fly. */
export const make = {
  picture,
  /** An ingredient on its card, as it leaves the bank or a shelf. */
  ingredient(url: string, title: string): HTMLElement {
    const card = document.createElement('div');
    card.className = 'fx-card';
    const band = document.createElement('b');
    band.textContent = title;
    card.append(band, picture(url));
    return card;
  },
  number(value: number): HTMLElement {
    const chip = document.createElement('div');
    chip.className = 'fx-number';
    chip.textContent = String(value);
    return chip;
  },
  /** A small truck with an ingredient on it. */
  truck(truck: string, front: string, load: string, mirrored: boolean): HTMLElement {
    const box = document.createElement('div');
    box.className = mirrored ? 'fx-truck mirrored' : 'fx-truck';
    box.append(picture(truck), picture(load, 'load'), picture(front));
    return box;
  },
  face(url: string): HTMLElement {
    const box = document.createElement('div');
    box.className = 'fx-face';
    box.append(picture(url));
    return box;
  },
};
