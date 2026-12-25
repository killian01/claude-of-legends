// Where the 5v5's card stands (the first steps, the lane card, the message
// line: one at a time, ui/hud.ts). Its place is the top middle of the
// screen, which is also where the fight is: the champion stands in the
// middle, so an enemy tower ahead, its crown and its health bar, and the
// frame of the enemy being fought all come up behind it. "The tower aims at
// you" used to be written over the tower that was aiming. So the card looks
// at what must stay in view and, when its place would cover any of it,
// stands aside in a narrower column at the left or the right of the middle.
//
// Pure: the HUD hands in the screen's size and the boxes to keep clear, in
// its own layout pixels, and wears the answer as a class.

import {
  COMPACT_STEPS_BY_ALLIES_PX,
  COMPACT_STEPS_LEFT_PX,
  overlaps,
  type ScreenBox,
} from './royale_layout';

export type CardPlace = 'top' | 'left' | 'right';
export const CARD_PLACES: readonly CardPlace[] = ['top', 'left', 'right'];

// Under the kills box, whatever the place.
export const CARD_TOP_PX = 50;
// The widest and the tallest the card gets in the middle.
export const CARD_W_PX = 560;
export const CARD_H_PX = 72;
// The target's frame, in the middle of the top (ui/hud.ts .hud-target).
export const FRAME_HALF_W_PX = 118;
export const FRAME_TOP_PX = 46;
export const FRAME_H_PX = 52;
// The columns: from just past the frame, as wide as a desktop allows, and
// short of the box at the right corner on a narrow one.
export const SIDE_EDGE_PX = FRAME_HALF_W_PX + 8;
export const SIDE_W_PX = 300;
export const SIDE_CORNER_PX = 110;
export const SIDE_H_PX = 120;
// A phone's right column ends before the allies' portraits, and starts past
// the champion's own plate.
export const PHONE_RIGHT_W_PX = 215;
export const PHONE_PLATE_HALF_W_PX = 44;

export function cardBoxes(width: number, phone: boolean): Readonly<Record<CardPlace, ScreenBox>> {
  const mid = width / 2;
  const top = CARD_TOP_PX;
  if (phone) {
    const right = width - COMPACT_STEPS_BY_ALLIES_PX;
    const bottom = top + SIDE_H_PX;
    return {
      top: { left: COMPACT_STEPS_LEFT_PX, top, right, bottom: top + CARD_H_PX },
      left: { left: COMPACT_STEPS_LEFT_PX, top, right: mid - SIDE_EDGE_PX, bottom },
      right: {
        left: Math.max(right - PHONE_RIGHT_W_PX, mid + PHONE_PLATE_HALF_W_PX),
        top,
        right,
        bottom,
      },
    };
  }
  const w = Math.min(SIDE_W_PX, mid - SIDE_EDGE_PX - SIDE_CORNER_PX);
  const bottom = top + SIDE_H_PX;
  return {
    top: { left: mid - CARD_W_PX / 2, top, right: mid + CARD_W_PX / 2, bottom: top + CARD_H_PX },
    left: { left: mid - SIDE_EDGE_PX - w, top, right: mid - SIDE_EDGE_PX, bottom },
    right: { left: mid + SIDE_EDGE_PX, top, right: mid + SIDE_EDGE_PX + w, bottom },
  };
}

export function frameBox(width: number): ScreenBox {
  return {
    left: width / 2 - FRAME_HALF_W_PX,
    top: FRAME_TOP_PX,
    right: width / 2 + FRAME_HALF_W_PX,
    bottom: FRAME_TOP_PX + FRAME_H_PX,
  };
}

function covered(card: ScreenBox, keep: readonly ScreenBox[]): number {
  let area = 0;
  for (const k of keep) {
    if (!overlaps(card, k)) continue;
    area +=
      (Math.min(card.right, k.right) - Math.max(card.left, k.left)) *
      (Math.min(card.bottom, k.bottom) - Math.max(card.top, k.top));
  }
  return area;
}

// The card keeps the place it has while that covers nothing, so it never
// wanders as the fight moves under it. Else the first place that is clear,
// or, with none, the one that covers least, if that is worth a move.
export function placeCard(
  now: CardPlace,
  boxes: Readonly<Record<CardPlace, ScreenBox>>,
  keep: readonly ScreenBox[],
): CardPlace {
  const here = covered(boxes[now], keep);
  if (here === 0) return now;
  let best = now;
  let least = here / 2;
  for (const place of CARD_PLACES) {
    const area = covered(boxes[place], keep);
    if (area < least) {
      best = place;
      least = area;
    }
  }
  return best;
}

interface KeptUnit {
  id: number;
  kind: string;
  team: number;
  dead: boolean;
  neutral?: boolean;
  pos: { x: number; z: number };
  radius: number;
  stats: { attackRange: number };
}

// How far outside a tower's reach it is kept in view already, meters.
export const TOWER_MARGIN_M = 3;

// The units to keep in view: the enemy whose frame is open, and any enemy
// tower whose reach the champion stands in or is about to.
export function keptUnits(
  self: Pick<KeptUnit, 'team' | 'pos' | 'radius'>,
  units: Iterable<Readonly<KeptUnit>>,
  targetId: number | null,
): number[] {
  const out: number[] = [];
  for (const u of units) {
    if (u.dead || u.team === self.team) continue;
    if (u.id === targetId) out.push(u.id);
    else if (u.kind === 'tower' && !u.neutral) {
      const d = Math.hypot(u.pos.x - self.pos.x, u.pos.z - self.pos.z);
      if (d - u.radius - self.radius <= u.stats.attackRange + TOWER_MARGIN_M) out.push(u.id);
    }
  }
  return out;
}

// A unit's box on the screen from its feet and the top of its plate, the
// health bar and the name over it included.
export const KEPT_HALF_W_PX = 48;
export const KEPT_OVER_PX = 20;

export function unitBox(
  feet: { x: number; y: number },
  head: { x: number; y: number },
  scale: number,
): ScreenBox {
  return {
    left: Math.min(feet.x, head.x) / scale - KEPT_HALF_W_PX,
    top: head.y / scale - KEPT_OVER_PX,
    right: Math.max(feet.x, head.x) / scale + KEPT_HALF_W_PX,
    bottom: feet.y / scale,
  };
}

export type UnitEye = (
  id: number,
) => { feet: { x: number; y: number }; head: { x: number; y: number } } | null;

const CARDS = ':is(.hud-steps, .hud-lane-card, .hud-nudge)';

// The rules of the two columns. A phone's announcement and toast take the
// left one while a target's frame is open: they used to be written across
// the frame, then over the name of the enemy just above the champion.
export function cardPlaceCss(): string {
  const at = (place: 'left' | 'right', phone: boolean): string =>
    `.hud.lanes.cards-${place}${phone ? '.compact' : ':not(.compact)'}:not(.royale):not(.fray) > ${CARDS}`;
  const safe = (side: 'left' | 'right'): string =>
    `var(--safe-${side}, env(safe-area-inset-${side}, 0px))`;
  const column = `left: calc(${COMPACT_STEPS_LEFT_PX}px + ${safe('left')}); right: calc(50% + ${SIDE_EDGE_PX}px);`;
  const top = `top: calc(${CARD_TOP_PX}px + var(--safe-top, env(safe-area-inset-top, 0px)));`;
  const width = `min(${SIDE_W_PX}px, calc(50% - ${SIDE_EDGE_PX + SIDE_CORNER_PX}px))`;
  const stacked =
    'width: max-content; transform: none; flex-direction: column; align-items: flex-start; gap: 6px;';
  return `
.hud.lanes:is(.cards-left, .cards-right) > .hud-steps { ${stacked} transition: opacity 0.4s, visibility 0.4s; }
.hud.lanes:is(.cards-left, .cards-right) .hud-steps-words span { font-size: 13px; line-height: 1.3; }
${at('left', false)} { ${top} left: auto; right: calc(50% + ${SIDE_EDGE_PX}px); max-width: ${width}; transform: none; }
${at('right', false)} { ${top} left: calc(50% + ${SIDE_EDGE_PX}px); right: auto; max-width: ${width}; transform: none; }
${at('left', true)} { ${top} ${column} width: auto; max-width: none; transform: none; }
${at('right', true)} { ${top} left: auto; right: calc(var(--band-right) + env(safe-area-inset-right, 0px));
  max-width: min(${PHONE_RIGHT_W_PX}px, calc(50% - var(--band-right) - ${PHONE_PLATE_HALF_W_PX}px)); transform: none; }
.hud.compact.lanes:not(.fray):has(> .hud-target.open) > :is(.hud-announce, .hud-toast) {
  ${top} ${column} width: auto; max-width: none; transform: none; white-space: normal;
  text-align: center; text-wrap: balance; }
.hud.compact.lanes:not(.fray):has(> .hud-target.open) > .hud-announce {
  font-size: 15px; line-height: 1.25; letter-spacing: 0.3px; }
`;
}
