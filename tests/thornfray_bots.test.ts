// The house bots in a round (ADR 0035): the same brain reading the kind's
// numbers (content/bots/bout_skills.ts) in place of the fifty seat tunings,
// from the observation's bout block alone. On a faked observation, each
// beside the same scene on the planet: a bot strikes at its skill's odds
// from the landing, with no calm nerve and no pace; it still flees a far
// stronger enemy in a 14 m light, cornered only under 8 m; the hunt walks a
// bot with no enemy in sight toward the light it has not swept, the ground
// the light keeps first, never past a fight or into ground the Dusk takes
// before it would be back; nobody picks a landing. Then whole rounds
// through buildBoutSim: eight house bots fight from the landing in Last One
// Standing, a seat that gives no orders falls in the bottom half, and a
// lone hunter finds it across the light where a bot that does not hunt
// mostly does not.

import { describe, expect, it } from 'vitest';
import { buildBoutSim } from '../src/net/replay';
import { HUNT_STALE_S, LAST_STANDING_BOTS } from '../src/sim/content/bots/bout_skills';
import { royalePolicy } from '../src/sim/content/bots/royale';
import {
  CALM_NERVE,
  PACE_NERVE_MAX,
  PACE_NERVE_PER_SEAT,
  ROYALE_SKILLS,
  type RoyaleSkill,
} from '../src/sim/content/bots/royale_skills';
import { BOUT_KINDS } from '../src/sim/content/bouts';
import { FREE_FOR_ALL } from '../src/sim/content/bouts/free_for_all';
import { LAST_STANDING } from '../src/sim/content/bouts/last_standing';
import { BOUT_SEATS } from '../src/sim/content/bouts/match';
import type { BoutBots, BoutKind } from '../src/sim/content/bouts/types';
import { dirTo, dist, type Vec3 } from '../src/sim/geo';
import type { Action, ObsBout, Observation, ObsRoyale, ObsSweep, ObsUnit } from '../src/sim/policy';
import { Rng } from '../src/sim/rng';
import { BOUT_CALLS, boutCall, huntCall, sweepGoal } from '../src/sim/royale/bot/bout_calls';
import { corneredLightOf, decide, LAST_LIGHT_M, nerveOf } from '../src/sim/royale/bot/brain';
import { buildSense } from '../src/sim/royale/bot/sense';
import { beatDusk, duskMarginOf } from '../src/sim/royale/bot/travel';
import { depthInside, insideCap } from '../src/sim/royale/dusk';
import { boutSeatSkills } from '../src/sim/royale/fill';
import { along } from '../src/sim/royale/layout';
import type { DuskState } from '../src/sim/royale/types';
import { fakeLayout, R, sph } from './royale_fixture';
import { loadPlanet } from './royale_planet';
import {
  boutPicks,
  boutReplay,
  buildBout,
  firstRound,
  land,
  toDecision,
} from './thornfray_fixture';

const layout = fakeLayout();
const { gentle, normal, strong } = ROYALE_SKILLS;
const SKILLS = [gentle, normal, strong];
const here = sph(1, 0.2, 0.1);
const east = dirTo(here, sph(0, 0, 1)) as Vec3;
const north = dirTo(here, sph(0, 1, 0)) as Vec3;
const south = dirTo(here, sph(0, -1, 0)) as Vec3;
const west = dirTo(here, sph(0, 0, -1)) as Vec3;
// The slot's time: ten seconds after the landing (dropEndsAt 10).
const NOW = 20;

// A skill whose eye never misses a slot: the tests read the decision, not
// the attention's roll.
const sure = (s: RoyaleSkill): RoyaleSkill => ({ ...s, attention: 1 });

// A bout's calm around `center`: the yard lit, its first closing next.
function yard(center: Vec3 = here, over: Partial<DuskState> = {}): DuskState {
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

function boutOf(kind: BoutKind): ObsBout {
  return { kind: kind.id, index: 0, count: 0, place: 1, best: 0 };
}

// The royale block of `kind`'s bout, or (inBout false) the same scene on
// the planet in the kind's variant.
function royale(kind: BoutKind, inBout: boolean, over: Partial<ObsRoyale> = {}): ObsRoyale {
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

function obs(units: ObsUnit[], r: ObsRoyale, self = {}, at: Vec3 = here): Observation {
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
    level: 7,
    items: [],
    championId: 'dain',
    vx: 0,
    vy: 0,
    vz: 0,
    ...extra,
  };
}

function point(a: Action): Vec3 {
  if (a.kind !== 'move') throw new Error(`no point in ${a.kind}`);
  return { x: a.x, y: a.y ?? 0, z: a.z };
}

// The slot's decision and why, with the bout's numbers given to the
// policy (null on the planet).
function play(o: Observation, skill: RoyaleSkill, bots: BoutBots | null, seed = 1) {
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

function sense(o: Observation, skill: RoyaleSkill, bots: BoutBots | null) {
  return buildSense(o, o.royale!, layout, skill, bots);
}

const FIGHTS = ['fight', 'finish', 'struck-back', 'answer', 'ambush-strike'];

describe('a bout bot fights first', () => {
  it('strikes at its skill odds from the landing, with no calm and no pace', () => {
    // Two seconds after the landing, the Dusk calm, an even duel 8 m off.
    const foe = enemy(9, along(here, east, 8, R));
    const r = (inBout: boolean) => royale(LAST_STANDING, inBout);
    const early = { time: 12 };
    for (const skill of SKILLS) {
      const o = (inBout: boolean) => ({ ...obs([foe], r(inBout)), ...early });
      const bout = play(o(true), sure(skill), LAST_STANDING_BOTS);
      expect(bout.why).toBe('fight');
      expect(bout.a).toEqual({ kind: 'attack', targetId: 9 });
      expect(nerveOf(sense(o(true), skill, LAST_STANDING_BOTS), false)).toBe(skill.fightOdds);
      // On the planet, One life's calm and its fifty seat pace hold it.
      const planet = play(o(false), sure(skill), null);
      expect(FIGHTS).not.toContain(planet.why);
      expect(planet.a.kind).not.toBe('attack');
    }
  });

  it('flees a far stronger enemy in a 14 m light, cornered only under 8 m', () => {
    // Struck at 40 percent by a level 14 champion 6.5 m off: odds 0.23.
    const foe = enemy(9, along(here, east, 6.5, R), { level: 14 });
    const self = { hpFrac: 0.4, hp: 400, struckAt: NOW - 0.5 };
    const light = (radius: number): DuskState =>
      yard(here, {
        phase: 4,
        now: { center: here, radius },
        next: { center: here, radius: 5 },
        phaseEndsAt: NOW + 5,
        burn: 0.07,
      });
    const at = (radius: number, inBout: boolean) =>
      obs([foe], royale(LAST_STANDING, inBout, { dusk: light(radius) }), self);
    const fled = play(at(14, true), sure(normal), LAST_STANDING_BOTS);
    expect(['exit', 'back-off']).toContain(fled.why);
    expect(fled.a.kind).toBe('move');
    // The planet corners a bot under 20 m: it turns and answers.
    expect(play(at(14, false), sure(normal), null).why).toBe('struck-back');
    // Under 8 m a bout's bot is cornered too.
    expect(play(at(7, true), sure(normal), LAST_STANDING_BOTS).why).toBe('struck-back');
    expect(corneredLightOf(sense(at(14, true), normal, LAST_STANDING_BOTS))).toBe(8);
    expect(corneredLightOf(sense(at(14, false), normal, null))).toBe(LAST_LIGHT_M);
  });
});

describe('the hunt', () => {
  // A lookout as the seat remembers it.
  const look = (at: Vec3, seen: number | null): ObsSweep => ({ x: at.x, y: at.y, z: at.z, seen });
  // A round with the seat's lookouts, under `dusk`.
  function swept(sweep: ObsSweep[], over: Partial<ObsRoyale> = {}): ObsRoyale {
    return royale(LAST_STANDING, true, { bout: { ...boutOf(LAST_STANDING), sweep }, ...over });
  }

  it('walks a bot with no enemy in sight toward the light it has not swept', () => {
    // Everything around it seen a moment ago; 16 m north never.
    const unseen = along(here, north, 16, R);
    const sweep = [
      look(here, NOW - 1),
      look(along(here, east, 8, R), NOW - 1),
      look(along(here, south, 8, R), NOW - 2),
      look(unseen, null),
    ];
    for (const skill of SKILLS) {
      const { why, a } = play(obs([], swept(sweep)), sure(skill), LAST_STANDING_BOTS);
      expect(why).toBe('hunt');
      expect(dist(point(a), unseen)).toBeLessThan(0.01);
    }
    // Seen HUNT_STALE_S ago is unswept again.
    const again = sweep.map((p, i) => (i === 3 ? { ...p, seen: NOW - HUNT_STALE_S } : p));
    expect(
      dist(sweepGoal(sense(obs([], swept(again)), normal, LAST_STANDING_BOTS), 80)!, unseen),
    ).toBe(0);
    // The planet's brain wanders where it stands instead.
    const planet = royale(LAST_STANDING, false);
    expect(play(obs([], planet), sure(normal), null).why).toBe('roam');
  });

  it('sweeps the ground the light keeps before the band it takes next', () => {
    // The next cap 14 m around a point 12 m west: 6 m east lies in the band
    // the Dusk takes next, 14 m west inside what it keeps.
    const keeps = along(here, west, 14, R);
    const band = along(here, east, 6, R);
    const dusk = yard(here, { next: { center: along(here, west, 12, R), radius: 14 } });
    expect(insideCap(dusk.next!, keeps)).toBe(true);
    expect(insideCap(dusk.next!, band)).toBe(false);
    const goal = (sweep: ObsSweep[]) =>
      sweepGoal(sense(obs([], swept(sweep, { dusk })), normal, LAST_STANDING_BOTS), 80);
    expect(dist(goal([look(band, null), look(keeps, null)])!, keeps)).toBe(0);
    // Once that is seen, the band.
    expect(dist(goal([look(band, null), look(keeps, NOW - 1)])!, band)).toBe(0);
  });

  it('never walks to ground the Dusk takes before it would be back', () => {
    // The first closing three seconds off: 32 m east, outside the next cap,
    // is dark before the walk there ends; 10 m north, seen 5 s ago, holds.
    const dusk = yard(here, { phaseEndsAt: NOW + 3 });
    const far = along(here, east, 32, R);
    const held = along(here, north, 10, R);
    expect(insideCap(dusk.now, far)).toBe(true);
    const goal = (sweep: ObsSweep[]) =>
      sweepGoal(sense(obs([], swept(sweep, { dusk })), normal, LAST_STANDING_BOTS), 80);
    expect(dist(goal([look(far, null), look(held, NOW - 5)])!, held)).toBe(0);
    expect(goal([look(far, null)])).toBeNull();
    // With the closing a minute off, the far one is swept first.
    const calm = yard(here, { phaseEndsAt: NOW + 60 });
    const o = obs([], swept([look(far, null), look(held, NOW - 5)], { dusk: calm }));
    expect(dist(sweepGoal(sense(o, normal, LAST_STANDING_BOTS), 80)!, far)).toBe(0);
  });

  it('goes back to what it saw longest ago once every lit lookout is fresh', () => {
    const near = along(here, east, 5, R);
    const old = along(here, north, 20, R);
    const o = obs([], swept([look(near, NOW - 3), look(old, NOW - 15)]));
    expect(dist(sweepGoal(sense(o, normal, LAST_STANDING_BOTS), 80)!, old)).toBe(0);
  });

  it('fights an enemy in sight before any sweep', () => {
    const sweep = [look(along(here, north, 16, R), null)];
    const foe = enemy(9, along(here, south, 9, R));
    const o = obs([foe], swept(sweep));
    expect(huntCall(sense(o, normal, LAST_STANDING_BOTS), LAST_STANDING_BOTS)).toBeNull();
    expect(play(o, sure(normal), LAST_STANDING_BOTS).why).toBe('fight');
  });

  it('is asked in a round alone, from the health the kind names', () => {
    for (const kind of BOUT_KINDS) {
      expect(Object.hasOwn(BOUT_CALLS, kind.bots.errand ?? 'hunt')).toBe(true);
    }
    const sweep = [look(along(here, north, 16, R), null)];
    const o = (inBout: boolean, hpFrac: number) =>
      obs(
        [],
        inBout
          ? { ...swept(sweep), bout: { ...boutOf(FREE_FOR_ALL), sweep } }
          : royale(FREE_FOR_ALL, false),
        { hpFrac },
      );
    const bots = FREE_FOR_ALL.bots;
    expect(boutCall(sense(o(true, 1), normal, bots))?.why).toBe('hunt');
    expect(boutCall(sense(o(true, bots.floor - 0.05), normal, bots))).toBeNull();
    expect(boutCall(sense(o(false, 1), normal, bots))).toBeNull();
  });
});

describe("a bout's numbers", () => {
  it('reads the calm nerve and the pace from the kind, never the fifty seat ones', () => {
    // Thirty seconds after the landing, four of eight standing.
    const r = (inBout: boolean) => royale(LAST_STANDING, inBout, { alive: 4 });
    const o = (inBout: boolean) => ({ ...obs([], r(inBout)), time: 40 });
    for (const skill of SKILLS) {
      expect(nerveOf(sense(o(true), skill, LAST_STANDING_BOTS), false)).toBe(skill.fightOdds);
      const paced: BoutBots = { ...LAST_STANDING_BOTS, calm: 0.1, pace: [8, 4, 1] };
      // The pace expects six standing at 30 s: two ahead of it.
      expect(nerveOf(sense(o(true), skill, paced), false)).toBeCloseTo(
        skill.fightOdds + 0.1 + 2 * PACE_NERVE_PER_SEAT,
        9,
      );
      expect(nerveOf(sense(o(false), skill, null), false)).toBeCloseTo(
        skill.fightOdds + CALM_NERVE + PACE_NERVE_MAX,
        9,
      );
    }
  });

  it('keeps half the skill Dusk margin', () => {
    // Four meters outside the next cap, eighteen seconds before it closes.
    const center = along(here, south, 30, R);
    const dusk = yard(center, { phaseEndsAt: NOW + 18 });
    const o = (inBout: boolean) => obs([], royale(LAST_STANDING, inBout, { dusk }));
    expect(depthInside(dusk.next!, here)).toBeLessThan(0);
    expect(duskMarginOf(sense(o(true), strong, LAST_STANDING_BOTS))).toBe(strong.duskMargin / 2);
    expect(duskMarginOf(sense(o(false), strong, null))).toBe(strong.duskMargin);
    expect(beatDusk(sense(o(false), strong, null))).not.toBeNull();
    expect(beatDusk(sense(o(true), strong, LAST_STANDING_BOTS))).toBeNull();
  });
});

describe("a bout bot's countdown", () => {
  it('asks for nothing: nobody picks a landing', () => {
    const r = royale(LAST_STANDING, true, { stage: 'drop' });
    for (const skill of SKILLS) {
      expect(decide(obs([], r), new Rng(3), layout, skill, undefined, LAST_STANDING_BOTS)).toEqual({
        kind: 'noop',
      });
    }
    // On the planet it picks one.
    const planet = royale(LAST_STANDING, false, { stage: 'drop' });
    expect(decide(obs([], planet), new Rng(3), layout, normal).kind).toBe('drop');
  });
});

describe('eight house bots in a round', () => {
  // The first round of match `seed`, seat 0 a seat that gives no orders
  // when `still`: the seconds to its decision and seat 0's place.
  function lastStanding(seed: number, still: boolean): { lengthS: number; place: number } {
    const picks = boutPicks(seed);
    if (still) {
      const { bot: _bot, ...person } = picks[0]!;
      picks[0] = person;
    }
    const { sim } = buildBout({ ...firstRound(LAST_STANDING, seed), picks });
    const lengthS = toDecision(sim);
    return { lengthS, place: sim.royale!.bout!.ranking!.indexOf(0) + 1 };
  }

  it('fight from the landing, most falls a takedown', () => {
    for (const seed of [1, 2, 3]) {
      const { sim } = buildBout(firstRound(LAST_STANDING, seed));
      land(sim);
      const b = sim.royale!.bout!;
      let firstFall: number | null = null;
      while (!b.ranking) {
        if (sim.tick().some((e) => e.type === 'death')) {
          firstFall ??= sim.time - sim.royale!.dropEndsAt;
        }
      }
      expect(b.takedowns.reduce((a, n) => a + n, 0)).toBeGreaterThanOrEqual(4);
      // The first fall before the second closing.
      expect(firstFall).toBeLessThan(LAST_STANDING.edge.closing!.closings[1]!.closeFrom);
    }
  });

  it('leave a seat that gives no orders in the bottom half', () => {
    const seeds = [1, 2, 3, 4, 5, 6];
    const lengths = seeds.map((seed) => lastStanding(seed, false).lengthS).sort((a, b) => a - b);
    const median = (lengths[2]! + lengths[3]!) / 2;
    expect(median).toBeGreaterThanOrEqual(70);
    expect(median).toBeLessThanOrEqual(105);
    // Landed somewhere quiet and left there, it is found or burned before
    // half the field has fallen, and never outlasts them all.
    const places = seeds.map((seed) => lastStanding(seed, true).place);
    expect(places.reduce((a, b) => a + b, 0) / places.length).toBeGreaterThanOrEqual(5);
    expect(places).not.toContain(1);
  });

  it('find a seat that gives no orders across the light, where a bot that does not hunt mostly does not', () => {
    // Two seats: a bot, and a seat that gives no orders set down at the
    // heart of the second closing's cap. Found: in the bot's sight within
    // SEARCH_S of the landing.
    const SEARCH_S = 24;
    const foundBy = (seed: number, bots: BoutBots): number | null => {
      const picks = boutPicks(seed, 2);
      // The still seat is never Nisk: Lie Low hides a Nisk who stands
      // still, by design, and no search is meant to find that.
      const { bot: _bot, ...person } = picks[0]!;
      picks[0] = person.championId === 'nisk' ? { ...person, championId: 'korrath' } : person;
      const { sim, unitIds } = buildBout({ ...firstRound(LAST_STANDING, seed), picks });
      const mode = sim.royaleMode!;
      const [still, bot] = [sim.units.get(unitIds[0]!)!, sim.units.get(unitIds[1]!)!];
      sim.attachPolicy(bot.id, royalePolicy(mode.layout, mode.skillOf(bot.id), bots));
      land(sim);
      still.pos = { ...mode.schedule.caps[2]!.center };
      still.path = [];
      const landAt = mode.state.dropEndsAt;
      while (sim.time < landAt + SEARCH_S) {
        if (sim.isVisible(bot.team, still.id)) return sim.time - landAt;
        sim.tick();
      }
      return null;
    };
    const seeds = Array.from({ length: 12 }, (_, i) => i + 1);
    const hunting = seeds.map((seed) => foundBy(seed, LAST_STANDING_BOTS));
    const wandering = seeds.map((seed) => foundBy(seed, { ...LAST_STANDING_BOTS, errand: null }));
    expect(hunting.filter((t) => t === null).length).toBeLessThanOrEqual(2);
    expect(wandering.filter((t) => t === null).length).toBeGreaterThanOrEqual(5);
  });
});

describe("a bout's seats' skills", () => {
  const count = (skills: readonly string[]) => ({
    gentle: skills.filter((s) => s === 'gentle').length,
    normal: skills.filter((s) => s === 'normal').length,
    strong: skills.filter((s) => s === 'strong').length,
  });

  it('deal four gentle, three normal and one strong, and no strong one when only Guests play', () => {
    for (let seed = 1; seed <= 20; seed++) {
      expect(count(boutSeatSkills(seed, BOUT_SEATS, false))).toEqual({
        gentle: 4,
        normal: 3,
        strong: 1,
      });
      expect(count(boutSeatSkills(seed, BOUT_SEATS, true))).toEqual({
        gentle: 4,
        normal: 4,
        strong: 0,
      });
    }
  });

  it("are the bout's own seats' skills, softer when only Guests play", () => {
    const skillsOf = (guestsOnly: boolean) => {
      const record = boutReplay({ kind: LAST_STANDING, matchSeed: 3 });
      const { sim, unitIds } = buildBoutSim(
        loadPlanet(),
        { ...record, royale: { ...record.royale!, guestsOnly } },
        BOUT_KINDS,
      );
      return unitIds.map((id) => sim.royaleMode!.skills.get(id)!);
    };
    expect(skillsOf(false)).toEqual(boutSeatSkills(3, BOUT_SEATS, false));
    expect(skillsOf(true)).toEqual(boutSeatSkills(3, BOUT_SEATS, true));
    expect(count(skillsOf(true)).strong).toBe(0);
  });
});
