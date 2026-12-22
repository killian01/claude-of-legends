// The photo stage's lens (src/dev/photo_lens.ts): its samples cover the
// lens and the pixel, a point in focus stays put whatever the sample, a
// film's camera lands on its keys, and the film gives back what it took.

import { describe, expect, it } from 'vitest';
import {
  along,
  between,
  Film,
  lensPoints,
  pixelPoints,
  type View,
  windowShift,
} from '../src/dev/photo_lens';

const near: View = { eye: [0, 2, -8], look: [0, 1.5, 0], fov: 40 };
const far: View = { eye: [4, 6, -20], look: [2, 3, 0], fov: 30, aperture: 0.2 };

describe('the photo stage lens', () => {
  it('spreads its samples over the lens, balanced about its middle', () => {
    const points = lensPoints(64);
    expect(points[0]).toEqual([0, 0]);
    expect(Math.max(...points.map(([x, y]) => Math.hypot(x, y)))).toBeCloseTo(1);
    expect(Math.abs(points.reduce((s, [x]) => s + x, 0) / 64)).toBeLessThan(0.05);
    expect(Math.abs(points.reduce((s, [, y]) => s + y, 0) / 64)).toBeLessThan(0.05);
    expect(lensPoints(1)).toEqual([[0, 0]]);
  });

  it('keeps every edge sample inside its pixel', () => {
    for (const [x, y] of pixelPoints(32)) {
      expect(Math.abs(x)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(y)).toBeLessThanOrEqual(0.5);
    }
  });

  it('holds a point at the focus where it was', () => {
    // A point straight ahead at 8 m, seen by an eye moved 0.3 right and 0.1
    // up: its pixel in the shifted window is the middle again.
    const [height, fov, focus] = [1080, 40, 8];
    const f = height / 2 / Math.tan((fov * Math.PI) / 360);
    const shift = windowShift(0.3, 0.1, focus, height, fov);
    expect((-0.3 / focus) * f - shift.x).toBeCloseTo(0);
    expect((0.1 / focus) * f - shift.y).toBeCloseTo(0);
  });

  it('carries a camera from key to key', () => {
    expect(between(near, far, 0).eye).toEqual(near.eye);
    expect(between(near, far, 1).eye).toEqual(far.eye);
    const path = [
      { t: 1, view: near },
      { t: 3, view: far },
    ];
    expect(along(path, 0).eye).toEqual(near.eye);
    expect(along(path, 2).eye).toEqual([2, 4, -14]);
    expect(along(path, 9).eye).toEqual(far.eye);
  });

  it('averages its samples as light', () => {
    const film = new Film(2);
    film.add([0, 128, 255, 255, 10, 20, 30, 255]);
    film.add([0, 128, 255, 255, 10, 20, 30, 255]);
    const out = new Uint8ClampedArray(8);
    film.develop(out);
    expect([...out]).toEqual([0, 128, 255, 255, 10, 20, 30, 255]);
    const half = new Film(1);
    half.add([0, 0, 0, 255]);
    half.add([255, 255, 255, 255]);
    const grey = new Uint8ClampedArray(4);
    half.develop(grey);
    // Half the light is well past half the pixel value.
    expect(grey[0]).toBe(188);
  });
});
