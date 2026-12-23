// The Sexton: the brain posted on a house bot's Sabran
// (content/playbooks/sexton.ts). A house style like the others, never
// drawn: it goes with its champion (house.ts).

import { playbookPolicy } from '../../playbook/interpreter';
import { SEXTON_PLAYBOOK } from '../playbooks/sexton';
import type { BotDef } from './laner';

export const SEXTON: BotDef = {
  id: 'sexton',
  name: 'Sexton',
  policy: playbookPolicy(SEXTON_PLAYBOOK),
  playbook: SEXTON_PLAYBOOK,
  champion: 'sabran',
};
