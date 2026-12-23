// Hold the Points' round (docs/design/thornfray.md): four against four over
// three points, A, B and C (royale/bouts/goal_points.ts). A side alone in a
// point takes it in three seconds and holds it until it is taken; every
// point held is one a second for its side (royale/bouts/score_points.ts),
// the first side to 400, or the one ahead once five minutes have run. A
// fall costs five seconds; the yard's edge never moves. In the Ruins and
// the Cliffs alone: the Lakes' and the Groves' hearts are water and
// thicket, and the Sanctuary's and the Open ground's stand on the poles'
// landmarks.

import { pointsGoal } from '../../royale/bouts/goal_points';
import { pointsScorer } from '../../royale/bouts/score_points';
import { POINT_BOTS } from '../bots/bout_skills';
import { STATURE } from './stature';
import type { BoutKind } from './types';

export const POINTS: BoutKind = {
  id: 'points',
  version: 2,
  base: 'respawn',
  playS: 300,
  scoreTo: 400,
  sides: 'halves',
  stature: STATURE,
  yard: { radius: 40, regions: ['ruins', 'cliffs'] },
  edge: { burn: 0.08 },
  goals: [pointsGoal],
  count: pointsScorer,
  ties: ['falls', 'reached', 'seat'],
  bots: POINT_BOTS,
};
