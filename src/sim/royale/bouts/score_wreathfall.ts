// Wreathfall's count (CONTEXT.md: Wreathfall, Gildwreath;
// docs/design/wreathfall.md): takedowns. A champion taken down counts one
// for the champion that took it down, and WREATH_TAKEDOWN for the
// Gildwreath's wearer (goal_wreathfall.ts), so the leader is the one
// everybody wants and a champion behind can catch up in one fight. A fall
// to the Dusk, or to anything but a champion of the bout, pays nobody.

import type { BoutScorer } from '../../content/bouts/types';
import { GILDWREATH_GOAL_ID } from './goal_wreathfall';

// What taking down the Gildwreath's wearer counts, in takedowns.
export const WREATH_TAKEDOWN = 3;

export const wreathfallScorer: BoutScorer = {
  id: 'felled',
  onEvents(events, bout) {
    const slot = bout.goal(GILDWREATH_GOAL_ID);
    // The wearer that fell this tick, if one did (the goal steps first).
    const crowned = slot.nums[1] === bout.tick ? (slot.nums[0] ?? -1) : -1;
    for (const e of events) {
      if (e.type !== 'death') continue;
      const fell = bout.seatOf(e.unitId);
      if (fell === null) continue;
      const taker = bout.seatOf(e.killerId);
      if (taker === null || taker === fell) continue;
      bout.counts[taker] = bout.counts[taker]! + (fell === crowned ? WREATH_TAKEDOWN : 1);
    }
  },
};
