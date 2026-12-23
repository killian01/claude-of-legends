// Sabran, the Graveknock. Mage (docs/design/sabran.md): a sexton who
// strikes the ground and the dead climb out (content/wights.ts, ADR 0038).

import { SILTWIGHTS } from '../wights';
import type { ChampionDef } from './index';

export const SABRAN: ChampionDef = {
  id: 'sabran',
  name: 'Sabran, the Graveknock',
  role: 'Mage',
  released: false,
  blurb: 'A sexton who raises the dead. Stay behind them: alone, you are frail.',
  passive: {
    name: 'Restless Ground',
    description:
      'In a fight, a dead one climbs out every 2 seconds, more when anything falls nearby. ' +
      'Outside a fight, every 5 seconds until 4 stand. On the Wanderseed, they finish off the ' +
      'weak and hit harder in a crowd.',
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
  // A clod of grave-earth off the swing: it bursts a little around what it
  // hits, and the rod never touches the ground.
  attackSplash: { radius: 1.4, share: 0.4 },
  abilities: {
    Q: {
      name: 'Wake the Village',
      manaCost: 40,
      cooldown: 6,
      castRange: 7,
      windup: 0.25,
      spec: { kind: 'crack', range: 7, radius: 0.4, count: 3 },
    },
    W: {
      name: 'Marked for Earth',
      manaCost: 50,
      cooldown: 10,
      castRange: 9,
      spec: {
        kind: 'skillshot',
        speed: 22,
        radius: 0.55,
        range: 9,
        onHit: [{ kind: 'hunt', msPct: 0.3, duration: 3 }],
      },
    },
    E: {
      name: 'Hollow Step',
      manaCost: 70,
      cooldown: 16,
      castRange: 12,
      spec: { kind: 'hollow', range: 12 },
    },
    R: {
      name: 'Open the Barrow',
      manaCost: 100,
      cooldown: 110,
      castRange: 3,
      // The staff goes up: a foe sees the ring and can leave it.
      windup: 0.55,
      spec: {
        kind: 'barrow',
        radius: 2.2,
        count: 6,
        duration: 6,
        slowPct: 0.2,
        slowS: 1,
        returnS: 0,
      },
      atRank: [
        {
          rank: 3,
          spec: {
            kind: 'barrow',
            radius: 2.2,
            count: 6,
            duration: 6,
            slowPct: 0.2,
            slowS: 1,
            returnS: 2,
          },
        },
      ],
    },
  },
};
