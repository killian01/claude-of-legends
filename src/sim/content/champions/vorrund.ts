// Vorrund, the Gatewrest. Tank (docs/design/vorrund.md): he carries half a
// fortress gate, and plants it where it says who passes. In hand it is his
// guard; planted, his hands are free and three of his keys change
// (AbilityDef.planted, src/sim/gate.ts).

import { GATE } from '../gate';
import type { ChampionDef } from './index';

export const VORRUND: ChampionDef = {
  id: 'vorrund',
  name: 'Vorrund, the Gatewrest',
  role: 'Tank',
  blurb: 'He plants a gate that lets friends through and keeps enemies and their shots out.',
  // Behind the switch until his body, his gate and his bots are made
  // (docs/design/vorrund.md, Slices).
  released: false,
  passive: {
    name: 'Barred',
    description:
      'Gate in hand: champions hurt him 12 percent less from the front. Gate planted: ' +
      'he attacks 25 percent faster.',
    gate: GATE,
  },
  base: {
    hp: 640,
    mana: 320,
    ad: 60,
    ap: 0,
    armor: 31,
    mr: 31,
    attackRange: 1.8,
    attackSpeed: 0.62,
    moveSpeed: 3.6,
    hpRegen: 2.2,
    manaRegen: 1.2,
    radius: 0.75,
  },
  growth: { hp: 98, mana: 35, ad: 3.5, armor: 3.1, mr: 1.9 },
  abilities: {
    Q: {
      // The door swung flat: wide, slow to start, and it moves people.
      name: 'Slam Shut',
      manaCost: 35,
      cooldown: 6,
      castRange: 3.8,
      windup: 0.35,
      spec: {
        kind: 'cone',
        range: 3.8,
        halfAngle: Math.PI / 3,
        onHit: [
          { kind: 'damage', base: 90, adRatio: 0.45, dtype: 'physical' },
          { kind: 'knockback', distance: 1 },
          // Or his own push would let a foe who runs get away.
          { kind: 'slow', pct: 0.3, duration: 1.2 },
        ],
      },
      // Two fists, close and quick.
      planted: {
        castRange: 2.8,
        windup: 0.2,
        spec: {
          kind: 'cone',
          range: 2.8,
          halfAngle: Math.PI / 4,
          onHit: [
            { kind: 'damage', base: 90, adRatio: 0.6, dtype: 'physical' },
            { kind: 'slow', pct: 0.35, duration: 1.5 },
          ],
        },
      },
    },
    W: {
      // The cooldown is the beat before it can be taken back; the wait to
      // plant it again is the gate's own (content/gate.ts).
      name: 'Plant the Gate',
      manaCost: 45,
      cooldown: 1.5,
      castRange: 5,
      windup: 0.25,
      spec: { kind: 'gate' },
    },
    E: {
      // Behind the door, step by step: the first champion met is carried.
      name: 'Battering Walk',
      manaCost: 50,
      cooldown: 14,
      castRange: 7,
      spec: {
        kind: 'dash',
        range: 7,
        speed: 6.5,
        passThrough: [{ kind: 'damage', base: 70, adRatio: 0.3, dtype: 'physical' }],
        carry: {
          onWall: [
            { kind: 'damage', base: 60, adRatio: 0.2, dtype: 'physical' },
            { kind: 'stun', duration: 0.9 },
          ],
        },
      },
      // The gate planted: he charges back to it.
      planted: {
        castRange: 12,
        spec: {
          kind: 'dash',
          range: 12,
          speed: 13,
          toGate: true,
          landRadius: 2,
          passThrough: [{ kind: 'damage', base: 70, adRatio: 0.3, dtype: 'physical' }],
          onLand: [{ kind: 'slow', pct: 0.3, duration: 1 }],
        },
      },
    },
    R: {
      name: 'Open House',
      manaCost: 90,
      cooldown: 110,
      castRange: 7,
      windup: 0.4,
      spec: {
        kind: 'open_gate',
        reach: 7,
        pull: 4.2,
        duration: 1.5,
        slamRadius: 3.2,
        onSlam: [
          { kind: 'damage', base: 190, adRatio: 0.5, dtype: 'magic' },
          { kind: 'stun', duration: 1 },
        ],
      },
    },
  },
};
