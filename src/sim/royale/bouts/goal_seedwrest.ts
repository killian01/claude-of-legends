// Seedwrest's goal (CONTEXT.md: Seedwrest, Sunpith; docs/design/seedwrest.md):
// the Sunpith, one 'carrier' primitive. It lies at its home at the landing:
// the Thornyard's heart, or SUNPITH_POLE_STEP_M off it when a pole's
// landmark stands there. A champion standing within SUNPITH_REACH_M of it
// while it lies loose takes it up (the nearest, ties to the lower seat),
// and carries it at its feet until it falls: then it lies where the
// carrier stood. Left loose SUNPITH_HOME_S, it goes back to its home. The
// count is its own (score_seedwrest.ts): its carrier counts the seconds it
// holds it, and the champion that takes its carrier down a few more.
//
// The slot keeps plain numbers the checkpoint carries: the home (x, y, z)
// when the Sunpith last fell loose (the bout's time), and the seat that
// last fell carrying it with the tick it fell on (-1 before any), which
// the count reads (score_seedwrest.ts).

import type { BoutGoal, BoutView, GoalPrimitive } from '../../content/bouts/types';
import { dist, dist2, type Vec3 } from '../../geo';
import { along, nearPole } from '../layout';

export const SUNPITH_GOAL_ID = 'sunpith';
// How near a champion must stand to take it up; the ring drawn around it.
export const SUNPITH_REACH_M = 2.5;
// Left loose this long, it goes home.
export const SUNPITH_HOME_S = 10;
// Off a pole's landmark, its home stands this far from the heart.
export const SUNPITH_POLE_STEP_M = 14;
const POLE_KEEP_M = 8;

// Its home: the Thornyard's heart, or a step off it toward the equator
// when a pole's landmark stands there.
export function sunpithHome(bout: Pick<BoutView, 'thornyard'>): Vec3 {
  const heart = bout.thornyard.center;
  const R = dist(heart, { x: 0, y: 0, z: 0 });
  if (!nearPole(heart, R, POLE_KEEP_M)) return { ...heart };
  // Away from the pole: along the heart's larger side of x and z, +x when
  // it stands on the pole itself.
  const ax = Math.abs(heart.x) >= Math.abs(heart.z);
  const sign = (ax ? heart.x : heart.z) < 0 ? -1 : 1;
  const dir = ax ? { x: sign, y: 0, z: 0 } : { x: 0, y: 0, z: sign };
  return along(heart, dir, SUNPITH_POLE_STEP_M, R);
}

// The champion that takes it up: the nearest standing within reach and
// not untargetable, ties to the lower seat; null when none.
function takerOf(bout: BoutView, at: Vec3): number | null {
  const r2 = SUNPITH_REACH_M * SUNPITH_REACH_M;
  let best: number | null = null;
  let bestD = Number.POSITIVE_INFINITY;
  for (let seat = 0; seat < bout.seatCount; seat++) {
    const s = bout.seat(seat);
    // Nobody takes it up untargetable: its carrier can always be struck.
    if (!s || s.dead || s.untargetable || !s.pos) continue;
    const d = dist2(s.pos, at);
    if (d > r2 || d >= bestD) continue;
    best = seat;
    bestD = d;
  }
  return best;
}

export const sunpithGoal: BoutGoal = {
  id: SUNPITH_GOAL_ID,
  start(bout) {
    const slot = bout.goal(SUNPITH_GOAL_ID);
    const home = sunpithHome(bout);
    slot.nums = [home.x, home.y, home.z, bout.time, -1, -1];
    slot.prims = [{ shape: 'carrier', at: { ...home }, radius: SUNPITH_REACH_M, holder: null }];
  },
  step(bout) {
    const slot = bout.goal(SUNPITH_GOAL_ID);
    const p: GoalPrimitive | undefined = slot.prims[0];
    if (!p) return;
    if (p.holder !== null) {
      const s = bout.seat(p.holder);
      if (s && !s.dead && s.pos) {
        p.at = { ...s.pos };
        return;
      }
      // Its carrier fell: it lies where the carrier last stood.
      slot.nums[3] = bout.time;
      slot.nums[4] = p.holder;
      slot.nums[5] = bout.tick;
      p.holder = null;
    }
    const taker = takerOf(bout, p.at);
    if (taker !== null) {
      p.holder = taker;
      p.at = { ...bout.seat(taker)!.pos! };
      return;
    }
    if (bout.time - slot.nums[3]! + 1e-9 >= SUNPITH_HOME_S) {
      p.at = { x: slot.nums[0]!, y: slot.nums[1]!, z: slot.nums[2]! };
      slot.nums[3] = bout.time;
    }
  },
  primitives: (bout) => bout.goal(SUNPITH_GOAL_ID).prims,
};
