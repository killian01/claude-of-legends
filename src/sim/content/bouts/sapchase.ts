// Sapchase (CONTEXT.md: Sapchase, Sapwell; docs/design/sapchase.md): the
// most Sapwells drunk. One well stands at a time inside the Thornyard
// (royale/bouts/goal_sapchase.ts), in the Ruins or the Cliffs; stand in it
// alone 1.5 s to drink it, and the next wells up at once 16 to 30 m away,
// so every drink starts a race to the next. Respawn's death, a fall
// costing five seconds and the walk back. One closing (phase 5) to 34 m
// from 65 to 80 s, the light held to 115 s, the outside burning from the
// first second. Ten caches at landing, back 40 s after opened. Its count is
// its own (royale/bouts/score_sapchase.ts). Registered and out of the pool
// until its release with its News on 2026-12-17, and in it since.

import { sapwellGoal } from '../../royale/bouts/goal_sapchase';
import { sapchaseScorer } from '../../royale/bouts/score_sapchase';
import { SAPCHASE_BOTS } from '../bots/bout_skills';
import type { BoutKind } from './types';

export const SAPCHASE: BoutKind = {
  id: 'sapchase',
  name: 'Sapchase',
  rule: 'Drink the most Sapwells',
  card: [
    'One Sapwell wells up at a time',
    'Stand alone in it 1.5 s to drink it',
    'The next wells up somewhere else',
  ],
  version: 1,
  released: true,
  base: 'respawn',
  playS: 100,
  // The Ruins and the Cliffs alone, as Cairnhold and Emberstray: the
  // Lakes' and the Groves' hearts are water and thicket.
  thornyard: { radius: 40, regions: ['ruins', 'cliffs'] },
  dusk: {
    closings: [{ radius: 34, closeFrom: 65, closeTo: 80, holdTo: 115, burn: 0.06 }],
    edgeSpeed: 1.1,
    burnBefore: 0.04,
    lightOutS: 115,
  },
  systems: { clamors: true },
  caches: { count: 10, backS: 40 },
  goals: [sapwellGoal],
  count: sapchaseScorer,
  ties: ['reached', 'falls', 'seat'],
  // The claim errand (royale/bot/bout_calls.ts claimCall): to the well and
  // stood in until it is drunk.
  bots: SAPCHASE_BOTS,
  hud: { word: 'drunk', place: false },
};
