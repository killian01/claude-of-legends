// Last One Standing's round (docs/design/thornfray.md): one life each, a
// fall is out for the round, every seat at 1.8 times the planet's health,
// in a yard that closes in three closings (phases 3, 4 and 5, numbered from
// the end) to five meters by 92 s, the outside burning from the first
// second, the light out at 104 s. Its count is the shared survival scorer
// (royale/bouts/count.ts): the order of the falls, a same-tick pair placed
// by the health it had the tick before, as One life places its fallen
// (royale/score.ts placeFallen and oneLifeRanking). Its clock stands past
// the dark as a backstop: the dark's burn ends the round by its rule well
// before it.

import { survivalScorer } from '../../royale/bouts/count';
import { LAST_STANDING_BOTS } from '../bots/bout_skills';
import { STATURE } from './stature';
import type { BoutKind } from './types';

export const LAST_STANDING: BoutKind = {
  id: 'last_standing',
  version: 2,
  base: 'one_life',
  playS: 120,
  health: 1.8,
  stature: STATURE,
  yard: { radius: 40 },
  edge: {
    burn: 0.03,
    closing: {
      closings: [
        { radius: 26, closeFrom: 15, closeTo: 30, holdTo: 45, burn: 0.07 },
        { radius: 14, closeFrom: 45, closeTo: 62, holdTo: 75, burn: 0.08 },
        { radius: 5, closeFrom: 75, closeTo: 92, holdTo: 104, burn: 0.12 },
      ],
      edgeSpeed: 1.1,
      lightOutS: 104,
    },
  },
  count: survivalScorer,
  ties: ['health', 'seat'],
  bots: LAST_STANDING_BOTS,
};
