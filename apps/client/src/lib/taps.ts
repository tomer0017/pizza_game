/** A second tap within this time (ms) and distance (px) belongs to the first. */
const SOON = 400;
const NEAR = 40;

const pressable = (at: Element | null): Element | null => at?.closest('button, a, input') ?? at;

/**
 * Children and older people often tap twice. If the first tap opened or closed something, the second one would press
 * whatever has just appeared under the finger, so it does not count. As long as the thing that was tapped is still
 * there every tap counts, except on a switch: tapped twice, it would be back where it was.
 */
export function forgiveDoubleTaps(): void {
  let first: { time: number; x: number; y: number; on: Element | null } | null = null;
  let ignored = false;
  const belongsToFirst = (e: MouseEvent) => {
    if (!first || e.timeStamp - first.time > SOON || Math.hypot(e.clientX - first.x, e.clientY - first.y) > NEAR) return false;
    const now = pressable(document.elementFromPoint(first.x, first.y));
    return now !== first.on || (now?.getAttribute('role') === 'switch' && pressable(e.target as Element) === now);
  };
  window.addEventListener(
    'pointerdown',
    (e) => {
      ignored = belongsToFirst(e);
      if (ignored) e.stopPropagation();
    },
    true,
  );
  window.addEventListener(
    'click',
    (e) => {
      // Keys and screen readers press without pointing.
      if (!e.detail) return;
      if (ignored) {
        ignored = false;
        e.stopPropagation();
        e.preventDefault();
      } else first = { time: e.timeStamp, x: e.clientX, y: e.clientY, on: pressable(e.target as Element) };
    },
    true,
  );
}
