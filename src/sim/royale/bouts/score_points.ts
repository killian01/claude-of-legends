// Hold the Points' count (docs/design/thornfray.md): each point a side
// holds gives it one a second, whoever stands there; a seat's own count is
// the points it took, one for each champion of the side standing in a point
// as it falls to it. The goal steps first (goal_points.ts), so a point
// taken this tick counts for its new side.

import type { BoutScorer } from '../../content/bouts/types';
import { DT } from '../../types';
import { POINTS_GOAL_ID, pointClaims, TAKEN_SLOT_ID } from './goal_points';

export const pointsScorer: BoutScorer = {
  id: 'points',
  onEvents(_events, bout) {
    if (!bout.scores) return;
    for (const c of pointClaims(bout.goal(POINTS_GOAL_ID).nums)) {
      if (c.held !== null) bout.scores[c.held] += DT;
    }
    for (const seat of bout.goal(TAKEN_SLOT_ID).nums) bout.counts[seat] = bout.counts[seat]! + 1;
  },
};
