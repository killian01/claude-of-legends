// The 5v5's card stands clear of the fight (src/ui/card_place.ts): the tower
// that aims at the champion, the enemy being fought and the frame of its name
// and health stay in view, on a desktop and on a phone.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  CARD_PLACES,
  type CardPlace,
  cardBoxes,
  cardPlaceCss,
  FRAME_TOP_PX,
  frameBox,
  keptUnits,
  placeCard,
  unitBox,
} from '../src/ui/card_place';
import { overlaps } from '../src/ui/royale_layout';
import { nameplateTop } from '../src/ui/short_window';

const SCREENS = [
  { name: 'phone', w: 844, h: 390, phone: true },
  { name: 'small phone', w: 667, h: 375, phone: true },
  { name: 'small window', w: 960, h: 540, phone: false },
  { name: 'laptop', w: 1280, h: 720, phone: false },
  { name: 'desktop', w: 1920, h: 1080, phone: false },
];

// A tower drawn with its plate `dx` from the middle, its top at `y`.
const tower = (w: number, dx: number, y: number) =>
  unitBox({ x: w / 2 + dx - 10, y: y + 190 }, { x: w / 2 + dx, y }, 1);

describe("the 5v5's card", () => {
  it.each(SCREENS)('keeps the open frame in view, $name', ({ w, phone }) => {
    const boxes = cardBoxes(w, phone);
    expect(overlaps(boxes.top, frameBox(w))).toBe(true);
    const place = placeCard('top', boxes, [frameBox(w)]);
    expect(place).toBe('left');
    expect(overlaps(boxes[place], frameBox(w))).toBe(false);
  });

  it.each(SCREENS)('keeps a tower ahead in view, straight up or to the right, $name', (s) => {
    const boxes = cardBoxes(s.w, s.phone);
    for (const dx of [0, 60, 130]) {
      const box = tower(s.w, dx, 100);
      const place = placeCard('top', boxes, [box, frameBox(s.w)]);
      expect(overlaps(boxes[place], box)).toBe(false);
      expect(overlaps(boxes[place], frameBox(s.w))).toBe(false);
    }
  });

  it('goes to the right of a tower on the left', () => {
    for (const s of SCREENS.filter((x) => x.w >= 844)) {
      const boxes = cardBoxes(s.w, s.phone);
      expect(placeCard('top', boxes, [tower(s.w, -130, 100)])).toBe('right');
    }
  });

  it('stays where it is while nothing is covered, and never swaps for little', () => {
    const boxes = cardBoxes(1280, false);
    for (const place of CARD_PLACES) expect(placeCard(place, boxes, [])).toBe(place);
    // Everything covered alike: no place is worth a move.
    const all = { left: 0, top: 0, right: 1280, bottom: 720 };
    for (const place of ['left', 'right'] as CardPlace[])
      expect(placeCard(place, boxes, [all])).toBe(place);
  });

  it('keeps to the screen and over the champion itself', () => {
    for (const s of SCREENS)
      for (const box of Object.values(cardBoxes(s.w, s.phone))) {
        expect(box.left).toBeGreaterThanOrEqual(0);
        expect(box.right).toBeLessThanOrEqual(s.w);
        expect(box.right).toBeGreaterThan(box.left);
        // Under the champion's plate only beside it, never on it.
        const plate = {
          left: s.w / 2 - 40,
          right: s.w / 2 + 40,
          top: nameplateTop(s.h),
          bottom: s.h,
        };
        expect(overlaps(box, plate)).toBe(false);
      }
  });

  it('keeps in view the enemy fought and the tower in reach, and nothing else', () => {
    const self = { team: 0, pos: { x: 0, z: 0 }, radius: 0.5 };
    const unit = (id: number, kind: string, team: number, x: number, more = {}) => ({
      id,
      kind,
      team,
      dead: false,
      pos: { x, z: 0 },
      radius: kind === 'tower' ? 1.5 : 0.5,
      stats: { attackRange: 8 },
      ...more,
    });
    const units = [
      unit(1, 'champion', 1, 5),
      unit(2, 'champion', 1, 4),
      unit(3, 'tower', 1, 9),
      unit(4, 'tower', 1, 40),
      unit(5, 'tower', 0, 3),
      unit(6, 'tower', 1, 9, { dead: true }),
      unit(7, 'tower', 1, 9, { neutral: true }),
    ];
    expect(keptUnits(self, units, 1)).toEqual([1, 3]);
    expect(keptUnits(self, units, null)).toEqual([3]);
  });

  it("is what the HUD wears, with a phone's lines beside the frame too", () => {
    const hud = readFileSync(new URL('../src/ui/hud.ts', import.meta.url), 'utf8');
    expect(hud).toContain(`\${cardPlaceCss()}`);
    const frame = /\.hud-target \{\s*position: absolute; top: (\d+)px/.exec(hud)?.[1];
    expect(Number(frame)).toBe(FRAME_TOP_PX);
    for (const place of ['left', 'right'])
      expect(hud).toContain(`classList.toggle('cards-${place}'`);
    expect(cardPlaceCss()).toContain(
      '.hud.compact.lanes:not(.fray):has(> .hud-target.open) > :is(.hud-announce, .hud-toast) {',
    );
  });

  it("holds a phone's controls hint, and its clock, while the card is in its corner", () => {
    const hud = readFileSync(new URL('../src/ui/hud.ts', import.meta.url), 'utf8');
    expect(hud).toContain(
      '.hud.compact:is(.cards-left, :has(.hud-steps.on)) .hud-hints { visibility: hidden; }',
    );
    expect(hud).toContain('this.nudgeBlocked() || this.cardOverHints(),');
  });
});
