// The 5v5's first steps on a short desktop window (ui/short_window.ts): the
// cards take the top band where the tall stack would reach the champion,
// and keep the tall stack where it clears it.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  BAR_BOTTOM_PX,
  barScale,
  FEET_BELOW_PX,
  MIN_BAR_SCALE,
  nameplateTop,
  SHORT_MAX_H_PX,
  SHORT_STEPS_H_PX,
  SHORT_TOP_PX,
  shortBarCss,
  shortWindow,
  shortWindowCss,
  stackBottom,
  TALL_STACK_BOTTOM_PX,
} from '../src/ui/short_window';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const hud = readFileSync(path.join(ROOT, 'src/ui/hud.ts'), 'utf8');
const ASIDE = '{ visibility: hidden; opacity: 0; transition: none; }';

describe('a short desktop window', () => {
  it('is told by the rows of layout at the interface size', () => {
    expect(shortWindow(321, 1)).toBe(true);
    expect(shortWindow(540, 1)).toBe(true);
    expect(shortWindow(657, 1)).toBe(true);
    expect(shortWindow(720, 1)).toBe(false);
    expect(shortWindow(1080, 1)).toBe(false);
    // A larger interface chosen by hand has fewer rows.
    expect(shortWindow(900, 1.5)).toBe(true);
    expect(shortWindow(0, 1)).toBe(false);
  });

  it("keeps the cards above the champion's nameplate at every height", () => {
    for (let h = 360; h <= 1440; h += 5) {
      const short = shortWindow(h, 1);
      expect(stackBottom(short), `height ${h}`).toBeLessThanOrEqual(nameplateTop(h));
    }
    // The tall stack would not, just under the line.
    expect(TALL_STACK_BOTTOM_PX).toBeGreaterThan(nameplateTop(SHORT_MAX_H_PX - 80));
    // On the shortest window seen, the first steps' card itself still does.
    expect(SHORT_TOP_PX + SHORT_STEPS_H_PX).toBeLessThanOrEqual(nameplateTop(321));
  });

  it('measures the tall stack the stylesheet draws', () => {
    expect(hud).toContain('.hud-steps.below { top: calc(206px');
    expect(TALL_STACK_BOTTOM_PX).toBe(206 + 72);
  });

  it('follows the window in the HUD, on a desktop and in the 5v5 only', () => {
    expect(hud).toContain('followShortWindow(root,');
    expect(hud).toContain('this.stopShort();');
    expect(hud).toContain("${shortWindowCss('" + ASIDE + "')}");
    const css = shortWindowCss(ASIDE);
    for (const line of css.trim().split('\n')) {
      if (line.startsWith('.hud')) expect(line).toContain('.hud.short:not(.compact):not(.royale)');
    }
  });

  it('puts the announcement in the top card place and the card aside under it', () => {
    const css = shortWindowCss(ASIDE);
    expect(css).toContain(`.hud-announce { top: calc(${SHORT_TOP_PX}px`);
    expect(css).toContain(`.announce-cover .hud-steps ${ASIDE}`);
    // With no steps showing, the lane card and the nudge are the top card.
    expect(css).toContain(`.announce-cover:not(:has(> .hud-steps.on)) > .hud-lane-card ${ASIDE}`);
    expect(css).toContain(`.announce-cover:not(:has(> .hud-steps.on)) > .hud-nudge ${ASIDE}`);
    // The opening countdown now shares the score and leaves the guide free.
    expect(hud).toContain('this.teamScore.setClock(clock, waveIn)');
    expect(hud).not.toContain('this.announceEl.textContent = `Minions spawn');
    expect(hud).toContain(
      '.hud.lanes.announce-cover > :is(.hud-steps, .hud-lane-card, .hud-nudge)',
    );
  });
});

// The bottom block as drawn at 812x321 in a 5v5: the timers, the bars, the
// level-up marks, the casting row and the items.
const BAR_H_812 = 184;

describe('the bottom block on a short desktop window', () => {
  const barTop = (h: number, barH: number): number => h - BAR_BOTTOM_PX - barH * barScale(h, barH);

  it("is drawn small enough that its top clears the champion's feet", () => {
    expect(barScale(321, BAR_H_812)).toBeLessThan(0.7);
    for (let h = 300; h <= 720; h += 3) {
      const s = barScale(h, BAR_H_812);
      if (s > MIN_BAR_SCALE) {
        expect(barTop(h, BAR_H_812), `height ${h}`).toBeGreaterThanOrEqual(
          h / 2 + FEET_BELOW_PX - 0.5,
        );
      }
    }
  });

  it('keeps its full size wherever it already clears the champion', () => {
    expect(barScale(540, BAR_H_812)).toBe(1);
    expect(barScale(720, BAR_H_812)).toBe(1);
    expect(barScale(1080, 200)).toBe(1);
    // A block that has not drawn yet, or no window, keeps its size.
    expect(barScale(321, 0)).toBe(1);
    expect(barScale(0, BAR_H_812)).toBe(1);
  });

  it('never shrinks past where its words still read', () => {
    expect(barScale(200, BAR_H_812)).toBe(MIN_BAR_SCALE);
    expect(MIN_BAR_SCALE).toBeGreaterThanOrEqual(0.6);
  });

  it('is drawn from its bottom edge, on a desktop only, in both modes', () => {
    const css = shortBarCss();
    expect(css).toContain('.hud.short:not(.compact) .hud-bottom');
    expect(css).not.toContain(':not(.royale)');
    expect(css).toContain('scale(var(--bar-scale, 1))');
    expect(css).toContain('transform-origin: bottom center');
    expect(hud).toContain(['$', '{shortBarCss()}'].join(''));
    expect(hud).toContain('followShortBar(root, bottom,');
    // The block's distance from the bottom edge is the stylesheet's.
    expect(hud).toContain(`left: 50%; bottom: ${BAR_BOTTOM_PX}px;`);
  });
});
