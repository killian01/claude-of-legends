// The Sexton: the house style of a champion with a summoned pack (Sabran,
// docs/design/sabran.md). The Laner's priorities with what frailty changes:
// it leaves a fight earlier and heals more before walking back out. How its
// keys are pressed, where it stands behind its dead and that it never
// recalls with a crowd standing are the pack's own reflexes and micro
// (playbook/pack_play.ts), under this playbook as under any other.

import type { PlaybookDef } from '../../playbook/types';
import { LANER_PLAYBOOK } from './laner';

const RETREAT_BELOW = 0.45;
const REST_BELOW = 0.85;

export const SEXTON_PLAYBOOK: PlaybookDef = {
  ...LANER_PLAYBOOK,
  plays: LANER_PLAYBOOK.plays.map((play) => {
    if (play.id === 'retreat') return { ...play, when: { kind: 'hp', below: RETREAT_BELOW } };
    if (play.id === 'rest') {
      return {
        ...play,
        when: { kind: 'all', of: [{ kind: 'atFountain' }, { kind: 'hp', below: REST_BELOW }] },
      };
    }
    return play;
  }),
};
