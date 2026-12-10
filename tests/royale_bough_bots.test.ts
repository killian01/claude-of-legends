// The house bot plays to its planet Bough (docs/design/planet-boughs.md,
// src/sim/royale/bot/boughs.ts quakePad, fight.ts pickTarget): a Quakestep
// holder rides a pad that lands on an enemy it would fight, a Dusksap
// holder takes a fight a few meters past the light's edge. Without the
// card neither does.

import { describe, expect, it } from 'vitest';
import {
  DUSKSAP_DARK_M,
  QUAKE_CALL_LAND_M,
  QUAKE_LAND_M,
  QUAKE_PAD_M,
  ROYALE_SKILLS,
} from '../src/sim/content/bots/royale_skills';
import { QUAKESTEP_REACH_M } from '../src/sim/content/grafts';
import { dirTo, dist, type Vec3 } from '../src/sim/geo';
import type { Action, Observation, ObsRoyale, ObsUnit } from '../src/sim/policy';
import { Rng } from '../src/sim/rng';
import { holdsEdge, quakePad, quakeToward } from '../src/sim/royale/bot/boughs';
import { decide } from '../src/sim/royale/bot/brain';
import { pickTarget } from '../src/sim/royale/bot/fight';
import { buildSense, p3 } from '../src/sim/royale/bot/sense';
import { along } from '../src/sim/royale/layout';
import type { DuskState } from '../src/sim/royale/types';
import { fakeLayout, R, sph } from './royale_fixture';

const layout = fakeLayout();
const { normal, strong } = ROYALE_SKILLS;
const here = sph(1, 0.2, 0.1);
const east = dirTo(here, sph(0, 0, 1)) as Vec3;
const north = dirTo(here, sph(0, 1, 0)) as Vec3;
function dusk(): DuskState {
  const center = sph(1, 0, 0);
  return {
    phase: 1,
    now: { center, radius: 2 * R },
    next: { center, radius: 88 },
    phaseEndsAt: 100,
    shrinking: false,
    burn: 0,
  };
}

// No points earned yet: the field is left out and read as none.
function royale(over: Partial<ObsRoyale> = {}): ObsRoyale {
  return {
    variant: 'respawn',
    stage: 'play',
    dropEndsAt: 10,
    endsAt: 610,
    dusk: dusk(),
    caches: [],
    pads: [],
    drop: null,
    opening: null,
    flying: false,
    alive: 50,
    leader: null,
    ...over,
  } as ObsRoyale;
}

function obs(units: ObsUnit[], r: Partial<ObsRoyale> = {}, self = {}): Observation {
  return {
    tick: 2400,
    time: 120,
    winner: null,
    self: {
      id: 1,
      team: 0,
      x: here.x,
      y: here.y,
      z: here.z,
      hp: 600,
      maxHp: 600,
      hpFrac: 1,
      mana: 300,
      maxMana: 300,
      level: 3,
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
    royale: royale(r),
  };
}

function enemy(id: number, at: Vec3, extra: Partial<ObsUnit> = {}): ObsUnit {
  return {
    id,
    kind: 'champion',
    friendly: false,
    x: at.x,
    y: at.y,
    z: at.z,
    hpFrac: 1,
    radius: 0.65,
    level: 3,
    items: [],
    championId: 'dain',
    vx: 0,
    vy: 0,
    vz: 0,
    ...extra,
  };
}

function sense(o: Observation, skill = normal) {
  return buildSense(o, o.royale!, layout, skill);
}

function whyOf(o: Observation, skill = strong): { why: string; a: Action } {
  let why = '';
  const a = decide(o, new Rng(1), layout, skill, (w) => {
    why = w;
  });
  return { why, a };
}

// A small light round `here`, its edge 30 m out.
function smallLight(): DuskState {
  return { ...dusk(), now: { center: here, radius: 30 }, next: { center: here, radius: 20 } };
}

describe('Dusksap', () => {
  it('takes a fight a few meters past the edge, and no farther', () => {
    const past = enemy(7, along(here, east, 30 + DUSKSAP_DARK_M - 1, R));
    const far = enemy(8, along(here, east, 30 + DUSKSAP_DARK_M + 1, R));
    const r = { dusk: smallLight() };
    expect(pickTarget(sense(obs([past], r)), 60)).toBeNull();
    expect(pickTarget(sense(obs([past], { ...r, grafts: ['dusksap'] })), 60)?.id).toBe(7);
    expect(pickTarget(sense(obs([far], { ...r, grafts: ['dusksap'] })), 60)).toBeNull();
  });

  it('takes an enemy inside the light alike, with the card or without', () => {
    const inside = enemy(7, along(here, east, 10, R));
    for (const grafts of [[], ['dusksap']]) {
      expect(pickTarget(sense(obs([inside], { dusk: smallLight(), grafts })), 60)?.id).toBe(7);
    }
  });
});

describe('Quakestep', () => {
  const padAt = along(here, east, 8, R);
  const to = along(padAt, north, 50, R);
  const pads = [{ id: 1, at: padAt, to }];

  it('rides a near pad that lands on an enemy it would fight', () => {
    const prey = enemy(7, along(to, east, QUAKE_LAND_M - 1, R));
    const s = (grafts: string[], r: Partial<ObsRoyale> = {}, units = [prey]) =>
      sense(obs(units, { pads, grafts, ...r }));
    expect(quakePad(s(['quakestep']), 0.45)).toEqual(padAt);
    expect(quakePad(s([]), 0.45)).toBeNull();
    const wide = enemy(7, along(to, east, QUAKE_LAND_M + 1, R));
    expect(quakePad(s(['quakestep'], {}, [wide]), 0.45)).toBeNull();
    const fed = enemy(7, along(to, east, 1, R), { level: 14, hpFrac: 1 });
    expect(quakePad(s(['quakestep'], {}, [fed]), 0.45)).toBeNull();
  });

  it('passes on a pad too far, or one landing in the dark', () => {
    const farAt = along(here, east, QUAKE_PAD_M + 1, R);
    const farTo = along(farAt, north, 50, R);
    const prey = enemy(7, farTo);
    const farPads = [{ id: 1, at: farAt, to: farTo }];
    expect(dist(here, farAt)).toBeGreaterThan(QUAKE_PAD_M);
    expect(quakePad(sense(obs([prey], { pads: farPads, grafts: ['quakestep'] })), 0.45)).toBeNull();
    const dark = { dusk: { ...dusk(), now: { center: here, radius: 30 } } };
    const r = { pads, grafts: ['quakestep'], ...dark };
    expect(quakePad(sense(obs([enemy(7, to)], r)), 0.45)).toBeNull();
  });

  it('walks onto the pad in a match, and never while a fight is on it', () => {
    const prey = enemy(7, along(to, east, 1, R));
    const { why, a } = whyOf(obs([prey], { pads, grafts: ['quakestep'] }));
    expect(why).toBe('quake-pad');
    expect(a).toMatchObject({ kind: 'move', x: padAt.x, y: padAt.y, z: padAt.z });
    expect(whyOf(obs([prey], { pads })).why).not.toBe('quake-pad');
    const struck = obs([prey], { pads, grafts: ['quakestep'] }, { struckAt: 119.5 });
    expect(whyOf(struck).why).not.toBe('quake-pad');
  });

  it('rides a pad that lands near its call, and none that lands away from it', () => {
    const s = (grafts: string[]) => sense(obs([], { pads, grafts }));
    const near = along(to, east, QUAKE_CALL_LAND_M - 1, R);
    expect(quakeToward(s(['quakestep']), near)).toEqual(padAt);
    expect(quakeToward(s([]), near)).toBeNull();
    expect(quakeToward(s(['quakestep']), along(to, east, QUAKE_CALL_LAND_M + 1, R))).toBeNull();
    // A goal nearer to the bot than to the landing: no throw away from it.
    expect(quakeToward(s(['quakestep']), along(here, north, 4, R))).toBeNull();
  });

  it('lands within the slam, and never on two enemies at once', () => {
    expect(QUAKE_LAND_M).toBe(QUAKESTEP_REACH_M);
    const a = enemy(7, along(to, east, 1, R));
    const b = enemy(8, along(to, north, 6, R));
    expect(quakePad(sense(obs([a, b], { pads, grafts: ['quakestep'] })), 0.45)).toBeNull();
  });

  it('keeps to a fight in its chase reach rather than ride', () => {
    const prey = enemy(7, along(to, east, 1, R));
    const low = enemy(8, along(here, north, 13, R), { hpFrac: 0.2 });
    expect(dist(here, p3(low))).toBeGreaterThan(11);
    const { why } = whyOf(obs([low, prey], { pads, grafts: ['quakestep'] }));
    expect(why).not.toBe('quake-pad');
  });

  it('takes no pad that reaches its call later than walking', () => {
    const west = { x: -east.x, y: -east.y, z: -east.z };
    const goal = along(here, east, 13, R);
    const behind = along(here, west, 15, R);
    const back = [{ id: 2, at: behind, to: along(goal, north, 10, R) }];
    expect(quakeToward(sense(obs([], { pads: back, grafts: ['quakestep'] })), goal)).toBeNull();
  });
});

describe('Dusksap at the edge', () => {
  // The bot 2 m into the dark, an enemy 4 m in.
  const me = along(here, east, 32, R);
  const self = { x: me.x, y: me.y, z: me.z };
  const prey = enemy(7, along(here, east, 34, R));

  it('stays on its fight a few meters into the dark; without the card it steps back', () => {
    const r = { dusk: smallLight() };
    expect(holdsEdge(sense(obs([prey], { ...r, grafts: ['dusksap'] }, self)))).toBe(true);
    expect(whyOf(obs([prey], { ...r, grafts: ['dusksap'] }, self)).why).not.toBe('dark');
    expect(holdsEdge(sense(obs([prey], r, self)))).toBe(false);
    expect(whyOf(obs([prey], r, self)).why).toBe('dark');
  });

  it('steps back once deeper than the card allows, or with no one to fight', () => {
    const deep = along(here, east, 30 + DUSKSAP_DARK_M + 1, R);
    const at = { x: deep.x, y: deep.y, z: deep.z };
    const g = { dusk: smallLight(), grafts: ['dusksap'] };
    expect(holdsEdge(sense(obs([prey], g, at)))).toBe(false);
    expect(holdsEdge(sense(obs([], g, self)))).toBe(false);
  });
});
