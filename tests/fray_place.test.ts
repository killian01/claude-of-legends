// Where a game's labels stand (src/ui/fray_place.ts): over their goal, out
// from under the panel, at the screen's edge once it is out of view.

import { describe, expect, it } from 'vitest';
import {
  aimFrom,
  lineIsHigh,
  type MarkTarget,
  NAMED_SLIDE_PX,
  placeMarks,
  standOver,
  wayAround,
} from '../src/ui/fray_place';
import type { EdgeRect, EdgeView } from '../src/ui/royale_edges';

const VIEW: EdgeView = { width: 1280, height: 720, top: 46, right: 46, bottom: 62, left: 46 };
const PANEL: EdgeRect = { left: 440, top: 0, right: 840, bottom: 110 };
const BAR: EdgeRect = { left: 410, top: 590, right: 870, bottom: 710 };
const target = (x: number, y: number, over: Partial<MarkTarget> = {}): MarkTarget => ({
  key: 'A',
  feet: { x, y, behind: false },
  head: { x, y: y - 60, behind: false },
  w: 46,
  h: 46,
  ...over,
});
const boxOf = (p: { x: number; y: number }, w = 46, h = 46): EdgeRect => ({
  left: p.x - w / 2,
  top: p.y - h / 2,
  right: p.x + w / 2,
  bottom: p.y + h / 2,
});
const crosses = (a: EdgeRect, b: EdgeRect) =>
  a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

describe('a label over its goal', () => {
  it('hangs over its head, inside the screen', () => {
    expect(standOver(target(300, 400), VIEW, [PANEL])).toEqual({ x: 300, y: 308 });
    expect(standOver(target(60, 70), VIEW, [])!.y).toBeGreaterThanOrEqual(23);
  });

  it('slides out from under the panel by the shortest way', () => {
    const under = standOver(target(640, 190), VIEW, [PANEL])!;
    expect(under.x).toBe(640);
    expect(crosses(boxOf(under), PANEL)).toBe(false);
    // Right under the panel's foot there is no room below: to a side.
    const side = standOver(target(820, 112), VIEW, [PANEL])!;
    expect(side.x).toBeGreaterThan(PANEL.right);
    expect(crosses(boxOf(side), PANEL)).toBe(false);
    // Too far from a side: the edge has it.
    expect(standOver(target(640, 100), VIEW, [PANEL])).toBeNull();
  });

  it('keeps off the bar at the foot of the screen', () => {
    const at = standOver(target(640, 650), VIEW, [PANEL, BAR])!;
    expect(crosses(boxOf(at), BAR)).toBe(false);
    expect(at.y).toBeLessThan(BAR.top);
  });

  it('never slides down onto the name of the champion it stands over', () => {
    // Close under the panel: a point's letter comes down, a champion's word
    // says nothing, the bar being in view.
    const giant = (x: number) =>
      target(x, 330, { w: 126, h: 32, plated: true, head: { x, y: 130, behind: false } });
    expect(standOver({ ...giant(640), plated: false }, VIEW, [PANEL])!.y).toBeGreaterThan(110);
    expect(standOver(giant(640), VIEW, [PANEL])).toBeNull();
    expect(placeMarks([giant(640)], VIEW, [PANEL], [BAR], false)).toEqual([]);
    // A step aside is still over it; a long one points at the ground.
    const step = standOver(giant(880), VIEW, [PANEL])!;
    expect(step.x - 63).toBeGreaterThan(PANEL.right);
    expect(step.x - 880).toBeLessThanOrEqual(NAMED_SLIDE_PX);
    expect(standOver(giant(800), VIEW, [PANEL])).toBeNull();
    // Its bar under a card and its feet in plain view: no arrow away from it.
    const card = { left: 480, top: 120, right: 800, bottom: 240 };
    expect(placeMarks([giant(640)], VIEW, [PANEL, card], [BAR], false)).toEqual([]);
    // Its bar under the ability bar: the edge points at it.
    const low = target(640, 740, {
      w: 126,
      h: 32,
      plated: true,
      head: { x: 640, y: 640, behind: false },
    });
    expect(placeMarks([low], VIEW, [PANEL], [BAR], false)[0]?.stands).toBe(false);
  });

  it('is left to the edge for a goal out of view, behind or past the horizon', () => {
    expect(standOver(target(-80, 300), VIEW, [])).toBeNull();
    expect(
      standOver(target(300, 300, { feet: { x: 1, y: 1, behind: true } }), VIEW, []),
    ).toBeNull();
    const hidden = { x: 300, y: 300, behind: false, hidden: true };
    expect(standOver(target(300, 300, { feet: hidden }), VIEW, [])).toBeNull();
  });
});

describe('a label at the edge', () => {
  it('points the way from the border, clear of the panel, the bar and each other', () => {
    const marks = placeMarks(
      [
        target(640, -200, { key: 'A' }),
        target(660, 1200, { key: 'B' }),
        target(1500, 360, { key: 'C' }),
      ],
      VIEW,
      [PANEL],
      [BAR],
      false,
    );
    expect(marks.map((m) => m.stands)).toEqual([false, false, false]);
    for (const m of marks) {
      // The label with its distance, sixteen pixels under or over it.
      const whole = boxOf(m, 46, 46 + 2 * 17);
      expect(crosses(whole, PANEL), m.key).toBe(false);
      expect(crosses(whole, BAR), m.key).toBe(false);
      expect(m.x).toBeGreaterThan(0);
      expect(m.x).toBeLessThan(VIEW.width);
    }
    // To the goal from where each label ended up, the first beside the panel.
    const goals = [
      [640, -200],
      [660, 1200],
      [1500, 360],
    ] as const;
    for (const [i, [x, y]] of goals.entries()) {
      const m = marks[i]!;
      expect(m.angle, m.key).toBeCloseTo(Math.atan2(y - m.y, x - m.x));
    }
  });

  it('keeps a word whole at the side of the screen, its arrow with it', () => {
    const word = { w: 126, h: 32 };
    for (const x of [-300, 20, 1262, 1700]) {
      const [m] = placeMarks([target(x, 360, word)], VIEW, [PANEL], [BAR], false);
      expect(m!.x - word.w / 2, `${x}`).toBeGreaterThanOrEqual(20);
      expect(m!.x + word.w / 2, `${x}`).toBeLessThanOrEqual(VIEW.width - 20);
      // Before it would be cut it is the edge's, with the way to its goal.
      expect(m!.stands, `${x}`).toBe(false);
    }
  });

  it('keeps off a label standing over its own goal', () => {
    const [over, edge] = placeMarks(
      [target(200, 640, { key: 'A' }), target(180, 1400, { key: 'B' })],
      VIEW,
      [PANEL],
      [BAR],
      false,
    );
    expect(over!.stands).toBe(true);
    expect(crosses(boxOf(over!), boxOf(edge!, 46, 80))).toBe(false);
  });

  it('stands on the ring round the champion on a phone', () => {
    const phone: EdgeView = { width: 844, height: 390, top: 30, right: 30, bottom: 46, left: 30 };
    const [m] = placeMarks([target(1400, 195)], phone, [], [], true);
    expect(m!.stands).toBe(false);
    expect(m!.x).toBeLessThan(phone.width - phone.right - 60);
  });

  it('puts the arrow round the label, the distance on the free side', () => {
    expect(wayAround(0, 46, 46)).toMatchObject({ y: 0, under: true });
    const down = wayAround(Math.PI / 2, 46, 46);
    expect(down.y).toBeCloseTo(34);
    expect(down.under).toBe(false);
    // Round a long word it follows its box.
    expect(wayAround(0, 110, 32).x).toBeCloseTo(66);
    expect(wayAround(-Math.PI / 2, 110, 32).y).toBeCloseTo(-27);
  });
});

describe('the way a label points', () => {
  it('is to its goal from where the label ended up, under the bar or past the edge', () => {
    // Straight below, the label pushed to the left of the bar: down and right.
    const below = { feet: { x: 640, y: 690, behind: false } };
    const angle = aimFrom({ x: 330, y: 650 }, below, VIEW, Math.PI / 2);
    expect(Math.cos(angle)).toBeGreaterThan(0.9);
    expect(Math.sin(angle)).toBeGreaterThan(0);
    const past = { feet: { x: 640, y: 1100, behind: false } };
    expect(aimFrom({ x: 640, y: 560 }, past, VIEW, Math.PI / 2)).toBeCloseTo(Math.PI / 2, 6);
    // Over the horizon: along its way.
    const hidden = { feet: { x: 1, y: 1, behind: false, hidden: true } };
    const way = aimFrom({ x: 1200, y: 360 }, hidden, VIEW, 0);
    expect(way).toBeCloseTo(0, 6);
  });

  it('is what the edge draws', () => {
    const [at] = placeMarks([target(640, 700)], VIEW, [PANEL], [BAR], false);
    expect(at?.stands).toBe(false);
    const to = Math.atan2(700 - at!.y, 640 - at!.x);
    expect(at!.angle).toBeCloseTo(to, 6);
  });
});

describe('the one line', () => {
  const low: EdgeRect = { left: 440, top: 430, right: 840, bottom: 490 };
  const up: EdgeRect = { left: 440, top: 170, right: 840, bottom: 230 };
  const body = (x: number, y: number): EdgeRect => ({
    left: x - 50,
    top: y - 120,
    right: x + 50,
    bottom: y,
  });

  it('stands clear of the champion it names, and stays put otherwise', () => {
    expect(lineIsHigh(false, low, up, null)).toBe(false);
    expect(lineIsHigh(false, low, up, body(200, 480))).toBe(false);
    expect(lineIsHigh(false, low, up, body(500, 480))).toBe(true);
    // Up there it stays while nothing drives it out.
    expect(lineIsHigh(true, low, up, body(200, 480))).toBe(true);
    expect(lineIsHigh(true, low, up, body(600, 260))).toBe(false);
    // In both: where it is.
    expect(lineIsHigh(false, low, up, { ...up, bottom: 480 })).toBe(false);
  });
});
