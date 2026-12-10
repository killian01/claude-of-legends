// Wreathfall (CONTEXT.md: Wreathfall, Gildwreath; docs/design/wreathfall.md):
// the most takedowns. The standing champion with the most wears the
// Gildwreath (royale/bouts/goal_wreathfall.ts), seen by everyone, and
// taking its wearer down counts three (royale/bouts/score_wreathfall.ts):
// the leader is hunted, and one won fight can turn the bout. Respawn's
// death, a fall costing five seconds and the walk back. Two closings, to
// 32 m from 40 to 55 s and to 24 m from 75 to 88 s, the light held to
// 115 s, the outside burning from the first second, so the fights draw
// closer as the clock runs. Ten caches at landing, back 40 s after opened.

import { gildwreathGoal } from '../../royale/bouts/goal_wreathfall';
import { wreathfallScorer } from '../../royale/bouts/score_wreathfall';
import { WREATHFALL_BOTS } from '../bots/bout_skills';
import type { BoutKind } from './types';

export const WREATHFALL: BoutKind = {
  id: 'wreathfall',
  name: 'Wreathfall',
  rule: 'Most takedowns wins',
  card: [
    'Take down the most champions',
    'The leader wears the Gildwreath',
    'Take its wearer down: it counts 3',
  ],
  version: 1,
  released: true,
  base: 'respawn',
  playS: 100,
  thornyard: { radius: 40 },
  dusk: {
    closings: [
      { radius: 32, closeFrom: 40, closeTo: 55, holdTo: 75, burn: 0.05 },
      { radius: 24, closeFrom: 75, closeTo: 88, holdTo: 115, burn: 0.07 },
    ],
    edgeSpeed: 1.1,
    burnBefore: 0.04,
    lightOutS: 115,
  },
  systems: { clamors: true },
  caches: { count: 10, backS: 40 },
  goals: [gildwreathGoal],
  count: wreathfallScorer,
  ties: ['reached', 'falls', 'seat'],
  // The crown errand (royale/bot/bout_calls.ts): after the enemy wearing
  // the Gildwreath, else the hunt.
  bots: WREATHFALL_BOTS,
  hud: { word: 'felled', place: false },
};
