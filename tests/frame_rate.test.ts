// The page's frame rate for the seat report (src/game/frame_rate.ts): the
// frames a second painted between two probe echoes, over the time they
// were painted in, nothing on the first call, nothing while the tab is
// hidden, and a tab hidden for most of the window not read as slow. And
// the screen's refresh for the quality ladder, read off the frames the
// page paints from its start, the menus' light ones included.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let painters: ((at: number) => void)[] = [];
let hidden = false;
let clock = 0;
// What the page listens to on the document (the tab going away or back).
let heard: Record<string, (() => void)[]> = {};
const tabTurns = (away: boolean): void => {
  hidden = away;
  for (const fn of heard.visibilitychange ?? []) fn();
};

beforeEach(() => {
  painters = [];
  hidden = false;
  clock = 0;
  vi.stubGlobal('requestAnimationFrame', (cb: (at: number) => void) => {
    painters.push(cb);
    return painters.length;
  });
  heard = {};
  vi.stubGlobal('document', {
    get hidden() {
      return hidden;
    },
    addEventListener: (kind: string, fn: () => void) => {
      heard[kind] = [...(heard[kind] ?? []), fn];
    },
  });
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// `n` frames painted `every` ms apart.
function paint(n: number, every: number): void {
  for (let i = 0; i < n; i++) {
    clock += every;
    const cb = painters.shift();
    cb?.(clock);
  }
}

describe('the longest the page stood still', () => {
  it('is the longest wait between two paints since the last read', async () => {
    const { longestGap } = await import('../src/game/frame_rate');
    // Before the first paint there is nothing to say.
    expect(longestGap(clock)).toBeNull();
    paint(30, 16);
    expect(longestGap(clock)).toBe(16);
    paint(10, 16);
    paint(1, 2900);
    paint(10, 16);
    expect(longestGap(clock)).toBe(2900);
    // Read and forgotten: the next stretch starts from nothing.
    paint(5, 20);
    expect(longestGap(clock)).toBe(20);
  });

  it('counts a freeze still running when the probe is answered', async () => {
    const { longestGap } = await import('../src/game/frame_rate');
    longestGap(clock);
    paint(10, 16);
    // The page froze, and the echo is written before the paint that ends it.
    clock += 3100;
    expect(longestGap(clock)).toBe(3100);
  });

  it('says nothing of a wait the tab spent in the background', async () => {
    const { longestGap } = await import('../src/game/frame_rate');
    longestGap(clock);
    paint(10, 16);
    tabTurns(true);
    clock += 40_000;
    expect(longestGap(clock)).toBeNull();
    tabTurns(false);
    // Back: the first paint closes a wait that was the browser's doing.
    expect(longestGap(clock)).toBeNull();
    paint(1, 16);
    paint(10, 16);
    expect(longestGap(clock)).toBe(16);
  });
});

describe("the page's frame rate", () => {
  it('counts the frames painted between two reads, in frames a second', async () => {
    const { frameRate } = await import('../src/game/frame_rate');
    expect(frameRate(clock)).toBeNull();
    paint(30, 1000 / 30);
    expect(frameRate(clock)).toBe(30);
    paint(120, 1000 / 60);
    expect(frameRate(clock)).toBe(60);
  });

  it('says nothing while the tab is hidden, nor after under half a second', async () => {
    const { frameRate } = await import('../src/game/frame_rate');
    frameRate(clock);
    paint(10, 20);
    expect(frameRate(clock)).toBeNull();
    paint(20, 50);
    hidden = true;
    expect(frameRate(clock)).toBeNull();
    hidden = false;
    paint(45, 1000 / 45);
    expect(frameRate(clock)).toBe(45);
  });

  it('reads a tab hidden for most of the window at the rate it drew', async () => {
    const { frameRate } = await import('../src/game/frame_rate');
    frameRate(clock);
    paint(60, 1000 / 60);
    // Four seconds behind another tab: no frame, then the first one back.
    tabTurns(true);
    clock += 4000;
    tabTurns(false);
    paint(1, 1000 / 60);
    expect(frameRate(clock)).toBe(60);
  });

  it('counts a frame that took over a second with the tab in view', async () => {
    const { frameRate } = await import('../src/game/frame_rate');
    frameRate(clock);
    paint(1, 16);
    // A page drawing in software: a frame every second and a half, and a
    // few quick intervals between them. Those alone read as sixty.
    for (let i = 0; i < 4; i++) {
      paint(1, 1500);
      paint(2, 1000 / 60);
    }
    const rate = frameRate(clock);
    expect(rate).not.toBeNull();
    expect(rate!).toBeCloseTo(12 / (4 * 1.5 + 8 / 60), 1);
    expect(rate!).toBeLessThan(3);
  });

  it('leaves out a wait no frame can have lasted: a computer that slept', async () => {
    const { frameRate } = await import('../src/game/frame_rate');
    frameRate(clock);
    paint(60, 1000 / 60);
    paint(1, 45_000);
    paint(60, 1000 / 60);
    expect(frameRate(clock)).toBe(60);
  });
});

describe('a match page leaving frames out to read its snapshots', () => {
  it('counts the frames drawn, not those it left out', async () => {
    const { frameRate } = await import('../src/game/frame_rate');
    const { pageYield, YIELD_RULES } = await import('../src/game/draw_yield');
    frameRate(clock);
    // A drawn frame takes 330 ms, a frame left out comes back in 20.
    let drawn = 0;
    let spent = 0;
    for (let i = 0; i < 300; i++) {
      pageYield.heard(3000, clock);
      const draws = pageYield.draws(clock);
      if (draws) drawn++;
      const dt = draws ? 330 : 20;
      spent += dt;
      paint(1, dt);
    }
    expect(pageYield.yielded).toBeGreaterThan(drawn);
    expect(spent).toBeGreaterThan(5 * YIELD_RULES.longestMs);
    const rate = frameRate(clock);
    expect(rate).not.toBeNull();
    expect(rate!).toBeCloseTo((drawn * 1000) / spent, 0);
  });
});

describe('a clock read in sixtieths of a second', () => {
  it('counts the frames that read the time of the one before', async () => {
    // Firefox with privacy.resistFingerprinting (2026-10-11, Firefox 157):
    // every refresh of a 60 Hz screen painted, one interval in nine read 0
    // and the next 33.3.
    const { frameRate, screenRefresh } = await import('../src/game/frame_rate');
    frameRate(clock);
    const step = 1000 / 60;
    for (let i = 0; i < 120; i++) {
      const pattern = i % 9 === 7 ? 0 : i % 9 === 8 ? 2 * step : step;
      clock += pattern;
      painters.shift()?.(clock);
    }
    expect(frameRate(clock)).toBeCloseTo(60, 0);
    expect(screenRefresh()).toBeCloseTo(60, 0);
  });
});

describe("the screen's refresh", () => {
  it('is read off the frames painted from the start, and never lowered', async () => {
    const { screenRefresh, watchFrames } = await import('../src/game/frame_rate');
    expect(screenRefresh()).toBeNull();
    watchFrames();
    watchFrames();
    // The menus, light: every refresh of a 60 Hz screen painted.
    paint(40, 1000 / 60);
    expect(screenRefresh()).toBeCloseTo(60, 0);
    // A match on a weak GPU, every frame two refreshes: a 30 Hz screen's
    // cadence, which does not take the 60 back.
    paint(300, 2000 / 60);
    expect(screenRefresh()).toBeCloseTo(60, 0);
    // One loop, however often it was asked for.
    expect(painters.length).toBe(1);
  });

  it('is the common divisor of the intervals, however slow the frames', async () => {
    const { refreshHz } = await import('../src/game/frame_rate');
    const p = 1000 / 60;
    expect(refreshHz([p, p, p, p, p, p])).toBeCloseTo(60, 0);
    expect(refreshHz([2 * p, 3 * p, 2 * p, 2 * p, 3 * p, 2 * p])).toBeCloseTo(60, 0);
    // With the browser's jitter of a few tenths of a millisecond, or its
    // clock rounding to the millisecond, at 60 frames a second and at 45.
    expect(refreshHz([33.2, 50.1, 33.4, 16.6, 33.3, 49.9, 33.5])).toBeCloseTo(60, 0);
    expect(refreshHz([16, 17, 17, 16, 17, 17, 16, 17, 17, 16])).toBeCloseTo(60, 0);
    expect(refreshHz([16, 17, 33, 17, 17, 34, 16, 17, 33, 17, 16, 34])).toBeCloseTo(60, 0);
    const q = 1000 / 144;
    expect(refreshHz([7 * q, 8 * q, 7 * q, 7 * q, 8 * q, 7 * q])).toBeCloseTo(144, 0);
    expect(refreshHz([20, 20, 40, 20, 20, 20])).toBeCloseTo(50, 0);
    expect(refreshHz([500, 1000, 500, 500, 1000])).toBeCloseTo(2, 5);
  });

  it('is not made up from intervals that share no divisor, or too few', async () => {
    const { refreshHz } = await import('../src/game/frame_rate');
    expect(refreshHz([23.7, 31.1, 27.9, 35.3, 29.4, 26.2, 33.8, 24.5])).toBeNull();
    expect(refreshHz([16.7, 16.7])).toBeNull();
  });

  it('is nothing until enough frames were painted', async () => {
    const { frameRate, screenRefresh } = await import('../src/game/frame_rate');
    frameRate(clock);
    paint(10, 1000 / 60);
    expect(screenRefresh()).toBeNull();
  });
});
