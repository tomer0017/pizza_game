import { describe, expect, it } from 'vitest';
import { DESIGN, layoutTable, rivalsOf, type Box } from '../src/game/layout.ts';

const none = { top: 0, right: 0, bottom: 0, left: 0 };
const SCREENS = {
  'small Android phone, address bar': { width: 640, height: 304, ...none },
  'small Android phone': { width: 640, height: 360, ...none },
  'iPhone SE in Safari': { width: 667, height: 331, ...none },
  'iPhone 15 in Safari': { width: 852, height: 331, top: 0, right: 59, bottom: 21, left: 59 },
  'iPhone 15 from the home screen': { width: 852, height: 393, top: 0, right: 59, bottom: 21, left: 59 },
  'large iPhone': { width: 932, height: 430, top: 0, right: 59, bottom: 21, left: 59 },
  'very long Android phone': { width: 915, height: 380, top: 0, right: 0, bottom: 0, left: 36 },
  'iPad mini': { width: 1024, height: 768, top: 24, right: 0, bottom: 20, left: 0 },
  'iPad Pro': { width: 1366, height: 1024, top: 24, right: 0, bottom: 20, left: 0 },
  'Android tablet': { width: 1280, height: 800, ...none },
  laptop: { width: 1366, height: 768, ...none },
  desktop: { width: 1920, height: 1080, ...none },
  'ultra-wide desktop': { width: 2560, height: 1080, ...none },
  'square window': { width: 1000, height: 960, ...none },
};
const overlap = (a: Box, b: Box) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.5 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.5;

describe.each(Object.entries(SCREENS))('the table on: %s', (_name, screen) => {
  it.each([1, 2, 3, 4])('fits %i rivals', (rivals) => {
    const t = layoutTable(screen, rivals);
    expect(t.rivals).toHaveLength(rivals);
    const parts: [string, Box][] = [['me', t.me], ['plaque', t.plaque], ['dice', t.dice], ...t.rivals.map((r, i): [string, Box] => [`rival ${i}`, r]), ...(t.logo ? [['logo', t.logo] as [string, Box]] : [])];
    for (const [name, box] of parts) {
      expect(box.x, name).toBeGreaterThanOrEqual(screen.left);
      expect(box.y, name).toBeGreaterThanOrEqual(screen.top);
      expect(box.x + box.w, name).toBeLessThanOrEqual(screen.width - screen.right + 0.5);
      expect(box.y + box.h, name).toBeLessThanOrEqual(screen.height - screen.bottom + 0.5);
      for (const [other, second] of parts) if (name < other) expect(overlap(box, second), `${name} and ${other}`).toBe(false);
    }
    // The line about what is happening: on the screen, and never over the customer or the total.
    expect(t.caption.x).toBeGreaterThanOrEqual(screen.left);
    expect(t.caption.x + t.caption.w).toBeLessThanOrEqual(screen.width - screen.right + 0.5);
    expect(13.5 * t.caption.s).toBeGreaterThanOrEqual(10.5);
    expect(t.caption.y + t.caption.h).toBeLessThan(t.me.y + t.me.h * 0.05);
    expect(overlap(t.plaque, t.caption), 'the customer and the caption').toBe(false);
    if (t.dice.stacked) expect(overlap(t.dice, t.caption), 'the total and the caption').toBe(false);
    // The buttons are 54 units high; 24 pixels is the least WCAG 2.2 AA asks for, and even small phones get much more.
    expect(54 * t.me.s).toBeGreaterThanOrEqual(34);
    // The smallest digits on a rival's shelf are 14 units high.
    for (const r of t.rivals) expect(14 * r.s, r.form).toBeGreaterThanOrEqual(8.5);
    expect(t.plaque.s).toBeGreaterThan(0.55);
    for (const [box, design] of [[t.me, DESIGN.me], ...t.rivals.map((r) => [r, DESIGN[r.form]] as const), [t.plaque, DESIGN.plaque]] as const) {
      expect(design.w * box.s).toBeLessThanOrEqual(box.w + 0.5);
      expect(design.h * box.s).toBeLessThanOrEqual(box.h + 0.5);
    }
  });
});

it('sits everybody down clockwise after the local player', () => {
  const players = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
  expect(rivalsOf(players, 'c').map((p) => p.id)).toEqual(['d', 'a', 'b']);
  const t = layoutTable({ width: 1600, height: 900, ...none }, 4);
  // Left below, left above, right above, right below.
  expect(t.rivals.map((r) => [r.x < 800, r.y < 200])).toEqual([[true, false], [true, true], [false, true], [false, false]]);
});
