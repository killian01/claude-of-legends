// The colour treatment of an earned skin (CONTEXT.md: Earned skin), as
// numbers: a colour read in sRGB is moved onto the skin's ramp by how
// saturated it is, keeping how light it was. Whites stay white, greys stay
// grey, so the hot heart of a flame and the steel of a blade read as before.
// All of it runs on the CPU: a recoloured skin links no shader program of
// its own.

import * as THREE from 'three';
import { type EarnedLook, earnedLook, type Ramp } from '../sim/content/skins';

export type Rgb = [number, number, number];

const smooth = (from: number, to: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const channels = (hex: number): Rgb => [
  ((hex >> 16) & 255) / 255,
  ((hex >> 8) & 255) / 255,
  (hex & 255) / 255,
];
const luma = (r: number, g: number, b: number): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;

// How much a colour reads as skin: a warm hue, neither grey nor vivid, lit.
function skinness(r: number, g: number, b: number): number {
  const chroma = r - Math.min(g, b);
  if (r < g || r < b || chroma <= 0) return 0;
  const hue = (60 * (g - b)) / chroma;
  const s = chroma / r;
  return (
    smooth(2, 10, hue) *
    (1 - smooth(32, 44, hue)) *
    smooth(0.2, 0.3, s) *
    (1 - smooth(0.64, 0.76, s)) *
    smooth(0.4, 0.55, r)
  );
}

// How much a colour reads as a champion's own hide: within its hues, and
// lit more than a cloth of the same green: each champion says how lit.
function hideness(
  r: number,
  g: number,
  b: number,
  hide: readonly [number, number, number],
): number {
  const [from, to, lit] = hide;
  const max = Math.max(r, g, b);
  const chroma = max - Math.min(r, g, b);
  if (chroma <= 0) return 0;
  const sixth =
    max === r
      ? ((g - b) / chroma + 6) % 6
      : max === g
        ? (b - r) / chroma + 2
        : (r - g) / chroma + 4;
  const hue = 60 * sixth;
  return (
    smooth(from - 8, from + 4, hue) *
    (1 - smooth(to - 4, to + 8, hue)) *
    smooth(0.15, 0.25, chroma / max) *
    smooth(lit - 0.06, lit + 0.06, max)
  );
}

type Stop = readonly [number, Rgb];

function along(stops: readonly Stop[], t: number): Rgb {
  let i = 1;
  while (i < stops.length - 1 && stops[i]![0] < t) i++;
  const [a, from] = stops[i - 1]!;
  const [b, to] = stops[i]!;
  const k = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return [mix(from[0], to[0], k), mix(from[1], to[1], k), mix(from[2], to[2], k)];
}

// Black, the three colours of the ramp, then nearly white.
function fireStops([deep, main, light]: Ramp): Stop[] {
  const top = channels(light);
  return [
    [0, [0, 0, 0]],
    [0.3, channels(deep)],
    [0.66, channels(main)],
    [0.9, top],
    [1, [mix(top[0], 1, 0.7), mix(top[1], 1, 0.7), mix(top[2], 1, 0.7)]],
  ];
}

function clothStops([shadow, mid, light]: Ramp): Stop[] {
  const dark = channels(shadow);
  return [
    [0, [dark[0] * 0.4, dark[1] * 0.4, dark[2] * 0.4]],
    [0.12, dark],
    [0.34, channels(mid)],
    [0.62, channels(light)],
    [1, channels(light)],
  ];
}

export class Paint {
  private readonly spell: readonly Stop[];
  private readonly cloth: readonly Stop[];
  private readonly hide: EarnedLook['hide'];
  private readonly wash: number;
  private readonly hexes = new Map<number, number>();
  // Colours mixed with a team's tint already: painted again they would lose it.
  private readonly kept = new Set<number>();
  // The spell's own colour and its brightest.
  readonly main: number;
  readonly light: number;

  constructor(
    // One per champion and skin: what caches of painted things are keyed by.
    readonly key: string,
    look: EarnedLook,
  ) {
    this.spell = fireStops(look.spell);
    this.cloth = clothStops(look.cloth);
    this.hide = look.hide;
    this.wash = look.wash ?? 0;
    this.main = look.spell[1];
    this.light = look.spell[2];
  }

  // Leaves a colour as it is from now on.
  keep(color: number): number {
    this.kept.add(color);
    return color;
  }

  // A colour of a spell, in sRGB, 0 to 1.
  srgb(r: number, g: number, b: number): Rgb {
    const max = Math.max(r, g, b);
    const chroma = max - Math.min(r, g, b);
    const w = max > 0 ? smooth(0.1, 0.4, chroma / max) : 0;
    if (w === 0) return [r, g, b];
    const to = along(this.spell, (max + luma(r, g, b)) / 2);
    return [mix(r, to[0], w), mix(g, to[1], w), mix(b, to[2], w)];
  }

  // A colour the engine paints with, as opposed to a texture's pixel: pale
  // ones are tinted too where the skin asks (`wash`). A texture is left to
  // the colour that lies on it, so nothing is tinted twice.
  private tint(r: number, g: number, b: number): Rgb {
    const out = this.srgb(r, g, b);
    if (!this.wash) return out;
    const max = Math.max(r, g, b);
    const w = this.wash * smooth(0.35, 0.7, max);
    const to = along(this.spell, 0.46 * (max + luma(r, g, b)));
    return [mix(out[0], to[0], w), mix(out[1], to[1], w), mix(out[2], to[2], w)];
  }

  // A colour of the body, in sRGB: what glows or burns takes the spell's
  // ramp, lifted so it still reads on a dark costume; skin stays skin; the
  // rest takes the costume's, by how light it was.
  body(r: number, g: number, b: number): Rgb {
    const max = Math.max(r, g, b);
    const chroma = max - Math.min(r, g, b);
    const s = max > 0 ? chroma / max : 0;
    const own = this.hide ? hideness(r, g, b, this.hide) : 0;
    const glow = smooth(0.58, 0.82, s) * smooth(0.6, 0.85, max) * (1 - own);
    const lit = along(this.spell, 0.22 + 0.82 * ((max + luma(r, g, b)) / 2));
    const worn = 0.9 * (1 - own) - 0.72 * skinness(r, g, b) * (1 - own);
    const cloth = along(this.cloth, luma(r, g, b));
    return [
      mix(mix(r, cloth[0], worn), lit[0], glow),
      mix(mix(g, cloth[1], worn), lit[1], glow),
      mix(mix(b, cloth[2], worn), lit[2], glow),
    ];
  }

  // A spell's colour as the engine writes them, 0xrrggbb.
  hex(color: number): number {
    if (this.kept.has(color)) return color;
    let out = this.hexes.get(color);
    if (out === undefined) {
      const [r, g, b] = this.tint(...channels(color));
      out = (Math.round(r * 255) << 16) | (Math.round(g * 255) << 8) | Math.round(b * 255);
      this.hexes.set(color, out);
    }
    return out;
  }

  // A three colour, which is linear and may be brighter than white.
  color(c: THREE.Color): THREE.Color {
    if (this.kept.size && this.kept.has(c.getHex())) return c;
    return repaint(c, (r, g, b) => this.tint(r, g, b));
  }

  bodyColor(c: THREE.Color): THREE.Color {
    return repaint(c, (r, g, b) => this.body(r, g, b));
  }
}

const scratch = new THREE.Color();

function repaint(c: THREE.Color, how: (r: number, g: number, b: number) => Rgb): THREE.Color {
  const over = Math.max(1, c.r, c.g, c.b);
  scratch.setRGB(c.r / over, c.g / over, c.b / over).convertLinearToSRGB();
  const [r, g, b] = how(scratch.r, scratch.g, scratch.b);
  scratch.setRGB(r, g, b).convertSRGBToLinear();
  return c.setRGB(scratch.r * over, scratch.g * over, scratch.b * over);
}

const paints = new Map<string, Paint>();

// The paint a champion's skin brings, null for every skin but the earned one.
export function paintOf(championId: string | null | undefined, skin: number): Paint | null {
  const look = earnedLook(championId ?? null, skin);
  if (!look) return null;
  const key = `${championId}|${skin}`;
  let paint = paints.get(key);
  if (!paint) {
    paint = new Paint(key, look);
    paints.set(key, paint);
  }
  return paint;
}
