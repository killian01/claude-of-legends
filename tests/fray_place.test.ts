// Where a game's labels stand (src/ui/fray_place.ts): over their goal, out
// from under the panel, at the screen's edge once it is out of view.

import { describe, expect, it } from 'vitest';
import { type MarkTarget, placeMarks, standOver, wayAround } from '../src/ui/fray_place';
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
    expect(marks[0]!.angle).toBeCloseTo(-Math.PI / 2);
    expect(marks[2]!.angle).toBeCloseTo(0);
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
