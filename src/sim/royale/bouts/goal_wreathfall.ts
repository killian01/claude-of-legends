// Wreathfall's goal (CONTEXT.md: Wreathfall, Gildwreath;
// docs/design/wreathfall.md): the Gildwreath, one 'carrier' primitive worn
// by the standing champion with the most takedowns, once anyone has one.
// Nobody takes it up: it goes to the leader by itself, stays where it is
// on a tie, and else goes to the lower seat. When its wearer falls it is
// worn by the next standing leader, or by nobody, and the count
// (score_wreathfall.ts) pays the champion that took the wearer down more
// than a plain takedown. With nobody to wear it, it stands no primitive.
//
// The slot keeps plain numbers the checkpoint carries: the seat that last
// fell wearing it and the tick it fell on (-1 before any), which the count
// reads.

import type { BoutGoal, BoutView } from '../../content/bouts/types';

export const GILDWREATH_GOAL_ID = 'gildwreath';
// The ring drawn at its wearer's feet.
export const GILDWREATH_RING_M = 2.5;

// The seat that wears it now: the standing champion with the most counted,
// one or more; `keep` (the wearer before) on a tie, else the lower seat. A
// champion untargetable (its return's grace) does not take it up until it
// can be struck; a wearer a kit makes untargetable for a moment keeps it.
export function wearerOf(bout: BoutView, keep: number | null): number | null {
  let best: number | null = null;
  let bestCount = 0;
  for (let seat = 0; seat < bout.seatCount; seat++) {
    const s = bout.seat(seat);
    if (!s || s.dead || !s.pos || (s.untargetable && seat !== keep)) continue;
    const c = bout.counts[seat] ?? 0;
    if (c < 1) continue;
    if (best === null || c > bestCount || (c === bestCount && seat === keep)) {
      best = seat;
      bestCount = c;
    }
  }
  return best;
}

export const gildwreathGoal: BoutGoal = {
  id: GILDWREATH_GOAL_ID,
  start(bout) {
    const slot = bout.goal(GILDWREATH_GOAL_ID);
    slot.nums = [-1, -1];
    slot.prims = [];
  },
  step(bout) {
    const slot = bout.goal(GILDWREATH_GOAL_ID);
    let keep = slot.prims[0]?.holder ?? null;
    if (keep !== null && (bout.seat(keep)?.dead ?? true)) {
      // Its wearer fell: the count reads who, on this tick.
      slot.nums[0] = keep;
      slot.nums[1] = bout.tick;
      keep = null;
    }
    const wearer = wearerOf(bout, keep);
    if (wearer === null) {
      slot.prims = [];
      return;
    }
    const at = { ...bout.seat(wearer)!.pos! };
    const p = slot.prims[0];
    if (p) {
      p.holder = wearer;
      p.at = at;
    } else {
      slot.prims = [{ shape: 'carrier', at, radius: GILDWREATH_RING_M, holder: wearer }];
    }
  },
  primitives: (bout) => bout.goal(GILDWREATH_GOAL_ID).prims,
};
