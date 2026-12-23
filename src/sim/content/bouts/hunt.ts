// The Hunt's round (docs/design/thornfray.md): one giant against the seven
// others. Each plays for itself, and the hunted cannot hurt each other: the
// hunter scores by catching them, they score by bringing it down, and whoever
// does becomes it, those that have not been it before the others
// (royale/bouts/goal_hunter.ts, hunter.ts). The first to fifteen points, or
// the one ahead once four minutes have run; a fall costs five seconds; the
// yard's edge never moves.

import { hunterGoal } from '../../royale/bouts/goal_hunter';
import { hunterScorer } from '../../royale/bouts/score_hunter';
import { HUNT_BOTS } from '../bots/bout_skills';
import { HUNTER } from './hunter';
import { STATURE } from './stature';
import type { BoutKind } from './types';

// 2: the role goes round the champions that struck, and the hunted are told
// it comes from further away.
export const HUNT: BoutKind = {
  id: 'hunt',
  version: 3,
  base: 'respawn',
  playS: 240,
  scoreTo: 15,
  sides: 'hunter',
  hunter: HUNTER,
  stature: STATURE,
  yard: { radius: 40 },
  edge: { burn: 0.08 },
  goals: [hunterGoal(HUNTER)],
  count: hunterScorer,
  ties: ['falls', 'reached', 'seat'],
  bots: HUNT_BOTS,
};
