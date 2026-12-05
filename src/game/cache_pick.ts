// A walk ordered onto or beside a standing cache (CONTEXT.md: Cache) ends
// at the cache's middle, inside its reach, so the champion stands there and
// opens it: the point a bot walks to (sim/royale/bot/travel.ts lootCache).
// A click on the chest itself lands on the ground behind it (the lid and
// the glow stand above the feet), and a tap "beside" it easily lands past
// the reach, where standing opens nothing. The same holds where a steered
// walk comes to rest (the thumb stick resting, the arrow keys let go): it
// stops wherever the champion is, rarely inside a reach this small, so a
// rest beside a cache goes on to its middle too, and so does a halt (the
// stop key) and an attack-move ordered beside one (game/boot.ts). Pure: the
// mode's caches as the last snapshot told them and the ground point the
// pointer gave, or where the champion came to rest.

import type { SnapCache } from '../net/royale_wire';
import { SEEDFALL_REACH_M } from '../sim/content/royale_events';
import { dist } from '../sim/geo';
import { CACHE_REACH_M } from '../sim/royale/types';
import type { Vec2 } from '../sim/types';

// How near the ground point must be to a cache's middle, by the cache's
// kind on the wire (0 plain, 1 golden, 2 a Seedfall's): the bigger chests
// (render/planet_marks.ts CACHE_LOOKS) catch from farther.
export const CACHE_PICK_M: readonly [number, number, number] = [3, 3.4, 3.8];

export function cacheGoal(p: Vec2, caches: readonly SnapCache[] | null | undefined): Vec2 | null {
  if (!caches) return null;
  let best: Vec2 | null = null;
  let bestD = Number.POSITIVE_INFINITY;
  for (const c of caches) {
    const at = { x: c[1], y: c[2], z: c[3] };
    const d = dist(p, at);
    if (d > CACHE_PICK_M[c[4]] || d >= bestD) continue;
    best = at;
    bestD = d;
  }
  return best;
}

// Where an order beside a cache ends: the cache's middle, else the point
// itself. A walk, an attack-move.
export function walkGoal(p: Vec2, caches: readonly SnapCache[] | null | undefined): Vec2 {
  return cacheGoal(p, caches) ?? p;
}

// A halt this far inside a cache's reach stays where it is: the champion
// already stands where it opens, and a step to the middle would break an
// opening under way. The margin covers where the mirror draws the champion
// against where the sim has it.
export const HALT_INSIDE_M = 0.25;

// What a halt beside a cache does (the stop key, the arrow keys let go): a
// walk on into its reach, where standing opens it; null for a plain stop,
// away from every cache or already inside one's reach.
export function haltGoal(at: Vec2, caches: readonly SnapCache[] | null | undefined): Vec2 | null {
  const to = cacheGoal(at, caches);
  if (!to || !caches) return to;
  const c = caches.find((k) => k[1] === to.x && k[2] === to.y && k[3] === to.z);
  const reach = c?.[4] === 2 ? SEEDFALL_REACH_M : CACHE_REACH_M;
  return dist(at, to) <= reach - HALT_INSIDE_M ? null : to;
}
