// Team Takedowns' round (docs/design/thornfray.md): four against four, each
// side landing and coming back on its own half of the yard, every takedown
// one for its side (royale/bouts/count.ts takedownScorer), a fall costing
// five seconds, the first side to thirty, or the one ahead once five
// minutes have run; level then, the next takedown decides. The yard's edge
// never moves; the outside burns 8 percent of the maximum health a second.

import { takedownScorer } from '../../royale/bouts/count';
import { TEAM_BOTS } from '../bots/bout_skills';
import { STATURE } from './stature';
import type { BoutKind } from './types';

export const TEAM_TAKEDOWNS: BoutKind = {
  id: 'team_takedowns',
  version: 2,
  base: 'respawn',
  playS: 300,
  scoreTo: 30,
  sides: 'halves',
  stature: STATURE,
  yard: { radius: 40 },
  edge: { burn: 0.08 },
  count: takedownScorer,
  ties: ['falls', 'reached', 'seat'],
  bots: TEAM_BOTS,
};
