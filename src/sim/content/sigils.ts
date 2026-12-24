// The four launch Sigils (game definition): every participant picks two at
// champion select (a fixed default until the select screen lands in phase 6).
// Data-as-code on the same CastSpec primitives as abilities.

import type { CastSpec } from '../combat/casting';
import { STILLWARD_COOLDOWN, STILLWARD_SECONDS } from './stillward';

export interface SigilDef {
  id: string;
  name: string;
  cooldown: number;
  castRange: number;
  spec: CastSpec;
  // false: made and tested, offered to nobody and taken from nobody yet.
  released?: false;
}

// 150 s (down from 210) and range 5.5 (up from 4.5): the old blink was both
// rarer and shorter than several champion dashes, which made the marquee
// sigil read as a downgrade (gap analysis).
const RIFTSTEP: SigilDef = {
  id: 'riftstep',
  name: 'Riftstep',
  cooldown: 150,
  castRange: 5.5,
  spec: { kind: 'dash', range: 5.5 },
};

const ZEPHYR: SigilDef = {
  id: 'zephyr',
  name: 'Zephyr',
  cooldown: 150,
  castRange: 0,
  spec: {
    kind: 'self_or_ally',
    searchRadius: 0,
    effects: [{ kind: 'buff', duration: 6, msPct: 0.35 }],
  },
};

// 100 plus 15 percent max health: the old flat 220 was 39 percent of a
// level-1 bar and a rounding error at 18; the pct half keeps it a real
// button all game.
const MEND: SigilDef = {
  id: 'mend',
  name: 'Mend',
  cooldown: 150,
  castRange: 7,
  spec: {
    kind: 'self_or_ally',
    searchRadius: 2.5,
    effects: [{ kind: 'heal', base: 100, maxHpPct: 0.15 }],
  },
};

const SEAR: SigilDef = {
  id: 'sear',
  name: 'Sear',
  cooldown: 120,
  castRange: 7,
  spec: {
    kind: 'enemy_target',
    searchRadius: 2,
    effects: [
      { kind: 'dot', duration: 3, perSecond: 30, dtype: 'magic' },
      { kind: 'grievous', duration: 3, factor: 0.4 },
    ],
  },
};

// The dome that stops shots (src/sim/stillward.ts). Hidden until its painting
// is in: docs/design/stillward.md says what the night that turns it on does.
export const STILLWARD: SigilDef = {
  id: 'stillward',
  name: 'Stillward',
  cooldown: STILLWARD_COOLDOWN,
  castRange: 0,
  spec: {
    kind: 'self_or_ally',
    searchRadius: 0,
    effects: [{ kind: 'stillward', duration: STILLWARD_SECONDS }],
  },
  released: false,
};

const EVERY_SIGIL: readonly SigilDef[] = [RIFTSTEP, ZEPHYR, MEND, SEAR, STILLWARD];

// What a participant may pick, in the order the screens show them.
export const SIGIL_LIST: readonly SigilDef[] = EVERY_SIGIL.filter((s) => s.released !== false);

export const SIGILS: Readonly<Record<string, SigilDef>> = Object.fromEntries(
  SIGIL_LIST.map((s) => [s.id, s]),
);
