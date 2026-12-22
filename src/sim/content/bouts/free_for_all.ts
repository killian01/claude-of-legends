// Free For All's round (docs/design/thornfray.md): every takedown counts
// one for its last hit (royale/bouts/count.ts takedownScorer), a fall costs
// five seconds, the first seat to ten takedowns wins, or the best once four
// minutes have run. The yard's edge never moves; the outside burns 8
// percent of the maximum health a second.

import { takedownScorer } from '../../royale/bouts/count';
import { FREE_FOR_ALL_BOTS } from '../bots/bout_skills';
import type { BoutKind } from './types';

export const FREE_FOR_ALL: BoutKind = {
  id: 'free_for_all',
  version: 1,
  base: 'respawn',
  playS: 240,
  scoreTo: 10,
  yard: { radius: 40 },
  edge: { burn: 0.08 },
  count: takedownScorer,
  ties: ['falls', 'reached', 'seat'],
  bots: FREE_FOR_ALL_BOTS,
};
