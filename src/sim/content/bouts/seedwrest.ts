// Seedwrest (CONTEXT.md: Seedwrest, Sunpith; docs/design/seedwrest.md): the
// most seconds carrying the Sunpith, one glowing pith lying at the heart of
// the Thornyard (royale/bouts/goal_seedwrest.ts). Walk over it to take it
// up; fell its carrier and it lies where they fell; left alone ten seconds,
// it goes home. Respawn's death, a fall costing five seconds and the walk
// back. One closing (phase 5) to 32 m from 60 to 75 s, the light held to
// 115 s, the outside burning from the first second. Ten caches at landing,
// back 40 s after opened. Its count is its own
// (royale/bouts/score_seedwrest.ts): the carrier counts its seconds, and
// taking the carrier down counts five more.

import { sunpithGoal } from '../../royale/bouts/goal_seedwrest';
import { seedwrestScorer } from '../../royale/bouts/score_seedwrest';
import { SEEDWREST_BOTS } from '../bots/bout_skills';
import type { BoutKind } from './types';

export const SEEDWREST: BoutKind = {
  id: 'seedwrest',
  name: 'Seedwrest',
  rule: 'Carry the Sunpith most',
  card: [
    'Carry the Sunpith the longest',
    'Walk over it to take it up',
    'Fell its carrier: +5 s, it drops there',
  ],
  version: 1,
  released: true,
  base: 'respawn',
  playS: 100,
  thornyard: { radius: 40, regions: ['ruins', 'cliffs'] },
  dusk: {
    closings: [{ radius: 32, closeFrom: 60, closeTo: 75, holdTo: 115, burn: 0.06 }],
    edgeSpeed: 1.1,
    burnBefore: 0.04,
    lightOutS: 115,
  },
  systems: { clamors: true },
  caches: { count: 10, backS: 40 },
  goals: [sunpithGoal],
  count: seedwrestScorer,
  ties: ['falls', 'reached', 'seat'],
  // The wrest errand (royale/bot/bout_calls.ts): to the Sunpith lying
  // loose, after its carrier, or holding it in the light.
  bots: SEEDWREST_BOTS,
  hud: { word: 's carried', place: false },
};
