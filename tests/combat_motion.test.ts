import { describe, expect, it } from 'vitest';
import { blendMotion, RECOVERY_MS, strideStep, swingPose } from '../src/render/combat_motion';

describe('combat motion', () => {
  for (const windup of [10, 125, 350]) {
    it(`peaks at the ${windup}ms strike and settles`, () => {
      expect(swingPose(0, windup)).toBe(0);
      expect(swingPose(windup / 2, windup)).toBeLessThan(0);
      expect(swingPose(windup, windup)).toBe(1);
      expect(swingPose(windup + RECOVERY_MS / 2, windup)).toBeCloseTo(0.5);
      expect(swingPose(windup + RECOVERY_MS, windup)).toBe(0);
    });
  }

  it('keeps the same turn and stride through different frame rates', () => {
    expect(1 - blendMotion(60, 70)).toBeCloseTo((1 - blendMotion(15, 70)) ** 4);
    expect(strideStep(3, 60)).toBeCloseTo(4 * strideStep(3, 15));
    expect(strideStep(2, 60)).toBeCloseTo(strideStep(4, 30));
    expect(strideStep(0, 60)).toBe(0);
    expect(strideStep(300, 1000)).toEqual(strideStep(6, 100));
  });
});
