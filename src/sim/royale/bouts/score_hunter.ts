// The Hunt's count (docs/design/thornfray.md): what the tick's falls are
// worth to each seat, as the goal worked it out just before (goal_hunter.ts:
// it alone knows who held the role when they fell).

import type { BoutScorer } from '../../content/bouts/types';
import { DUE_SLOT_ID } from './goal_hunter';

export const hunterScorer: BoutScorer = {
  id: 'hunter',
  onEvents(_events, bout) {
    bout.goal(DUE_SLOT_ID).nums.forEach((n, seat) => {
      if (n > 0) bout.counts[seat] = bout.counts[seat]! + n;
    });
  },
};
