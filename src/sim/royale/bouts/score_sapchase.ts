// Sapchase's count (CONTEXT.md: Sapchase, Sapwell; docs/design/sapchase.md):
// the Sapwells drunk. The goal steps first (goal_sapchase.ts), so the seat
// that drank the well this tick counts one for it.

import type { BoutScorer } from '../../content/bouts/types';
import { drankThisTick, WELL_GOAL_ID } from './goal_sapchase';

export const sapchaseScorer: BoutScorer = {
  id: 'sapwells',
  onEvents(_events, bout) {
    const seat = drankThisTick(bout.goal(WELL_GOAL_ID).nums);
    if (seat !== null) bout.counts[seat] = bout.counts[seat]! + 1;
  },
};
