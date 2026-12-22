// The points of Hold the Points (docs/design/thornfray.md; CONTEXT.md:
// Point): three circles, A, B and C in this order, POINT_FROM_HEART_M from
// the yard's heart and a third of a turn apart, set by the yard's axis so
// that neither side is nearer to them: A on side 0's half, C as far on side
// 1's, B on the line between the two. A side alone in a point it does not
// hold takes it in POINT_TAKE_S; what it has taken falls back at the same
// pace when it leaves or the holder comes back alone, and waits while both
// sides stand in it. A point taken stays its side's until the other takes
// it, whoever stands there. A fallen champion, or one still untargetable
// from its return, neither takes nor contests. Each point's state is kept
// in the slot's numbers, plain numbers the checkpoint carries: x, y, z, the
// side holding it and the side taking it (-1 for none), the ticks taken,
// and whether both sides stand in it.

import type { BoutGoal, BoutView, GoalClaim, GoalPrimitive } from '../../content/bouts/types';
import { dist, dist2, rotate, type Vec3 } from '../../geo';
import { DT } from '../../types';
import { along } from '../layout';
import type { Side } from './sides';

export const POINTS_GOAL_ID = 'points';
export const POINT_COUNT = 3;
export const POINT_RADIUS_M = 5.5;
export const POINT_FROM_HEART_M = 20;
export const POINT_TAKE_S = 3;
const TAKE_TICKS = Math.round(POINT_TAKE_S / DT);
const NUMS = 7;
const [HOLDER, TAKING, TICKS, CONTESTED] = [3, 4, 5, 6] as const;

// A, B and C around a yard's heart, from its axis: B square to it, A and C
// a third of a turn from B on either side.
export function placePoints(heart: Vec3, axis: Vec3): Vec3[] {
  const R = dist(heart, { x: 0, y: 0, z: 0 });
  return [-1 / 6, 1 / 2, 7 / 6].map((turn) =>
    along(heart, rotate(axis, turn * Math.PI, heart) as Vec3, POINT_FROM_HEART_M, R),
  );
}

const side = (n: number): Side | null => (n === 0 ? 0 : n === 1 ? 1 : null);

// Who holds each point and who is taking it, in their order, from the
// slot's numbers.
export function pointClaims(nums: readonly number[]): GoalClaim[] {
  const out: GoalClaim[] = [];
  for (let i = 0; i + NUMS <= nums.length; i += NUMS) {
    out.push({
      held: side(nums[i + HOLDER]!),
      taking: side(nums[i + TAKING]!),
      share: nums[i + TICKS]! / TAKE_TICKS,
      contested: nums[i + CONTESTED] === 1,
    });
  }
  return out;
}

// The seats standing in a point that count for it, by side.
function standingIn(bout: BoutView, at: Vec3): [number[], number[]] {
  const out: [number[], number[]] = [[], []];
  for (let seat = 0; seat < bout.seatCount; seat++) {
    const s = bout.seat(seat);
    const of = bout.sideOf(seat);
    if (!s || of === null || s.dead || s.untargetable || !s.pos) continue;
    if (dist2(s.pos, at) <= POINT_RADIUS_M * POINT_RADIUS_M) out[of].push(seat);
  }
  return out;
}

// One tick of a point: its numbers at `i`. The seats that just took it.
function stepPoint(bout: BoutView, nums: number[], i: number): number[] {
  const at = { x: nums[i]!, y: nums[i + 1]!, z: nums[i + 2]! };
  const [zero, one] = standingIn(bout, at);
  const both = zero.length > 0 && one.length > 0;
  nums[i + CONTESTED] = both ? 1 : 0;
  if (both) return [];
  const alone: Side | null = zero.length > 0 ? 0 : one.length > 0 ? 1 : null;
  if (alone !== null && alone !== nums[i + HOLDER] && nums[i + TICKS] === 0) {
    nums[i + TAKING] = alone;
  }
  if (alone === null || alone !== nums[i + TAKING]) {
    nums[i + TICKS] = Math.max(0, nums[i + TICKS]! - 1);
    if (nums[i + TICKS] === 0) nums[i + TAKING] = -1;
    return [];
  }
  nums[i + TICKS]! += 1;
  if (nums[i + TICKS]! < TAKE_TICKS) return [];
  nums[i + HOLDER] = alone;
  nums[i + TAKING] = -1;
  nums[i + TICKS] = 0;
  return alone === 0 ? zero : one;
}

// The seats that took a point this tick, kept for the count that reads
// them right after (score_points.ts): never more than a tick old.
export const TAKEN_SLOT_ID = 'points_taken';

export const pointsGoal: BoutGoal = {
  id: POINTS_GOAL_ID,
  start(bout) {
    const slot = bout.goal(POINTS_GOAL_ID);
    const axis = bout.axis;
    if (!axis) throw new Error('the points stand between two sides');
    const at = placePoints(bout.yard.center, axis);
    slot.nums = at.flatMap((p) => [p.x, p.y, p.z, -1, -1, 0, 0]);
    slot.prims = at.map(
      (p): GoalPrimitive => ({ shape: 'circle', at: p, radius: POINT_RADIUS_M, holder: null }),
    );
  },
  step(bout) {
    const { nums } = bout.goal(POINTS_GOAL_ID);
    const taken = bout.goal(TAKEN_SLOT_ID);
    taken.nums = [];
    for (let i = 0; i < nums.length; i += NUMS) taken.nums.push(...stepPoint(bout, nums, i));
  },
  primitives: (bout) => bout.goal(POINTS_GOAL_ID).prims,
  claims: (slot) => pointClaims(slot.nums),
};
