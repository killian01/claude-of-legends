// What the tests of a round's bots share: an observation built by hand on
// the fake layout, one champion at `here` and whoever a test puts around
// it, and the slot's decision with why it was made.

import { ROYALE_SKILLS, type RoyaleSkill } from '../src/sim/content/bots/royale_skills';
import type { BoutBots, BoutKind } from '../src/sim/content/bouts/types';
import { dirTo, type Vec3 } from '../src/sim/geo';
import type { Action, ObsBout, Observation, ObsRoyale, ObsUnit } from '../src/sim/policy';
import { Rng } from '../src/sim/rng';
import { decide } from '../src/sim/royale/bot/brain';
import { buildSense } from '../src/sim/royale/bot/sense';
import type { DuskState } from '../src/sim/royale/types';
import { fakeLayout, sph } from './royale_fixture';

export const layout = fakeLayout();
export const { gentle, normal, strong } = ROYALE_SKILLS;
export const SKILLS = [gentle, normal, strong];
export const here = sph(1, 0.2, 0.1);
export const east = dirTo(here, sph(0, 0, 1)) as Vec3;
export const north = dirTo(here, sph(0, 1, 0)) as Vec3;
export const south = dirTo(here, sph(0, -1, 0)) as Vec3;
export const west = dirTo(here, sph(0, 0, -1)) as Vec3;
// The slot's time: ten seconds after the landing (dropEndsAt 10).
export const NOW = 20;

// A skill whose eye never misses a slot: the tests read the decision, not
// the attention's roll.
export const sure = (s: RoyaleSkill): RoyaleSkill => ({ ...s, attention: 1 });

// A bout's calm around `center`: the yard lit, its first closing next.
export function yard(center: Vec3 = here, over: Partial<DuskState> = {}): DuskState {
  return {
    phase: 0,
    now: { center, radius: 40 },
    next: { center, radius: 26 },
    phaseEndsAt: 70,
    shrinking: false,
    burn: 0.04,
    ...over,
  };
}

export function boutOf(kind: BoutKind): ObsBout {
  return { kind: kind.id, index: 0, count: 0, place: 1, best: 0 };
}

// The royale block of `kind`'s bout, or (inBout false) the same scene on
// the planet in the kind's variant.
export function royale(kind: BoutKind, inBout: boolean, over: Partial<ObsRoyale> = {}): ObsRoyale {
  return {
    variant: kind.base,
    stage: 'play',
    dropEndsAt: 10,
    endsAt: 10 + kind.playS,
    dusk: yard(),
    caches: [],
    pads: [],
    drop: null,
    opening: null,
    flying: false,
    score: 0,
    alive: 8,
    leader: null,
    ...(inBout ? { bout: boutOf(kind) } : {}),
    ...over,
  };
}

export function obs(units: ObsUnit[], r: ObsRoyale, self = {}, at: Vec3 = here): Observation {
  return {
    tick: NOW * 20,
    time: NOW,
    winner: null,
    self: {
      id: 1,
      team: 0,
      x: at.x,
      y: at.y,
      z: at.z,
      hp: 1000,
      maxHp: 1000,
      hpFrac: 1,
      mana: 300,
      maxMana: 300,
      level: 7,
      gold: 0,
      dead: false,
      abilityReady: { Q: false, W: false, E: false, R: false },
      abilityRanks: { Q: 1, W: 1, E: 1, R: 0 },
      skillPoints: 0,
      sigils: ['riftstep', 'mend'],
      sigilReady: [false, false],
      items: [],
      championId: 'sylra',
      attackRange: 6,
      attackReadyAt: 0,
      lane: null,
      struckAt: null,
      dest: null,
      moveSpeed: 3.7,
      ...self,
    },
    units,
    royale: r,
  };
}

export function enemy(id: number, at: Vec3, extra: Partial<ObsUnit> = {}): ObsUnit {
  return {
    id,
    kind: 'champion',
    friendly: false,
    x: at.x,
    y: at.y,
    z: at.z,
    hpFrac: 1,
    radius: 0.65,
    level: 7,
    items: [],
    championId: 'dain',
    vx: 0,
    vy: 0,
    vz: 0,
    ...extra,
  };
}

export function point(a: Action): Vec3 {
  if (a.kind !== 'move') throw new Error(`no point in ${a.kind}`);
  return { x: a.x, y: a.y ?? 0, z: a.z };
}

// The slot's decision and why, with the bout's numbers given to the
// policy (null on the planet).
export function play(o: Observation, skill: RoyaleSkill, bots: BoutBots | null, seed = 1) {
  let why = '';
  const a = decide(
    o,
    new Rng(seed),
    layout,
    skill,
    (w) => {
      why = w;
    },
    bots,
  );
  return { why, a };
}

export function sense(o: Observation, skill: RoyaleSkill, bots: BoutBots | null) {
  return buildSense(o, o.royale!, layout, skill, bots);
}
