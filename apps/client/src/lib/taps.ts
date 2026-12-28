/** With a finger, a second tap within this time (ms) and distance (px) belongs to the first. */
const SOON = 500;
const NEAR = 40;

const pressable = (at: Element | null): Element | null => at?.closest('button, a, input') ?? at;

/**
 * Children and older people often tap twice. If the first tap opened or closed something, the second one would press
 * whatever has just appeared under the finger, so it does not count. As long as the thing that was tapped is still
 * there every tap counts, except on a switch: tapped twice, it would be back where it was.
 */
export function forgiveDoubleTaps(): void {
  let finger = false;
  let first: { time: number; x: number; y: number; on: Element | null } | null = null;
  window.addEventListener('pointerdown', (e) => void (finger = e.pointerType !== 'mouse'), true);
  window.addEventListener(
    'click',
    (e) => {
      // Keys, screen readers and scripts press without pointing.
      if (!e.detail) return;
      const on = pressable(e.target as Element);
      if (first) {
        // With a mouse the browser knows what a double click is on this computer. With a finger it does not say.
        const second = finger ? e.timeStamp - first.time < SOON && Math.hypot(e.clientX - first.x, e.clientY - first.y) < NEAR : e.detail > 1;
        const gone = pressable(document.elementFromPoint(first.x, first.y)) !== first.on;
        if (second && (gone || (on === first.on && on?.getAttribute('role') === 'switch'))) {
          e.stopPropagation();
          e.preventDefault();
          return;
        }
      }
      first = { time: e.timeStamp, x: e.clientX, y: e.clientY, on };
    },
    true,
  );
}

/** Whoever holds an ingredient down before dragging it would get the menu of the browser for pictures instead. */
export function holdWithoutMenu(): void {
  window.addEventListener('contextmenu', (e) => {
    const finger = (e as PointerEvent).pointerType === 'touch' || window.matchMedia('(pointer: coarse)').matches;
    if (finger && !(e.target as Element).closest('input, a')) e.preventDefault();
  });
}
