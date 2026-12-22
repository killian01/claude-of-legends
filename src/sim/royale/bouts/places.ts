// Where a round sets its champions down (docs/design/thornfray.md, Rules
// every game shares): nobody picks. At the landing every seat stands at a
// quiet spot of the yard, each as far as can be from those placed before
// it (drop.ts quietSpotIn); with sides each side lands together, around a
// point of its own half SIDE_LAND_M from the heart. Back from a fall, a
// champion stands on ground that does not burn and holds until the edge
// stops, RETURN_FAR_M or more from every enemy standing: the first such
// point drawn, else the farthest from them all of those drawn. With sides
// it is drawn on its own half, around its side's landing first, so those
// who fell one after the other come back together. Every draw from the
// round's stream.

import { dist2, type Vec3 } from '../../geo';
import type { Rng } from '../../rng';
import { deepInLight, quietSpotIn, snapLanding } from '../drop';
import { along, nearPole, type RoyaleGround, type RoyaleLayout, randomHeading } from '../layout';
import type { DuskCap } from '../types';
import { intoHalf, type Side, towardEnd } from './sides';

// A side's half of the yard: its heart, its axis (sides.ts drawAxis), and
// whose half.
export interface Half {
  heart: Vec3;
  axis: Vec3;
  side: Side;
}

// How far from the heart a side lands, how wide it spreads, and how far
// apart its champions stand at least.
export const SIDE_LAND_M = 25;
export const SIDE_SPREAD_M = 8;
export const SIDE_APART_M = 3;
// A return keeps this far from the line between the halves.
export const HALF_MARGIN_M = 4;
// The first draws of a return around its side's landing, this far out.
export const RETURN_NEAR_M = 13;
export const RETURN_NEAR_TRIES = 24;

// Past a champion's twelve meters of sight, and a few steps more.
export const RETURN_FAR_M = 18;
export const RETURN_TRIES = 48;

export function roundLandings(
  seats: readonly number[],
  rng: Rng,
  yard: DuskCap,
  layout: RoyaleLayout,
  ground: RoyaleGround,
): Map<number, Vec3> {
  const out = new Map<number, Vec3>();
  const taken: Vec3[] = [];
  for (const id of seats) {
    const at = quietSpotIn(rng, yard, layout, ground, taken);
    out.set(id, at);
    taken.push(at);
  }
  return out;
}

// One side's landing: `count` points around its landing point, apart from
// each other, inside the yard; past SIDE_TRIES misses a quiet spot.
const SIDE_TRIES = 40;
export function sideLandings(
  count: number,
  rng: Rng,
  yard: DuskCap,
  half: Half,
  layout: RoyaleLayout,
  ground: RoyaleGround,
): Vec3[] {
  const R = layout.radius;
  const base = towardEnd(half.heart, half.axis, half.side, SIDE_LAND_M, R);
  const out: Vec3[] = [];
  const apart2 = SIDE_APART_M * SIDE_APART_M;
  while (out.length < count) {
    let at: Vec3 | null = null;
    for (let i = 0; i < SIDE_TRIES && !at; i++) {
      const s = SIDE_SPREAD_M * Math.max(rng.next(), rng.next());
      const p = snapLanding(along(base, randomHeading(rng, base), s, R), layout, ground);
      if (!p || !deepInLight(yard, p, R)) continue;
      if (intoHalf(p, half.heart, half.axis, half.side) < HALF_MARGIN_M) continue;
      if (out.every((o) => dist2(o, p) >= apart2)) at = p;
    }
    out.push(at ?? quietSpotIn(rng, yard, layout, ground, out));
  }
  return out;
}

export function roundReturn(
  rng: Rng,
  light: DuskCap,
  enemies: readonly Vec3[],
  layout: RoyaleLayout,
  ground: RoyaleGround,
  half: Half | null = null,
): Vec3 {
  const R = layout.radius;
  const base = half ? towardEnd(half.heart, half.axis, half.side, SIDE_LAND_M, R) : null;
  let best: Vec3 | null = null;
  let bestD = -1;
  for (let i = 0; i < RETURN_TRIES; i++) {
    // Uniform over the disk: the larger of two draws, as quietSpotIn.
    const near = base !== null && i < RETURN_NEAR_TRIES;
    const from = near ? base : light.center;
    const s = (near ? RETURN_NEAR_M : light.radius) * Math.max(rng.next(), rng.next());
    const at = snapLanding(along(from, randomHeading(rng, from), s, R), layout, ground);
    if (!at || nearPole(at, R) || !deepInLight(light, at, R)) continue;
    if (half && intoHalf(at, half.heart, half.axis, half.side) < HALF_MARGIN_M) continue;
    let d = Number.POSITIVE_INFINITY;
    for (const e of enemies) d = Math.min(d, dist2(e, at));
    if (d >= RETURN_FAR_M * RETURN_FAR_M) return at;
    if (d > bestD) {
      best = at;
      bestD = d;
    }
  }
  return best ?? snapLanding(base ?? light.center, layout, ground) ?? { ...light.center };
}
