// Where the battle royale's HUD puts what comes and goes on a desktop
// (src/ui/royale_layout.ts): the notices' lane and the first steps' card
// keep off the champion, the bar, the hints and the top line at every size
// the playtest looked at (960x540 stacked the loot, "Completed:" and the
// level on the champion, and the card covered the first fight).

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ITEMS } from '../src/sim/content/items';
import {
  ANNOUNCE_Z,
  announceBox,
  announceMaxWidthCss,
  announceWidth,
  barHalfWidth,
  COMPACT_ANNOUNCE_TOP_PX,
  COMPACT_DONE_MAX_W_PX,
  COMPACT_MAP_TOP_PX,
  COMPACT_MAP_W_PX,
  COMPACT_MENU_RIGHT_PX,
  COMPACT_STEPS_TOP_PX,
  COMPACT_UNDER_STEPS_GAP_PX,
  COMPACT_UNDER_TARGET_LINE_PX,
  COMPACT_UNDER_TARGET_PX,
  championBox,
  compactAnnounceBox,
  compactNoteWidth,
  compactStepsBox,
  compactToastBox,
  compactUnderStepsBox,
  FEED_MAX_W_PX,
  FEED_NAME_MAX_W_PX,
  feedBox,
  HINTS_TOP_PX,
  MODAL_Z,
  notesLane,
  overlaps,
  type ScreenBox,
  SIDE_MARGIN_PX,
  SPOT_FADE_MS,
  STEPS_CLEAR_MIDDLE_PX,
  slainBox,
  spotCoverMs,
  stepsBox,
  stepsWidth,
  topLineBox,
  WASH_Z,
  WORDS_EM_PER_CHAR,
} from '../src/ui/royale_layout';
import { BUILD_COMPLETE, completedText } from '../src/ui/royale_text';
import { nameplateTop } from '../src/ui/short_window';
import { blockedFlightLine } from '../src/ui/unlearned_line';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// The desktops played at interface size 1 (ui_scale: 1 up to 1080 rows).
const SIZES: readonly [number, number][] = [
  [960, 540],
  [1159, 652],
  [1160, 652],
  [1280, 720],
  [1366, 768],
  [1920, 1080],
];

// The top line (the Dusk, the count, the leader's badge) at the top center.
const topLine = (w: number): ScreenBox => ({
  left: w / 2 - 130,
  top: 0,
  right: w / 2 + 130,
  bottom: 100,
});
// The bar with its bars, slots and loot row at the bottom center.
const bar = (w: number, h: number): ScreenBox => ({
  left: w / 2 - barHalfWidth(w),
  top: h - 175,
  right: w / 2 + barHalfWidth(w),
  bottom: h,
});
// The hints at the bottom left.
const hints = (h: number): ScreenBox => ({
  left: 12,
  top: h - HINTS_TOP_PX,
  right: 252,
  bottom: h,
});

describe('the notices lane', () => {
  for (const [w, h] of SIZES) {
    it(`stands off the champion, the bar and the hints at ${w}x${h}`, () => {
      const lane = notesLane(w, h);
      expect(overlaps(lane, championBox(w, h))).toBe(false);
      expect(overlaps(lane, bar(w, h))).toBe(false);
      expect(overlaps(lane, hints(h))).toBe(false);
      expect(lane.left).toBeGreaterThanOrEqual(SIDE_MARGIN_PX);
      // Room for a loot line that wraps once.
      expect(lane.right - lane.left).toBeGreaterThanOrEqual(260);
      expect(lane.top).toBeGreaterThan(0);
    });
  }
});

describe("the first steps' card", () => {
  for (const [w, h] of SIZES) {
    it(`stands at the top left, off the champion and the top line, at ${w}x${h}`, () => {
      const card = stepsBox(w);
      expect(overlaps(card, championBox(w, h))).toBe(false);
      expect(overlaps(card, topLine(w))).toBe(false);
      expect(overlaps(card, notesLane(w, h))).toBe(false);
      expect(card.right).toBeLessThanOrEqual(w / 2 - STEPS_CLEAR_MIDDLE_PX + 12);
      expect(stepsWidth(w)).toBeGreaterThanOrEqual(260);
    });
  }
});

describe("a phone's first steps' card", () => {
  // The phones played, held sideways, at interface size 1.
  const PHONES: readonly [number, number][] = [
    [844, 390],
    [812, 375],
  ];
  for (const [w, h] of PHONES) {
    it(`stands under the top line, above the champion, off the map at ${w}x${h}`, () => {
      const card = compactStepsBox(w);
      // The map at the top right, 12 px in; the Menu column at the left,
      // from under the card's band down.
      const map = {
        left: w - 12 - COMPACT_MAP_W_PX,
        top: COMPACT_MAP_TOP_PX,
        right: w,
        bottom: 175,
      };
      const menu = { left: 0, top: card.bottom, right: COMPACT_MENU_RIGHT_PX, bottom: h };
      // One line clears the champion's nameplate on every phone, the
      // longest lines' two on the one most played.
      expect(overlaps(compactStepsBox(w, 1), championBox(w, h))).toBe(false);
      if (h >= 390) expect(overlaps(card, championBox(w, h))).toBe(false);
      expect(overlaps(card, topLineBox(w, true))).toBe(false);
      expect(overlaps(card, map)).toBe(false);
      expect(overlaps(card, menu)).toBe(false);
      // Wide enough that most lines take one row.
      expect(card.right - card.left).toBeGreaterThanOrEqual(580);
    });
  }

  it('is drawn where the box says, its label left out', () => {
    const css = readFileSync(path.join(ROOT, 'src/ui/hud.ts'), 'utf8');
    expect(css).toContain(
      '.hud.compact .hud-steps, .hud.compact .hud-steps.below {\n' +
        // The stylesheet's own placeholder, as written in ui/hud.ts.
        `  top: calc(\${COMPACT_STEPS_TOP_PX}px`,
    );
    expect(css).toMatch(/\.hud\.compact \.hud-steps-words b \{ display: none; \}/);
    expect(COMPACT_STEPS_TOP_PX).toBeGreaterThanOrEqual(topLineBox(844, true).bottom);
  });

  // The 5v5: a target's frame open at the top, the line or the card under it
  // and over the champion's nameplate.
  it('stands under an open target frame, and so does an announcement', () => {
    const css = readFileSync(path.join(ROOT, 'src/ui/hud.ts'), 'utf8');
    const frame = Number(/\.hud-target \{\s*position: absolute; top: (\d+)px/.exec(css)?.[1]);
    // A 38 px picture, 6 px round it and the border.
    expect(COMPACT_UNDER_TARGET_PX).toBeGreaterThanOrEqual(frame + 38 + 2 * 7);
    expect(COMPACT_UNDER_TARGET_PX + COMPACT_UNDER_TARGET_LINE_PX).toBeLessThan(nameplateTop(390));
    for (const what of ['.hud-announce', '.hud-steps'])
      expect(css).toContain(`.hud.compact:not(.royale):has(> .hud-target.open) > ${what} {`);
  });

  // "+5 points. You are on the ladder" and "The Dusk closes" were drawn
  // across the card's words: the announcement stands in its band, so the
  // card steps aside while a line shows, as for the spotlight.
  for (const [w] of PHONES) {
    it(`steps aside while an announcement shows in its band at ${w} wide`, () => {
      expect(overlaps(compactAnnounceBox(w), compactStepsBox(w, 1))).toBe(true);
      expect(overlaps(compactAnnounceBox(w), topLineBox(w, true))).toBe(false);
      const css = readFileSync(path.join(ROOT, 'src/ui/hud.ts'), 'utf8');
      expect(css).toContain(
        // The stylesheet's own placeholder, as written in ui/hud.ts.
        `.hud.compact.royale .hud-announce { top: \${COMPACT_ANNOUNCE_TOP_PX}px; }`,
      );
      expect(css).toContain(
        '.hud.compact.announce-cover .hud-steps { visibility: hidden; opacity: 0; ' +
          'transition: none; }',
      );
      expect(COMPACT_ANNOUNCE_TOP_PX).toBeGreaterThanOrEqual(topLineBox(w, true).bottom);
    });
  }
});

describe("a phone's lane card under the first steps in the 5v5", () => {
  // The card stacked under the lane card stood from 146 to 190 px at
  // 844x390, over the champion; now the card keeps its band at the top
  // and the lane card (or the nudge) stands under it.
  for (const [w, h] of [
    [844, 390],
    [812, 375],
  ] as const) {
    for (const lines of [1, 2] as const) {
      it(`stands under a ${lines}-line card, clear of it, at ${w}x${h}`, () => {
        const steps = compactStepsBox(w, lines);
        const lane = compactUnderStepsBox(w, lines);
        expect(overlaps(steps, lane)).toBe(false);
        expect(lane.top - steps.bottom).toBe(COMPACT_UNDER_STEPS_GAP_PX);
        // Still above the champion's middle, where the card used to stand.
        expect(lane.bottom).toBeLessThan(h / 2 - 30);
        if (lines === 1) expect(overlaps(steps, championBox(w, h))).toBe(false);
      });
    }
  }

  it('is drawn where the box says, the card at its own height', () => {
    const css = readFileSync(path.join(ROOT, 'src/ui/hud.ts'), 'utf8');
    expect(css).toContain('.hud.compact:has(> .hud-steps.on) > .hud-lane-card,');
    expect(css).toContain('.hud.compact:has(> .hud-steps.on) > .hud-nudge {');
    // The stylesheet's own placeholder, as written in ui/hud.ts.
    expect(css).toContain(`var(--steps-h, \${COMPACT_STEPS_H_PX[1]}px)`);
    expect(css).toContain("this.rootEl.style.setProperty('--steps-h'");
    // The old 5v5 phone places, at 96 and stacked at 146, are gone.
    expect(css).not.toContain('.hud.compact .hud-steps.below { top: calc(146px');
    expect(css).not.toContain('.hud.compact .hud-steps { top: calc(96px');
  });
});

describe('the announcement', () => {
  for (const [w, h] of SIZES) {
    it(`keeps clear of a four-line feed, the card, the champion and the top line at ${w}x${h}`, () => {
      // "You took down Rushlantern" ran under the feed at 960x540.
      const call = announceBox(w);
      expect(overlaps(call, feedBox(w))).toBe(false);
      expect(overlaps(call, stepsBox(w))).toBe(false);
      expect(overlaps(call, championBox(w, h))).toBe(false);
      expect(overlaps(call, topLine(w))).toBe(false);
      expect(overlaps(call, slainBox(w, h))).toBe(false);
      // Room for "You took down" and a name on a line.
      expect(announceWidth(w)).toBeGreaterThanOrEqual(300);
    });
  }

  it('takes the width the stylesheet gives it', () => {
    const css = announceMaxWidthCss();
    for (const [w] of SIZES) {
      const js = css
        .replace(/calc\(/g, '(')
        .replace(/max\(/g, 'Math.max(')
        .replace(/min\(/g, 'Math.min(')
        .replace(/100%/g, String(w))
        .replace(/50%/g, String(w / 2))
        .replace(/px/g, '');
      expect(new Function(`return ${js};`)()).toBeCloseTo(announceWidth(w));
    }
  });

  it('stands over the wash of a death and under the modal screens', () => {
    // SLAIN dimmed "Two Seedfalls have landed" under it.
    expect(ANNOUNCE_Z).toBeGreaterThan(WASH_Z);
    expect(ANNOUNCE_Z).toBeLessThan(MODAL_Z);
    // The numbers the HUD's stylesheet gives the wash and the modals.
    const hud = readFileSync(path.join(ROOT, 'src/ui/hud.ts'), 'utf8');
    const z = (selector: string): number => {
      const at = hud.indexOf(`${selector} {`);
      const body = hud.slice(at, hud.indexOf('}', at));
      return Number(/z-index: (\d+);/.exec(body)?.[1]);
    };
    expect(z('.hud-overlay')).toBe(WASH_Z);
    expect(z('.hud-overlay.modal')).toBe(MODAL_Z);
    expect(hud).toContain(['z-index: $', '{ANNOUNCE_Z}'].join(''));
  });
});

describe('the feed', () => {
  it('holds a line of two cut names and their bot marks in its column', () => {
    // Padding and border, two names with a gap and a bot mark each, the
    // ">" with its gaps.
    const bot = 30;
    const line = 18 + 2 + 2 * (FEED_NAME_MAX_W_PX + 4 + bot) + 6 + 8 + 6;
    expect(line).toBeLessThanOrEqual(FEED_MAX_W_PX);
  });
});

describe("a phone's spotlight and the first steps' card", () => {
  it('keeps the card away from the call until the word has faded', () => {
    for (const hold of [2600, 3000, 3800]) {
      expect(spotCoverMs(hold)).toBeGreaterThanOrEqual(hold + SPOT_FADE_MS);
    }
  });
});

describe("a phone's finished item line", () => {
  it('fits on one line for every finished item ("Completed: Doombrand · Deathmark")', () => {
    const lines = Object.values(ITEMS)
      .map((d) => completedText(d, true))
      .filter((t): t is string => t !== null);
    expect(lines.length).toBeGreaterThan(0);
    for (const text of [...lines, BUILD_COMPLETE]) {
      expect(compactNoteWidth(text), text).toBeLessThanOrEqual(COMPACT_DONE_MAX_W_PX);
    }
  });
});

// A refused press's toast stood 196 px up from the bottom, as on a desktop:
// at 844x390 a wide band right across the champion for its whole hold, so
// pressing a blocked Blazing Jab again near a ledge kept the champion
// covered. On a phone it stands in the first steps' band instead.
describe("a phone's toast", () => {
  for (const [w, h] of [
    [844, 390],
    [812, 375],
  ] as const) {
    it(`stands above the champion, off the top line and the map at ${w}x${h}`, () => {
      const toast = compactToastBox(w);
      // The longest toast, the blocked flight's line, in one line at 12 px.
      const longest = blockedFlightLine('Blazing Jab').length * 12 * WORDS_EM_PER_CHAR + 20;
      expect(longest).toBeLessThan(toast.right - toast.left);
      const map = {
        left: w - 12 - COMPACT_MAP_W_PX,
        top: COMPACT_MAP_TOP_PX,
        right: w,
        bottom: 175,
      };
      expect(overlaps(compactToastBox(w, 1), championBox(w, h))).toBe(false);
      if (h >= 390) expect(overlaps(toast, championBox(w, h))).toBe(false);
      expect(overlaps(toast, topLineBox(w, true))).toBe(false);
      expect(overlaps(toast, map)).toBe(false);
      // The card it stands over steps aside while it shows.
      expect(overlaps(toast, compactStepsBox(w, 1))).toBe(true);
    });
  }

  it('is drawn where the box says, and the card steps aside', () => {
    const css = readFileSync(path.join(ROOT, 'src/ui/hud.ts'), 'utf8');
    expect(css).toContain(
      '.hud.compact .hud-toast {\n' +
        // The stylesheet's own placeholder, as written in ui/hud.ts.
        `  top: calc(\${COMPACT_STEPS_TOP_PX}px`,
    );
    expect(css).toContain(
      '.hud.compact.toast-cover .hud-steps { visibility: hidden; opacity: 0; transition: none; }',
    );
    expect(css).toMatch(/classList\.add\('toast-cover'\)/);
    expect(css).toMatch(/classList\.remove\('toast-cover'\)/);
  });
});
