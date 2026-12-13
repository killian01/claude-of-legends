import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DrawYield, YIELD_RULES } from '../src/game/draw_yield';

// Frames every `frameMs` from `from` to `until`, the lag told by `behind`
// at each frame (null: nothing heard). Returns the times of the frames drawn.
function frames(
  y: DrawYield,
  from: number,
  until: number,
  frameMs: number,
  behind: (now: number) => number | null,
): { drawn: number[]; left: number[] } {
  const drawn: number[] = [];
  const left: number[] = [];
  for (let now = from; now <= until; now += frameMs) {
    const b = behind(now);
    if (b !== null) y.heard(b, now);
    (y.draws(now) ? drawn : left).push(now);
  }
  return { drawn, left };
}

describe('DrawYield', () => {
  it('a page drawing smoothly draws every frame, however late its snapshots', () => {
    const y = new DrawYield();
    const { left } = frames(y, 0, 10_000, 16, () => 5000);
    expect(left).toEqual([]);
  });

  it('a slow page whose snapshots arrive on time draws every frame', () => {
    const y = new DrawYield();
    const { left } = frames(y, 0, 10_000, 330, () => 30);
    expect(left).toEqual([]);
  });

  it('a slow page reading its snapshots seconds late leaves frames out', () => {
    const y = new DrawYield();
    // A drawn frame takes 330 ms; a frame left out comes back in 20.
    let now = 0;
    let drawn = 0;
    let left = 0;
    let lastDrawn = 0;
    let longest = 0;
    while (now < 10_000) {
      y.heard(3000, now);
      if (y.draws(now)) {
        drawn++;
        longest = Math.max(longest, now - lastDrawn);
        lastDrawn = now;
        now += 330;
      } else {
        left++;
        now += 20;
      }
    }
    expect(left).toBeGreaterThan(0);
    expect(y.yielded).toBe(left);
    // Never a second without a frame drawn.
    expect(drawn).toBeGreaterThanOrEqual(8);
    expect(longest).toBeLessThanOrEqual(YIELD_RULES.longestMs + 330);
  });

  it('the first frame is drawn: nothing is known of its cost yet', () => {
    const y = new DrawYield();
    y.heard(9000, 0);
    expect(y.draws(0)).toBe(true);
  });

  it('a lag heard long ago, or cleared with its screen, leaves nothing out', () => {
    const stale = new DrawYield();
    stale.heard(5000, 0);
    const a = frames(stale, YIELD_RULES.heardMs + 1, 8000, 330, () => null);
    expect(a.left).toEqual([]);

    const done = new DrawYield();
    frames(done, 0, 2000, 330, () => 5000);
    done.clear();
    const b = frames(done, 2330, 6000, 330, () => null);
    expect(b.left).toEqual([]);
  });
});

// The online match screens tell the page's yield (src/main.ts), and the
// match's frame loops ask it.
describe('the frame loops ask the yield', () => {
  for (const file of ['../src/game/boot.ts', '../src/game/spectate.ts']) {
    it(file, () => {
      const src = readFileSync(new URL(file, import.meta.url), 'utf8');
      expect(src).toMatch(/renderer\.render\([^;]*pageYield\.draws\(now\)\)/);
    });
  }
});
