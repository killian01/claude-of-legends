// Sabran, the Graveknock. Mage (docs/design/sabran.md): a sexton who
// strikes the ground and the dead climb out (content/wights.ts, ADR 0038).

import { SILTWIGHTS } from '../wights';
import type { ChampionDef } from './index';

export const SABRAN: ChampionDef = {
  id: 'sabran',
  name: 'Sabran, the Graveknock',
  role: 'Mage',
  released: false,
  blurb: 'A sexton who knocks on the ground and the dead answer. The dead fight, Sabran is frail.',
  passive: {
    name: 'Restless Ground',
    description:
      'In a fight Sabran knocks every 2 seconds and a Siltwight climbs out, more when anything ' +
      'falls nearby. Out of a fight, every 5 seconds until 4 stand.',
    pack: SILTWIGHTS,
  },
  base: {
    hp: 500,
    mana: 420,
    ad: 46,
    ap: 0,
    armor: 20,
    mr: 30,
    attackRange: 5,
    attackSpeed: 0.62,
    moveSpeed: 3.65,
    hpRegen: 1.2,
    manaRegen: 1.8,
    radius: 0.6,
  },
  growth: { hp: 80, mana: 40, ad: 2.6, armor: 2, mr: 1.3 },
  abilities: {
    Q: {
      name: 'Wake the Village',
      manaCost: 50,
      cooldown: 6,
      castRange: 7,
      windup: 0.25,
      spec: { kind: 'burst', radius: 1, effects: [] },
    },
    W: {
      name: 'Marked for Earth',
      manaCost: 50,
      cooldown: 10,
      castRange: 9,
      spec: { kind: 'skillshot', speed: 20, radius: 0.5, range: 9, onHit: [] },
    },
    E: {
      name: 'Hollow Step',
      manaCost: 70,
      cooldown: 16,
      castRange: 12,
      spec: { kind: 'burst', radius: 1, effects: [] },
    },
    R: {
      name: 'Open the Barrow',
      manaCost: 100,
      cooldown: 110,
      castRange: 3,
      spec: { kind: 'burst', radius: 3, effects: [] },
    },
  },
};
