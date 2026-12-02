// The frame's progress between the world's last two states
// (src/game/tick_ease.ts): eased over the match time between them, so a
// connection given a snapshot every few ticks still sees its units walk
// the whole gap instead of sliding in one tick and standing still. Then the
// wiring in the match and watch screens and the renderer.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MAX_EASE_MS, TICK_MS, TickEase } from '../src/game/tick_ease';

describe('TickEase', () => {
  it('eases over one tick when the states are one tick apart', () => {
    const ease = new TickEase();
    ease.tick(1, 1000);
    ease.tick(1 + TICK_MS / 1000, 1050);
    expect(ease.gapS).toBeCloseTo(TICK_MS / 1000);
    expect(ease.alpha(1075)).toBeCloseTo(0.5);
    expect(ease.alpha(1100)).toBe(1);
  });

  it('eases over the whole gap when the states are five ticks apart', () => {
    const ease = new TickEase();
    ease.tick(2, 0);
    ease.tick(2.25, 250);
    expect(ease.gapS).toBeCloseTo(0.25);
    // Halfway through the gap, the units are halfway, not already there.
    expect(ease.alpha(250 + 125)).toBeCloseTo(0.5);
    expect(ease.alpha(250 + 50)).toBeCloseTo(0.2);
    expect(ease.alpha(250 + 250)).toBe(1);
  });

  it('shows a gap too long to ease at once, its speed read over the whole gap', () => {
    const ease = new TickEase();
    ease.tick(0, 0);
    ease.tick(2, 2000);
    expect(ease.gapS).toBeCloseTo(2);
    expect(ease.alpha(2000)).toBe(1);
    // Six ticks still ease.
    ease.tick(2 + MAX_EASE_MS / 1000, 3000);
    expect(ease.alpha(3000 + MAX_EASE_MS / 2)).toBeCloseTo(0.5);
  });

  it('eases over one tick on the first state, a repeat, or a clock that went back', () => {
    const ease = new TickEase();
    ease.tick(30, 0);
    expect(ease.gapS).toBeCloseTo(TICK_MS / 1000);
    ease.tick(30, 10);
    expect(ease.gapS).toBeCloseTo(TICK_MS / 1000);
    ease.tick(0.05, 20);
    expect(ease.gapS).toBeCloseTo(TICK_MS / 1000);
    expect(ease.alpha(20 + TICK_MS / 2)).toBeCloseTo(0.5);
  });

  it('never leaves [0, 1]', () => {
    const ease = new TickEase();
    ease.tick(1, 100);
    expect(ease.alpha(50)).toBe(0);
    expect(ease.alpha(10_000)).toBe(1);
  });
});

describe('the screens ease over the real gap', () => {
  const read = (p: string) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');

  it('the match and the watch screen tick a TickEase and render with its alpha', () => {
    for (const file of ['../src/game/boot.ts', '../src/game/spectate.ts']) {
      const src = read(file);
      expect(src, file).toMatch(/new TickEase\(\)/);
      expect(src, file).toMatch(/\.tick\(world\.time, performance\.now\(\)\)/);
      expect(src, file).toMatch(/ease\.alpha\(now\)/);
      expect(src, file).toMatch(/renderer\.onSimTick\(\w+\.gapS\)/);
      expect(src, file).not.toMatch(/\/ TICK_MS\)/);
    }
  });

  it('the renderer reads a walking speed over the gap, not one tick', () => {
    const src = read('../src/render/renderer.ts');
    expect(src).toMatch(/onSimTick\(gapS = DT\)/);
    expect(src).not.toMatch(/\/ DT\b/);
    // The own champion's step is the prediction's, one tick long.
    expect(src).toMatch(/const stepS = ahead \? DT : this\.tickGapS;/);
    expect(read('../src/render/planet_stage.ts')).not.toMatch(/\/ DT\b/);
  });
});
