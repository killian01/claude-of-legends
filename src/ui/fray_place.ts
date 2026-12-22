// Where the labels of a Thornfray's game stand on the screen: over their
// goal while it is in view, clear of the top panel, else at the screen's
// edge on the way to it (docs/design/thornfray.md, Labels in the world).
// The edge is the battle royale's (ui/royale_edges.ts): the border on a
// desktop, a ring round the champion on a phone. Pure; ui/fray_marks.ts
// projects the goals and draws what this answers.

import {
  clampToEdge,
  compactRing,
  type EdgeRect,
  type EdgeView,
  edgeDirection,
  layoutArrows,
  onScreen,
} from './royale_edges';

interface Point {
  x: number;
  y: number;
  behind: boolean;
  hidden?: boolean;
}

export interface MarkTarget {
  key: string;
  // Where it stands on the ground, and where its label would hang.
  feet: Point;
  head: Point;
  // Its way along the ground, for one the planet hides.
  bearing?: number;
  // The label's size, pixels.
  w: number;
  h: number;
  // A champion's: its name and its bar hang under the label.
  plated?: boolean;
}

export interface MarkPlace {
  key: string;
  x: number;
  y: number;
  // Over its goal, or at the edge pointing the way (radians, 0 right).
  stands: boolean;
  angle: number;
}

// The stem under a label, and the room kept between a label and a box.
export const STEM_PX = 9;
export const CLEAR_PX = 6;
// How far a label at the edge reaches under or over its middle with its
// distance, and how far of it an arrow's own room holds already.
export const EDGE_REACH_PX = 48;
export const DIAL_REACH_PX = 30;
// How far the arrow reaches out of a label at the edge.
const ARROW_PX = 24;
// How far down a champion's name and bar reach under its label's foot.
const BAR_PX = 40;
// How far a label may leave its goal.
export const SLIDE_MAX_PX = 150;
export const NAMED_SLIDE_PX = 44;

const crosses = (a: EdgeRect, b: EdgeRect): boolean =>
  a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

// A label over its goal, slid out from under a box that covers it (the
// panel, the fall's card, the bar) by the shortest way that clears it: down
// as far as its goal, up, or to a side; null when nowhere near is free.
export function standOver(
  t: MarkTarget,
  view: EdgeView,
  covers: readonly EdgeRect[],
): { x: number; y: number } | null {
  if (!onScreen(t.feet, view) || t.head.behind) return null;
  const x = Math.max(t.w / 2 + 4, Math.min(view.width - t.w / 2 - 4, t.head.x));
  const y = Math.max(t.h / 2 + 4, Math.min(t.head.y, t.feet.y) - STEM_PX - t.h / 2);
  const free = (at: { x: number; y: number }): boolean => {
    const box: EdgeRect = {
      left: at.x - t.w / 2,
      top: at.y - t.h / 2,
      right: at.x + t.w / 2,
      bottom: at.y + t.h / 2 + STEM_PX,
    };
    const inside = box.left >= 0 && box.right <= view.width && box.top >= 0;
    return inside && !covers.some((c) => crosses(box, c));
  };
  if (free({ x, y })) return { x, y };
  const spots = covers
    .flatMap((c) => [
      { x, y: c.bottom + CLEAR_PX + t.h / 2 },
      { x, y: c.top - CLEAR_PX - STEM_PX - t.h / 2 },
      { x: c.left - CLEAR_PX - t.w / 2, y },
      { x: c.right + CLEAR_PX + t.w / 2, y },
    ])
    .filter(
      (s) =>
        free(s) &&
        // Never down onto the name of the champion it stands over, nor so far
        // aside that it points at the ground.
        (!t.plated || (s.y <= y + 0.5 && Math.hypot(s.x - x, s.y - y) <= NAMED_SLIDE_PX)) &&
        s.y - t.h / 2 <= t.feet.y &&
        Math.abs(s.x - x) <= SLIDE_MAX_PX &&
        Math.abs(s.y - y) <= SLIDE_MAX_PX,
    )
    .sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
  return spots[0] ?? null;
}

// Whether a champion stands in plain view: its feet on the screen, under no
// box.
function bodySeen(t: MarkTarget, view: EdgeView, covers: readonly EdgeRect[]): boolean {
  const { x, y } = t.feet;
  if (!onScreen(t.feet, view)) return false;
  return !covers.some((c) => x > c.left && x < c.right && y > c.top && y < c.bottom);
}

// Whether the bar under a champion's label can be read where it is.
function barSeen(t: MarkTarget, view: EdgeView, covers: readonly EdgeRect[]): boolean {
  const { x, y, behind, hidden } = t.head;
  if (behind || hidden || t.feet.behind || t.feet.hidden) return false;
  const bar: EdgeRect = { left: x - 30, top: y + 4, right: x + 30, bottom: y + BAR_PX };
  const inside = bar.left >= 0 && bar.right <= view.width && bar.top >= 0;
  return inside && bar.bottom <= view.height && !covers.some((c) => crosses(bar, c));
}

// Which way the arrow of a label turns: from where the label ended up (it
// steps aside for a bar, a button) to its goal, seen on the screen or not,
// else along its way over the ground. `straight` is the way from the
// screen's middle.
export function aimFrom(
  at: { x: number; y: number },
  t: Pick<MarkTarget, 'feet'>,
  view: EdgeView,
  straight: number,
): number {
  const far = 1.5 * Math.max(view.width, view.height);
  const seen = !t.feet.behind && !t.feet.hidden;
  const to = seen
    ? t.feet
    : {
        x: view.width / 2 + far * Math.cos(straight),
        y: view.height / 2 + far * Math.sin(straight),
      };
  const dx = to.x - at.x;
  const dy = to.y - at.y;
  return Math.hypot(dx, dy) < 12 ? straight : Math.atan2(dy, dx);
}

// The two places of the one line: under the champion's feet, and high under
// the panel. It keeps its place unless the champion it names stands in it
// and the other is clear.
export function lineIsHigh(
  high: boolean,
  low: EdgeRect,
  up: EdgeRect,
  body: EdgeRect | null,
): boolean {
  if (!body) return high;
  const taken = crosses(high ? up : low, body);
  return taken && !crosses(high ? low : up, body) ? !high : high;
}

export function placeMarks(
  targets: readonly MarkTarget[],
  view: EdgeView,
  covers: readonly EdgeRect[],
  obstacles: readonly EdgeRect[],
  compact: boolean,
  // The interface size the labels are drawn at.
  k = 1,
): MarkPlace[] {
  const out: MarkPlace[] = [];
  // A word is wider than a letter: it stays whole at the screen's side, its
  // arrow outside it.
  const side = Math.max(0, ...targets.map((t) => t.w / 2 + ARROW_PX * k));
  view = { ...view, left: Math.max(view.left, side), right: Math.max(view.right, side) };
  const ring = compact ? compactRing(view) : undefined;
  const standing: EdgeRect[] = [];
  const away: { t: MarkTarget; x: number; y: number; angle: number }[] = [];
  for (const t of targets) {
    const over = standOver(t, view, [...covers, ...obstacles]);
    if (over) {
      out.push({ key: t.key, ...over, stands: true, angle: 0 });
      standing.push({
        left: over.x - t.w / 2,
        top: over.y - t.h / 2,
        right: over.x + t.w / 2,
        bottom: over.y + t.h / 2 + STEM_PX,
      });
      continue;
    }
    // No room over a champion that is in plain view: its ring and its bar say
    // it, and an arrow would send the eye away from it.
    const boxes = [...covers, ...obstacles];
    if (t.plated && (barSeen(t, view, boxes) || bodySeen(t, view, boxes))) continue;
    const from = { ...t.feet, bearing: t.bearing };
    const { dx, dy } = edgeDirection(from, view);
    const angle = Math.atan2(dy, dx);
    away.push(
      ring
        ? {
            t,
            x: view.width / 2 + ring.rx * Math.cos(angle),
            y: view.height / 2 + ring.ry * Math.sin(angle),
            angle,
          }
        : { t, ...clampToEdge(from, view, { dx, dy }) },
    );
  }
  // The arrows' own room (ui/royale_edges.ts arrowBox) is a dial's: a
  // label stands taller, its distance under or over it.
  const more = Math.max(0, EDGE_REACH_PX * k - DIAL_REACH_PX);
  const room = [...obstacles, ...covers, ...standing].map((r) => ({
    left: r.left,
    right: r.right,
    top: r.top - more,
    bottom: r.bottom + more,
  }));
  const places = layoutArrows(
    away,
    away.map((a) => a.t.w + 24),
    room,
    view,
    ring,
  );
  for (const [i, a] of away.entries()) {
    const at = places[i] ?? a;
    const angle = aimFrom(at, a.t, view, a.angle);
    out.push({ key: a.t.key, x: at.x, y: at.y, stands: false, angle });
  }
  return out;
}

// Where the arrow stands round a label pointing at an angle, and the side
// its distance goes: under it, over it when the arrow points down.
export function wayAround(
  angle: number,
  w: number,
  h: number,
): { x: number; y: number; under: boolean } {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const reach = Math.min(
    (w / 2 + 11) / Math.max(1e-6, Math.abs(c)),
    (h / 2 + 11) / Math.max(1e-6, Math.abs(s)),
  );
  const round = w === h ? w / 2 + 11 : reach;
  return { x: c * round, y: s * round, under: s < 0.5 };
}
