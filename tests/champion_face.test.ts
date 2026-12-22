import { describe, expect, it } from 'vitest';
import { CHAMPIONS } from '../src/sim/content/champions';
import { facePlace } from '../src/ui/champion_face';

describe("a champion's face in a small round picture", () => {
  it('fills the square for every champion, one not placed yet too', () => {
    for (const id of [...Object.keys(CHAMPIONS), 'somebody new']) {
      const { width, left, top } = facePlace(id);
      expect([id, width >= 200 && width <= 400]).toEqual([id, true]);
      // No edge of the picture shows inside the square.
      for (const [at, size] of [
        [left, width],
        [top, (width * 4) / 3],
      ] as const)
        expect([id, at <= 0 && at + size >= 100]).toEqual([id, true]);
    }
  });

  it('looks at the middle of the face', () => {
    const { width, left, top } = facePlace('vesk');
    expect(((50 - left) / width) * 100).toBeCloseTo(30);
    expect(((50 - top) / ((width * 4) / 3)) * 100).toBeCloseTo(51);
  });
});
