// Where a round sets its champions down (docs/design/thornfray.md, Rules
// every game shares): nobody picks. At the landing every seat stands at a
// quiet spot of the yard, each as far as can be from those placed before
// it (drop.ts quietSpotIn). Back from a fall, a champion stands on ground
// that does not burn and holds until the edge stops, RETURN_FAR_M or more
// from every enemy standing: the first such point drawn, else the farthest
// from them all of those drawn. Every draw from the round's stream.

import { dist2, type Vec3 } from '../../geo';
import type { Rng } from '../../rng';
import { deepInLight, quietSpotIn, snapLanding } from '../drop';
import { along, nearPole, type RoyaleGround, type RoyaleLayout, randomHeading } from '../layout';
import type { DuskCap } from '../types';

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

export function roundReturn(
  rng: Rng,
  light: DuskCap,
  enemies: readonly Vec3[],
  layout: RoyaleLayout,
  ground: RoyaleGround,
): Vec3 {
  const R = layout.radius;
  let best: Vec3 | null = null;
  let bestD = -1;
  for (let i = 0; i < RETURN_TRIES; i++) {
    // Uniform over the disk: the larger of two draws, as quietSpotIn.
    const s = light.radius * Math.max(rng.next(), rng.next());
    const at = snapLanding(
      along(light.center, randomHeading(rng, light.center), s, R),
      layout,
      ground,
    );
    if (!at || nearPole(at, R) || !deepInLight(light, at, R)) continue;
    let d = Number.POSITIVE_INFINITY;
    for (const e of enemies) d = Math.min(d, dist2(e, at));
    if (d >= RETURN_FAR_M * RETURN_FAR_M) return at;
    if (d > bestD) {
      best = at;
      bestD = d;
    }
  }
  return best ?? snapLanding(light.center, layout, ground) ?? { ...light.center };
}
