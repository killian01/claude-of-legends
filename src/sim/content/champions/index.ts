// The champion registry: data-as-code records merged into one table the
// engine reads. One file per champion; new champions are the flagship
// community contribution. Passives hook into the engine through
// ChampionPassive (src/sim/passive_types.ts); Sylra's marks live entirely
// in her ability specs, so her passive entry is descriptive only.

import type { AbilityDef } from '../../combat/casting';
import type { ChampionPassive } from '../../passive_types';
import type { AbilityKey } from '../../types';
import type { LaneId } from '../map';
import type { AttackSoundId } from '../sounds';
import { ASHVYN } from './ashvyn';
import { DAIN, SOLO_DAIN } from './dain';
import { ELOWEN } from './elowen';
import { FENN } from './fenn';
import { KORRATH } from './korrath';
import { MAERA } from './maera';
import { NISK } from './nisk';
import { OSTRAND } from './ostrand';
import { RHOKA } from './rhoka';
import { SABRAN } from './sabran';
import { SYLRA } from './sylra';
import { TORV } from './torv';
import { VESK } from './vesk';
import { VORRUND } from './vorrund';
import { YSMER } from './ysmer';

export interface ChampionBaseStats {
  hp: number;
  mana: number;
  ad: number;
  ap: number;
  armor: number;
  mr: number;
  attackRange: number;
  attackSpeed: number;
  moveSpeed: number;
  hpRegen: number;
  manaRegen: number;
  radius: number;
}

export interface ChampionGrowth {
  hp: number;
  mana: number;
  ad: number;
  armor: number;
  mr: number;
}

export type ChampionRole =
  | 'Tank'
  | 'Fighter'
  | 'Mage'
  | 'Battlemage'
  | 'Assassin'
  | 'Marksman'
  | 'Support'
  | 'Skirmisher';

// The home lane of a role (docs/design/roster.md, the coverage check): top
// for the tank and the fighter, mid for the mage, the assassin and the
// battlemage, bot for the marksman and the support. The skirmisher is flex
// and has none: it takes the lane with a seat open (src/sim/lanes.ts).
export const HOME_LANES: Readonly<Record<ChampionRole, LaneId | null>> = {
  Tank: 'top',
  Fighter: 'top',
  Mage: 'mid',
  Battlemage: 'mid',
  Assassin: 'mid',
  Marksman: 'bot',
  Support: 'bot',
  Skirmisher: null,
};

export function homeLane(role: ChampionRole | null | undefined): LaneId | null {
  return role ? HOME_LANES[role] : null;
}

// The damage a role deals mostly, what "build against magic" reads
// (plan-bots phase 12): the supports count on neither side.
export const ROLE_DAMAGE: Readonly<Record<ChampionRole, 'magic' | 'physical' | 'mixed'>> = {
  Tank: 'physical',
  Fighter: 'physical',
  Mage: 'magic',
  Battlemage: 'magic',
  Assassin: 'physical',
  Marksman: 'physical',
  Support: 'mixed',
  Skirmisher: 'physical',
};

export interface ChampionDef {
  id: string;
  name: string;
  role: ChampionRole;
  // One line of play-style intent, shown on the select screen.
  blurb: string;
  passive: ChampionPassive;
  base: ChampionBaseStats;
  growth: ChampionGrowth;
  abilities: Record<AbilityKey, AbilityDef>;
  // The basic attack's sound, one of the palette (content/sounds.ts): a
  // forged creator's pick. Absent, the model's weapon decides.
  attackSound?: AttackSoundId;
  // The basic attack bursts on what it hits: every other foe within `radius`
  // takes `share` of the strike (Sabran's clod of grave-earth).
  attackSplash?: { radius: number; share: number };
  // The release switch: a champion still being built carries `false` and
  // is dealt nowhere (no select screen, no bot seat, no royale pool, no
  // id a host accepts); only UNRELEASED_CHAMPIONS, which the match's
  // champion registry reads for tests, knows it. Absent means released.
  released?: boolean;
}

const ALL: readonly ChampionDef[] = [
  KORRATH,
  DAIN,
  SYLRA,
  FENN,
  ELOWEN,
  VESK,
  ASHVYN,
  MAERA,
  TORV,
  RHOKA,
  NISK,
  OSTRAND,
  YSMER,
  SABRAN,
  VORRUND,
];

const RELEASED: readonly ChampionDef[] = ALL.filter((c) => c.released !== false);

export const CHAMPIONS: Readonly<Record<string, ChampionDef>> = Object.fromEntries(
  RELEASED.map((c) => [c.id, c]),
);

export const CHAMPION_LIST: readonly ChampionDef[] = RELEASED;

// The champions still behind the switch, by id: built and tested, never
// dealt (docs/design/ostrand.md, the slices).
export const UNRELEASED_CHAMPIONS: Readonly<Record<string, ChampionDef>> = Object.fromEntries(
  ALL.filter((c) => c.released === false).map((c) => [c.id, c]),
);

// The kit of a champion already in a match, released or not: what a bot
// seated on it plays by. Nothing deals an unreleased champion, so live
// matches only ever reach the first table.
export function championDef(id: string, soloRoyale = false): ChampionDef | undefined {
  if (soloRoyale && id === DAIN.id) return SOLO_DAIN;
  return CHAMPIONS[id] ?? UNRELEASED_CHAMPIONS[id];
}

export const DEFAULT_CHAMPION_ID = SYLRA.id;
