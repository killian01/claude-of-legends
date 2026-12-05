// Cairnhold's goal (CONTEXT.md: Cairnhold, Cairn; docs/design/cairnhold.md):
// three cairns, each a 'circle' primitive standing CAIRN_FROM_HEART_M from
// the Thornyard's heart, a third of a turn apart, the first heading drawn
// at landing on the bout's stream. A cairn's holder is the seat that last
// claimed it, and it stays that seat's while it stands elsewhere, falls or
// returns: a claim is kept until another seat takes it. A seat claims a
// cairn by standing in it CAIRN_CLAIM_S without a break with no other
// champion standing in it; a dead champion, or one still untargetable from
// its return, neither claims nor contests (a claim can always be struck).
// Two in it at once contest it: the claim on it stops and starts over. The
// holder standing in its own cairn contests it like anyone, so a cairn is
// defended by standing on it. Where each cairn stands is drawn once and
// kept in the slot's numbers with the claim under way (plain numbers the
// checkpoint carries): x, y, z, the claimant seat (-1 for none) and the
// ticks it has stood there alone, by cairn.

import type { BoutGoal, BoutView, GoalPrimitive } from '../../content/bouts/types';
import { dist, dist2, heading, type Vec3 } from '../../geo';
import { DT } from '../../types';
import { along } from '../layout';

export const CAIRN_GOAL_ID = 'cairns';
export const CAIRN_COUNT = 3;
export const CAIRN_RADIUS_M = 4.5;
export const CAIRN_FROM_HEART_M = 21;
export const CAIRN_CLAIM_S = 2;
const CLAIM_TICKS = Math.round(CAIRN_CLAIM_S / DT);
const NUMS = 5;

// The cairns' points from the slot's numbers.
export function cairnPoints(nums: readonly number[]): Vec3[] {
  const out: Vec3[] = [];
  for (let i = 0; i + NUMS - 1 < nums.length; i += NUMS) {
    out.push({ x: nums[i]!, y: nums[i + 1]!, z: nums[i + 2]! });
  }
  return out;
}

// The cairns drawn at landing: CAIRN_COUNT points CAIRN_FROM_HEART_M from
// the Thornyard's heart, a third of a turn apart, from one drawn heading.
export function drawCairns(heart: Vec3, turn: number): Vec3[] {
  const R = dist(heart, { x: 0, y: 0, z: 0 });
  const out: Vec3[] = [];
  for (let k = 0; k < CAIRN_COUNT; k++) {
    const dir = heading(heart, (turn + k / CAIRN_COUNT) * 2 * Math.PI) as Vec3;
    out.push(along(heart, dir, CAIRN_FROM_HEART_M, R));
  }
  return out;
}

// The one seat that may claim a cairn this tick: the only champion standing
// in it, alive and targetable; null when none stands in it or two do.
function aloneIn(bout: BoutView, at: Vec3): number | null {
  const r2 = CAIRN_RADIUS_M * CAIRN_RADIUS_M;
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

// One tick of every cairn: the claim under way grows, starts over or lands.
function stepCairns(bout: BoutView): void {
  const slot = bout.goal(CAIRN_GOAL_ID);
  const pts = cairnPoints(slot.nums);
  pts.forEach((at, k) => {
    const prim = slot.prims[k]!;
    const base = k * NUMS;
    const alone = aloneIn(bout, at);
    if (alone === null || alone === prim.holder) {
      slot.nums[base + 3] = -1;
      slot.nums[base + 4] = 0;
      return;
    }
    const ticks = slot.nums[base + 3] === alone ? slot.nums[base + 4]! + 1 : 1;
    slot.nums[base + 3] = alone;
    slot.nums[base + 4] = ticks;
    if (ticks >= CLAIM_TICKS) {
      prim.holder = alone;
      slot.nums[base + 3] = -1;
      slot.nums[base + 4] = 0;
    }
  });
}

export const cairnGoal: BoutGoal = {
  id: CAIRN_GOAL_ID,
  start(bout, rng) {
    const slot = bout.goal(CAIRN_GOAL_ID);
    slot.nums = [];
    slot.prims = [];
    for (const at of drawCairns(bout.thornyard.center, rng.next())) {
      slot.nums.push(at.x, at.y, at.z, -1, 0);
      const prim: GoalPrimitive = { shape: 'circle', at, radius: CAIRN_RADIUS_M, holder: null };
      slot.prims.push(prim);
    }
  },
  step(bout) {
    stepCairns(bout);
  },
  primitives: (bout) => bout.goal(CAIRN_GOAL_ID).prims,
};
