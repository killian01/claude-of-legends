// Seedwrest's count (CONTEXT.md: Seedwrest, Sunpith; docs/design/seedwrest.md):
// the seconds carried. The Sunpith's carrier counts every tick it holds it
// (goal_seedwrest.ts), and the champion that takes its carrier down counts
// WREST_FELL_BONUS_S more, so the fight for it pays the one who wins it
// even when another walks off with it.

import type { BoutScorer } from '../../content/bouts/types';
import { DT } from '../../types';
import { SUNPITH_GOAL_ID } from './goal_seedwrest';

// What taking the Sunpith's carrier down adds, in seconds carried.
export const WREST_FELL_BONUS_S = 5;

export const seedwrestScorer: BoutScorer = {
  id: 'carried',
  onEvents(events, bout) {
    const slot = bout.goal(SUNPITH_GOAL_ID);
    const holder = slot.prims[0]?.holder ?? null;
    if (holder !== null) bout.counts[holder] = bout.counts[holder]! + DT;
    // The carrier that fell this tick, if one did (the goal steps first).
    const fell = slot.nums[5] === bout.tick ? slot.nums[4]! : -1;
    if (fell < 0) return;
    for (const e of events) {
      if (e.type !== 'death' || bout.seatOf(e.unitId) !== fell) continue;
      const taker = bout.seatOf(e.killerId);
      if (taker === null || taker === fell) continue;
      bout.counts[taker] = bout.counts[taker]! + WREST_FELL_BONUS_S;
    }
  },
};
