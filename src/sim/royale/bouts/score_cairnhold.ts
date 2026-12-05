// Cairnhold's count (CONTEXT.md: Cairnhold, Cairn; docs/design/cairnhold.md):
// the seconds held. Every tick each cairn counts its holder one tick
// (goal_cairnhold.ts), wherever the holder stands and whether it stands at
// all, so a seat that holds two cairns counts twice as fast as one that
// holds one. The goal steps first, so a cairn claimed this tick counts for
// its new holder.

import type { BoutScorer } from '../../content/bouts/types';
import { DT } from '../../types';
import { CAIRN_GOAL_ID } from './goal_cairnhold';

export const cairnholdScorer: BoutScorer = {
  id: 'cairns',
  onEvents(_events, bout) {
    for (const p of bout.goal(CAIRN_GOAL_ID).prims) {
      if (p.holder !== null) bout.counts[p.holder] = bout.counts[p.holder]! + DT;
    }
  },
};
