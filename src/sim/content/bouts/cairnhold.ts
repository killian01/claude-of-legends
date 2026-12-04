// Cairnhold (CONTEXT.md: Cairnhold, Cairn; docs/design/cairnhold.md): the
// most seconds held over three cairns standing around the heart of the
// Thornyard (royale/bouts/goal_cairnhold.ts), in the Ruins or the Cliffs.
// Stand alone in a cairn two seconds to claim it; it stays yours until
// someone else does, and every cairn you hold counts its seconds for you.
// Respawn's death, a fall costing five seconds and the walk back. One
// closing (phase 5) to 34 m from 65 to 80 s, the light held to 115 s, the
// outside burning from the first second. Ten caches at landing, back 40 s
// after opened. Its count is its own (royale/bouts/score_cairnhold.ts).

import { cairnGoal } from '../../royale/bouts/goal_cairnhold';
import { cairnholdScorer } from '../../royale/bouts/score_cairnhold';
import { CAIRNHOLD_BOTS } from '../bots/bout_skills';
import type { BoutKind } from './types';

export const CAIRNHOLD: BoutKind = {
  id: 'cairnhold',
  name: 'Cairnhold',
  rule: 'Hold the cairns longest',
  card: [
    'Hold the three cairns longest',
    'Stand alone in one 2 s to claim it',
    'It stays yours until it is taken',
  ],
  version: 1,
  released: true,
  base: 'respawn',
  playS: 100,
  // The Ruins and the Cliffs alone, as Emberstray: the Lakes' and the
  // Groves' hearts are water and thicket, and the Sanctuary's and the Open
  // ground's stand on the poles' landmarks.
  thornyard: { radius: 40, regions: ['ruins', 'cliffs'] },
  dusk: {
    closings: [{ radius: 34, closeFrom: 65, closeTo: 80, holdTo: 115, burn: 0.06 }],
    edgeSpeed: 1.1,
    burnBefore: 0.04,
    lightOutS: 115,
  },
  systems: { clamors: true },
  caches: { count: 10, backS: 40 },
  goals: [cairnGoal],
  count: cairnholdScorer,
  ties: ['falls', 'reached', 'seat'],
  // The claim errand (royale/bot/bout_calls.ts): to the nearest cairn not
  // its own, stood in until it is; holding all three, it guards one.
  bots: CAIRNHOLD_BOTS,
  hud: { word: 's held', place: false },
};
