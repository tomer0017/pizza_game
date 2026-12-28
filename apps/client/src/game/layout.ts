import type { Viewport } from '../lib/viewport.ts';

/**
 * Where everything lies on the table. All sizes come from here, in CSS pixels, so that no combination of players,
 * ingredients and screens can overlap; test/layout.test.ts checks many of them.
 */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** A box whose content is designed in units; `s` is the size of one unit in pixels. */
export interface Scaled extends Box {
  s: number;
}
export type Shape = 'wide' | 'standard' | 'tall';
export interface SeatBox extends Scaled {
  /** `flat` puts the order beside the name, `roomy` gives it a row of its own. */
  form: 'flat' | 'roomy';
}
export interface TableLayout {
  shape: Shape;
  /** One general unit, for flights, panels and captions. */
  u: number;
  me: Scaled;
  /** In the order of play, starting on the left of the local player. */
  rivals: SeatBox[];
  plaque: Scaled;
  dice: Scaled & { stacked: boolean };
  /** One line that says what is happening, in the middle of this box. */
  caption: Scaled;
  /** Where a rival's pizza and a played card can be seen by everybody. */
  stage: Scaled;
  logo: Box | null;
}

/** The design size of each part. A box may be larger in one direction; the content then has more air. */
export const DESIGN = {
  me: { w: 930, h: 186 },
  flat: { w: 272, h: 112 },
  roomy: { w: 236, h: 176 },
  plaque: { w: 250, h: 126 },
  dice: { w: 190, h: 84 },
  /** Both dice above their total, for a narrow place. */
  stacked: { w: 126, h: 98 },
  stage: { w: 240, h: 190 },
} as const;
/** The caption is this high, and its letters are never smaller than on this scale. */
const LINE = 22;
const LEGIBLE = 0.8;

const scale = (box: Box, design: { w: number; h: number }): number => Math.min(box.w / design.w, box.h / design.h);
const fit = (box: Box, design: { w: number; h: number }): Scaled => ({ ...box, s: scale(box, design) });
/** The largest box of a given proportion inside another one, centred. */
function centred(box: Box, ratio: number, maxW = Infinity): Box {
  const w = Math.min(box.w, box.h * ratio, maxW);
  const h = w / ratio;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

/** Chooses the arrangement in which the content comes out larger, and does not let a tray become an empty hall. */
function seat(area: Box): SeatBox {
  const flat = scale(area, DESIGN.flat);
  const roomy = scale(area, DESIGN.roomy);
  // Roomy shows a larger face and pizza, so it wins when both are about as large.
  const form = roomy >= flat * 0.95 ? 'roomy' : 'flat';
  const design = DESIGN[form];
  const s = form === 'roomy' ? roomy : flat;
  // More width makes room for the numbers of the suppliers, more height for the pictures.
  const w = Math.min(area.w, design.w * s * (form === 'flat' ? 1.3 : 1.12));
  const h = Math.min(area.h, design.h * s * (form === 'flat' ? 1.34 : 1.12));
  return { x: area.x + (area.w - w) / 2, y: area.y + (area.h - h) / 2, w, h, s: Math.min(w / design.w, h / design.h), form };
}

/** The dice lie next to their total, or above it where the place is narrow. The total then leaves the caption its line. */
function diceIn(area: Box, line: number): Scaled & { stacked: boolean } {
  const above = { ...area, h: area.h - line };
  const stacked = scale(above, DESIGN.stacked) > scale(area, DESIGN.dice);
  return stacked ? { ...fit(above, DESIGN.stacked), stacked } : { ...fit(area, DESIGN.dice), stacked };
}

export function layoutTable(v: Pick<Viewport, 'width' | 'height' | 'top' | 'right' | 'bottom' | 'left'>, rivals: number): TableLayout {
  const g = Math.max(4, Math.min(v.width, v.height) * 0.012);
  const safe: Box = { x: v.left + g, y: v.top + g, w: v.width - v.left - v.right - 2 * g, h: v.height - v.top - v.bottom - 2 * g };
  const ratio = safe.w / safe.h;
  const shape: Shape = ratio >= 1.9 ? 'wide' : ratio >= 1.5 ? 'standard' : 'tall';

  const meH = safe.h * { wide: 0.452, standard: 0.4, tall: 0.355 }[shape];
  const me = fit({ x: safe.x, y: safe.y + safe.h - meH, w: safe.w, h: meH }, DESIGN.me);
  // The space for the rivals and the middle of the table.
  const zone: Box = { x: safe.x, y: safe.y, w: safe.w, h: safe.h - meH - g };
  const column = (x: number, w: number, y = 0, h = zone.h): Box => ({ x: zone.x + x, y: zone.y + y, w, h });

  const words = Math.max(LEGIBLE, me.s);
  // In the middle of the table the caption may cover the rim of the local player's tray; only the rest of it takes space.
  // With a single rival it lies further to the side, where the rim carries a ribbon.
  const rim = rivals === 1 ? 0 : g + me.h * 0.045;
  const line = LINE * words - rim;

  const seats: SeatBox[] = [];
  let middle: Box;
  let logo: Box | null = null;
  if (rivals === 1) {
    if (shape === 'wide') {
      // One row: the rival, the customer, the dice.
      const side = zone.w * 0.38;
      seats.push(seat(column(0, side)));
      middle = column(side + g, zone.w - side - g);
      const plaque = fit(centred({ ...middle, w: middle.w * 0.56 }, 1.98), DESIGN.plaque);
      const rest: Box = { x: middle.x + middle.w * 0.58, y: middle.y, w: middle.w * 0.42, h: middle.h };
      // The dice lie close to the edge of the screen, and there is room below the customer.
      return finish({ plaque, dice: rest, stage: rest, caption: middle });
    }
    const top = zone.h * 0.47;
    const w = Math.min(zone.w * 0.5, top * 2.6);
    seats.push(seat(column((zone.w - w) / 2, w, 0, top)));
    const lower = column(zone.w * 0.12, zone.w * 0.76, top + g, zone.h - top - g);
    const plaque = fit(centred({ ...lower, w: lower.w * 0.56 }, 1.98), DESIGN.plaque);
    const rest: Box = { x: lower.x + lower.w * 0.58, y: lower.y, w: lower.w * 0.42, h: lower.h };
    const beside = plaque.x + plaque.w + g;
    return finish({ plaque, dice: rest, stage: rest, caption: { ...rest, x: beside, w: safe.x + safe.w - beside } });
  }

  const sideW = zone.w * { wide: 0.366, standard: 0.345, tall: 0.352 }[shape];
  const midX = sideW + g;
  const midW = zone.w - 2 * midX;
  if (rivals === 3) {
    // One on each side and one across the table.
    const top = zone.h * (shape === 'wide' ? 0.48 : 0.4);
    const sideTop = shape === 'wide' ? 0 : zone.h * 0.16;
    const narrow = zone.w * { wide: 0.315, standard: 0.31, tall: 0.31 }[shape];
    seats.push(seat(column(0, narrow, sideTop, zone.h - sideTop)));
    const topX = narrow + g;
    seats.push(seat(column(topX, zone.w - 2 * topX, 0, top)));
    seats.push(seat(column(zone.w - narrow, narrow, sideTop, zone.h - sideTop)));
    middle = column(topX, zone.w - 2 * topX, top + g, zone.h - top - g);
    if (shape === 'wide') {
      // The caption lies below both.
      const plaque = fit({ ...middle, w: middle.w * 0.62, h: middle.h - line }, DESIGN.plaque);
      const rest: Box = { x: middle.x + middle.w * 0.64, y: middle.y, w: middle.w * 0.36, h: middle.h };
      return finish({ plaque, dice: rest, caption: middle, stage: { x: middle.x + middle.w * 0.5, y: middle.y - zone.h * 0.04, w: middle.w * 0.5, h: middle.h } });
    }
  } else {
    const rows = rivals === 4 ? 2 : 1;
    const inset = rows === 1 && shape !== 'wide' ? zone.h * 0.1 : 0;
    const h = (zone.h - inset * 2 - (rows - 1) * g) / rows;
    const left = Array.from({ length: rows }, (_, i) => seat(column(0, sideW, inset + i * (h + g), h)));
    const right = Array.from({ length: rows }, (_, i) => seat(column(zone.w - sideW, sideW, inset + i * (h + g), h)));
    // Clockwise around the table: up on the left, down on the right.
    seats.push(...left.reverse(), ...right);
    middle = column(midX, midW);
    if (shape !== 'wide') {
      const top = zone.h * (shape === 'tall' ? 0.27 : 0.25);
      logo = centred({ ...middle, h: top }, 840 / 477, midW * 0.8);
      middle = { ...middle, y: middle.y + top, h: middle.h - top };
    }
  }
  const plaqueH = Math.min(middle.h * 0.58, middle.w / 1.75);
  const plaque = fit({ x: middle.x, y: middle.y, w: middle.w, h: plaqueH }, DESIGN.plaque);
  const under: Box = { x: middle.x, y: middle.y + plaqueH + g, w: middle.w, h: middle.h - plaqueH - g };
  // The customer stays visible while a rival bakes; only the lower edge of the plaque is covered.
  const overlap = plaqueH * 0.14;
  return finish({ plaque, dice: under, stage: { ...under, y: under.y - overlap, h: under.h + overlap } });

  function finish({ plaque, dice, stage, caption = dice }: { plaque: Scaled; dice: Box; stage: Box; caption?: Box }): TableLayout {
    // As wide as the screen allows with the same middle.
    const middle = caption.x + caption.w / 2;
    const half = Math.min(middle - safe.x, safe.x + safe.w - middle);
    // Nobody else needs the upper rim of the local player's tray while a rival is busy.
    const room = { ...stage, h: stage.h + g + me.h * 0.05 };
    return {
      shape, u: me.s, me, rivals: seats, logo, plaque,
      dice: diceIn(dice, line),
      caption: { x: middle - half, y: caption.y + caption.h - line, w: 2 * half, h: line + rim, s: words },
      stage: fit(centred(room, 1.26), DESIGN.stage),
    };
  }
}

/** Seats in the order of play, starting after the local player. */
export const rivalsOf = <T extends { id: string }>(players: readonly T[], you: string): T[] => {
  const at = players.findIndex((p) => p.id === you);
  return [...players.slice(at + 1), ...players.slice(0, at)];
};
