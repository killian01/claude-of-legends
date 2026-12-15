// Sapchase's goal (CONTEXT.md: Sapchase, Sapwell; docs/design/sapchase.md):
// one Sapwell at a time, a 'circle' primitive. A champion that stands in it
// alone WELL_DRINK_S without a break drinks it: the well runs dry and the
// next wells up at once at the next stop of the route, WELL_MIN_LEG_M to
// WELL_MAX_LEG_M away (nearly always: a stop whose draws all miss takes the
// nearest miss), so every drink starts a race to the next. A second
// champion in it stops the drink and it starts over; a dead champion, or
// one still untargetable from its return, neither drinks nor stops one (a
// drinker can always be struck). The route is drawn at landing on the
// bout's stream, every stop within WELL_ROAM_M of the Thornyard's heart and
// off the poles' landmarks, so a well stands lit to the clock (the bout's
// one closing, 40 m to 34 m, its center sliding at most 4.8 m, keeps a
// ring of WELL_RADIUS_M lit within 25.2 m of the heart; tests/thornfray_bout_sapchase.test.ts holds it). A
// route walked to its end starts over from its first stop.
//
// The slot's numbers, plain numbers the checkpoint carries: the stop that
// stands, the seat drinking (-1 for none), the ticks it has drunk, the seat
// that drank it this tick (-1 for none, read by score_sapchase.ts), then
// x, y, z by stop.

import type { BoutGoal, BoutView, GoalPrimitive } from '../../content/bouts/types';
import { dist, dist2, type Vec3 } from '../../geo';
import type { Rng } from '../../rng';
import { DT } from '../../types';
import { along, nearPole, randomHeading } from '../layout';

export const WELL_GOAL_ID = 'sapwell';
export const WELL_RADIUS_M = 4;
export const WELL_DRINK_S = 1.5;
export const WELL_ROAM_M = 20;
export const WELL_MIN_LEG_M = 16;
export const WELL_MAX_LEG_M = 30;
export const WELL_STOPS = 32;
const DRINK_TICKS = Math.round(WELL_DRINK_S / DT);
const POLE_KEEP_M = 14;
const DRAWS = 12;
// Where the route starts in the slot's numbers.
const HEAD = 4;

// The route's stops from the slot's numbers.
export function wellRoute(nums: readonly number[]): Vec3[] {
  const out: Vec3[] = [];
  for (let i = HEAD; i + 2 < nums.length; i += 3) {
    out.push({ x: nums[i]!, y: nums[i + 1]!, z: nums[i + 2]! });
  }
  return out;
}

// The seat that drank the well this tick, null when none did.
export function drankThisTick(nums: readonly number[]): number | null {
  const seat = nums[3] ?? -1;
  return seat >= 0 ? seat : null;
}

// How many wells have run dry so far.
export function wellsDrunk(nums: readonly number[]): number {
  return nums[0] ?? 0;
}

// A stop within the roam of the heart, off the poles, and after a stop
// WELL_MIN_LEG_M to WELL_MAX_LEG_M from it: the first of DRAWS draws that
// is, else the draw off the poles nearest the legs' bounds, else the heart.
function drawStop(rng: Rng, heart: Vec3, R: number, before: Vec3 | null): Vec3 {
  let fallback: Vec3 | null = null;
  let fallbackMiss = Number.POSITIVE_INFINITY;
  for (let t = 0; t < DRAWS; t++) {
    const s = WELL_ROAM_M * Math.max(rng.next(), rng.next());
    const p = along(heart, randomHeading(rng, heart), s, R);
    if (nearPole(p, R, POLE_KEEP_M)) continue;
    if (!before) return p;
    const leg = dist(before, p);
    const miss = Math.max(0, WELL_MIN_LEG_M - leg, leg - WELL_MAX_LEG_M);
    if (miss === 0) return p;
    if (miss < fallbackMiss) {
      fallback = p;
      fallbackMiss = miss;
    }
  }
  return fallback ?? { ...heart };
}

// The route drawn at landing: WELL_STOPS stops, the first anywhere in the
// roam, each after it a leg from the one before.
export function drawWellRoute(heart: Vec3, rng: Rng): Vec3[] {
  const R = dist(heart, { x: 0, y: 0, z: 0 });
  const route: Vec3[] = [];
  for (let k = 0; k < WELL_STOPS; k++) {
    route.push(drawStop(rng, heart, R, route.length > 0 ? route[route.length - 1]! : null));
  }
  return route;
}

// The one seat that may drink this tick: the only champion standing in it,
// alive and targetable; null when none stands in it or two do.
function aloneIn(bout: BoutView, at: Vec3): number | null {
  const r2 = WELL_RADIUS_M * WELL_RADIUS_M;
  let found: number | null = null;
  for (let seat = 0; seat < bout.seatCount; seat++) {
    const s = bout.seat(seat);
    if (!s || s.dead || s.untargetable || !s.pos) continue;
    if (dist2(s.pos, at) > r2) continue;
    if (found !== null) return null;
    found = seat;
  }
  return found;
}

function stand(slot: { prims: GoalPrimitive[]; nums: number[] }): void {
  const route = wellRoute(slot.nums);
  const at = route[slot.nums[0]! % route.length]!;
  slot.prims = [{ shape: 'circle', at: { ...at }, radius: WELL_RADIUS_M, holder: null }];
}

// One tick of the well: the drink under way grows, starts over or lands;
// a drink that lands moves the well to the next stop.
function stepWell(bout: BoutView): void {
  const slot = bout.goal(WELL_GOAL_ID);
  slot.nums[3] = -1;
  const prim = slot.prims[0];
  if (!prim) return;
  const alone = aloneIn(bout, prim.at);
  if (alone === null) {
    slot.nums[1] = -1;
    slot.nums[2] = 0;
    return;
  }
  const ticks = slot.nums[1] === alone ? slot.nums[2]! + 1 : 1;
  slot.nums[1] = alone;
  slot.nums[2] = ticks;
  if (ticks < DRINK_TICKS) return;
  slot.nums[0] = slot.nums[0]! + 1;
  slot.nums[1] = -1;
  slot.nums[2] = 0;
  slot.nums[3] = alone;
  stand(slot);
}

export const sapwellGoal: BoutGoal = {
  id: WELL_GOAL_ID,
  start(bout, rng) {
    const slot = bout.goal(WELL_GOAL_ID);
    slot.nums = [0, -1, 0, -1];
    for (const p of drawWellRoute(bout.thornyard.center, rng)) slot.nums.push(p.x, p.y, p.z);
    stand(slot);
  },
  step(bout) {
    stepWell(bout);
  },
  primitives: (bout) => bout.goal(WELL_GOAL_ID).prims,
};
