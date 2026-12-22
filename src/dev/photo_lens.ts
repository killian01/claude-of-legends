// The photo stage's lens (src/dev/photo.ts), without a scene: where the
// samples of one picture stand on the lens and how each one's window shifts
// so what is in focus stays put, a camera carried between two views, and the
// film the samples are summed on, in linear light. Pure, so
// tests/photo_lens.test.ts pins it. Never imported by the game.

export type P3 = readonly [number, number, number];

// One view of a shot. Lengths in meters; heights are over the ground the
// view looks at.
export interface View {
  eye: P3;
  look: P3;
  // Vertical field of view, degrees.
  fov: number;
  // The camera leaned about its own axis, degrees.
  roll?: number;
  // The lens's radius: 0 keeps everything sharp, more blurs what is off the
  // focus, which is `look` unless the view says otherwise.
  aperture?: number;
  focus?: P3;
}

// `n` points spread evenly over the unit disc, the first at its middle.
export function lensPoints(n: number): [number, number][] {
  const golden = Math.PI * (3 - Math.sqrt(5));
  return Array.from({ length: Math.max(1, n) }, (_, i) => {
    if (i === 0) return [0, 0];
    const r = Math.sqrt(i / (n - 1 || 1));
    return [r * Math.cos(i * golden), r * Math.sin(i * golden)];
  });
}

// `n` offsets inside one pixel, for the edges' smoothing (Halton 2, 3), the
// first at its middle.
export function pixelPoints(n: number): [number, number][] {
  const radical = (i: number, base: number): number => {
    let f = 1;
    let r = 0;
    for (let k = i; k > 0; k = Math.floor(k / base)) {
      f /= base;
      r += f * (k % base);
    }
    return r;
  };
  return Array.from({ length: Math.max(1, n) }, (_, i) =>
    i === 0 ? [0, 0] : [radical(i, 2) - 0.5, radical(i, 3) - 0.5],
  );
}

// How far the picture's window slides, in pixels, for an eye moved right and
// up on the lens, so a point at the focus distance stays where it was.
export function windowShift(
  right: number,
  up: number,
  focusM: number,
  heightPx: number,
  fovDeg: number,
): { x: number; y: number } {
  const perMeter = heightPx / 2 / Math.tan((fovDeg * Math.PI) / 360) / Math.max(0.01, focusM);
  return { x: -right * perMeter, y: up * perMeter };
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const lerp3 = (a: P3, b: P3, t: number): P3 => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];

// A view on the way between two, `t` from 0 to 1, eased at both ends.
export function between(a: View, b: View, t: number): View {
  const k = Math.max(0, Math.min(1, t));
  const s = k * k * (3 - 2 * k);
  return {
    eye: lerp3(a.eye, b.eye, s),
    look: lerp3(a.look, b.look, s),
    fov: lerp(a.fov, b.fov, s),
    roll: lerp(a.roll ?? 0, b.roll ?? 0, s),
    aperture: lerp(a.aperture ?? 0, b.aperture ?? 0, s),
    focus: lerp3(a.focus ?? a.look, b.focus ?? b.look, s),
  };
}

// The view at a moment of a film: from the last key passed to the next.
export function along(path: readonly { t: number; view: View }[], t: number): View {
  const b = path.findIndex((k) => k.t > t);
  const after = path[b];
  const before = path[(b < 0 ? path.length : b) - 1] ?? after;
  if (!before) throw new Error('a film needs a view');
  if (!after || after === before) return before.view;
  return between(before.view, after.view, (t - before.t) / (after.t - before.t));
}

const LINEAR = Float32Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

// The samples of one picture, summed as light and read back as pixels.
export class Film {
  private readonly light: Float32Array;
  private samples = 0;

  constructor(private readonly pixels: number) {
    this.light = new Float32Array(pixels * 3);
  }

  add(rgba: ArrayLike<number>): void {
    const { light, pixels } = this;
    for (let i = 0, a = 0, b = 0; i < pixels; i++, a += 4, b += 3) {
      light[b]! += LINEAR[rgba[a]!]!;
      light[b + 1]! += LINEAR[rgba[a + 1]!]!;
      light[b + 2]! += LINEAR[rgba[a + 2]!]!;
    }
    this.samples++;
  }

  develop(rgba: { [i: number]: number }): void {
    const { light, pixels } = this;
    const k = 1 / Math.max(1, this.samples);
    for (let i = 0, a = 0, b = 0; i < pixels; i++, a += 4) {
      for (let c = 0; c < 3; c++, b++) {
        const v = light[b]! * k;
        rgba[a + c] = Math.round(
          255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055),
        );
      }
      rgba[a + 3] = 255;
    }
  }
}
