// The two sides of a round (src/sim/royale/bouts/sides.ts, places.ts,
// end.ts; docs/design/thornfray.md): four seats each, dealt in turn, a
// seat's side its unit's team for the whole match and its replay's; each
// side landing together and coming back on its own half; its sight shared
// and no blow of its own; its score beside the seats' counts; the round
// decided by a side's score, or at the clock by the side ahead, played on
// while they are level; the leading side ranked first; what a seat observes
// of it; and the skills dealt the same to both.

import { describe, expect, it } from 'vitest';
import { royaleFactory } from '../server/royale_build';
import { dealThornfray, nextBoutBuild } from '../server/thornfray_match';
import { applyReplayEvent, applySimCommand } from '../src/net/replay';
import {
  ROYALE_SKILL_RANK,
  ROYALE_SKILLS,
  type RoyaleSkillId,
} from '../src/sim/content/bots/royale_skills';
import { frayGameOf } from '../src/sim/content/bouts/games';
import { OVERTIME_S } from '../src/sim/content/bouts/match';
import { TEAM_TAKEDOWNS } from '../src/sim/content/bouts/team_takedowns';
import { dist, type Vec3 } from '../src/sim/geo';
import { effectiveSkill } from '../src/sim/royale/bot/brain';
import { boutOutcome, boutRanking, boutResult } from '../src/sim/royale/bouts/end';
import { HALF_MARGIN_M, RETURN_FAR_M } from '../src/sim/royale/bouts/places';
import {
  boutTeams,
  intoHalf,
  type Side,
  sideLeads,
  sideOfSeat,
  teamOfSeat,
} from '../src/sim/royale/bouts/sides';
import { insideCap } from '../src/sim/royale/dusk';
import { sidedSeatSkills } from '../src/sim/royale/fill';
import { REGION_IDS } from '../src/sim/royale/layout';
import type { Sim } from '../src/sim/sim';
import { DT } from '../src/sim/types';
import type { Unit } from '../src/sim/unit';
import { loadPlanet } from './royale_planet';
import {
  boutPicks,
  buildBout,
  firstRound,
  idle,
  land,
  strikeDown,
  TEST_BOUT,
} from './thornfray_fixture';

const SEATS = [0, 1, 2, 3, 4, 5, 6, 7];
const sideOf = (seat: number): Side => (seat % 2 === 0 ? 0 : 1);

// A round of Team Takedowns with no bot deciding, landed.
function still(seed = 1, region: (typeof REGION_IDS)[number] = 'ruins') {
  const { sim, unitIds } = buildBout({ kind: TEAM_TAKEDOWNS, seed, region });
  idle(sim, unitIds);
  land(sim);
  const mode = sim.royaleMode!;
  const u = (seat: number): Unit => sim.units.get(unitIds[seat]!)!;
  // How far a champion stands into its own half.
  const into = (seat: number): number =>
    intoHalf(u(seat).pos as Vec3, mode.schedule.caps[0]!.center, mode.axis!, sideOf(seat));
  return { sim, unitIds, mode, b: mode.state.bout!, u, into };
}

// Everyone kept whole and where they stand for some ticks.
function pass(sim: Sim, ticks: number): void {
  for (let i = 0; i < ticks; i++) {
    for (const u of sim.units.values()) {
      u.holding = true;
      if (!u.dead) u.hp = u.maxHp;
    }
    sim.tick();
  }
}

describe('the sides', () => {
  it('take the seats in turn, a seat side its team, two teams in all', () => {
    expect(SEATS.map((s) => sideOfSeat(TEAM_TAKEDOWNS, s))).toEqual([0, 1, 0, 1, 0, 1, 0, 1]);
    expect(SEATS.map((s) => teamOfSeat(TEAM_TAKEDOWNS, s))).toEqual([0, 1, 0, 1, 0, 1, 0, 1]);
    expect(boutTeams(TEAM_TAKEDOWNS, 8)).toBe(2);
    // Each alone: a team of its own.
    expect(sideOfSeat(TEST_BOUT, 3)).toBeNull();
    expect(teamOfSeat(TEST_BOUT, 3)).toBe(3);
    expect(boutTeams(TEST_BOUT, 8)).toBe(8);
    const { sim, u } = still();
    expect(sim.teamCount).toBe(2);
    expect(SEATS.map((s) => u(s).team)).toEqual([0, 1, 0, 1, 0, 1, 0, 1]);
  });

  it('land each together on its own half, in every region', () => {
    for (const region of REGION_IDS) {
      for (const seed of [1, 2, 3]) {
        const { sim, u, into, mode } = still(seed, region);
        const yard = mode.schedule.caps[0]!;
        for (const s of SEATS) {
          expect(insideCap(yard, u(s).pos as Vec3)).toBe(true);
          expect(into(s)).toBeGreaterThanOrEqual(HALF_MARGIN_M);
          for (const o of SEATS) {
            if (o === s) continue;
            const d = dist(u(s).pos, u(o).pos);
            if (sideOf(o) === sideOf(s)) expect(d).toBeLessThan(24);
            else expect(d).toBeGreaterThan(12);
          }
        }
        expect(sim.royale!.drops.size).toBe(0);
      }
    }
  });

  it('come back on their own half, away from the enemies', () => {
    const { sim, u, into } = still(4);
    for (const seat of [2, 5, 2, 5]) {
      strikeDown(sim, u(seat).id);
      sim.tick();
      expect(u(seat).dead).toBe(true);
      while (u(seat).dead) pass(sim, 1);
      expect(into(seat)).toBeGreaterThanOrEqual(HALF_MARGIN_M);
      for (const o of SEATS) {
        if (sideOf(o) === sideOf(seat)) continue;
        expect(dist(u(seat).pos, u(o).pos)).toBeGreaterThanOrEqual(RETURN_FAR_M);
      }
    }
  });

  it('share their sight, and take no attack order on an ally', () => {
    const { sim, u } = still(2);
    pass(sim, 1);
    // Seat 1 beside seat 0: every ally of seat 0 sees it, wherever it is.
    u(1).pos = { ...(u(0).pos as Vec3) };
    pass(sim, 1);
    for (const s of [0, 2, 4, 6]) expect(sim.isVisible(u(s).team, u(1).id)).toBe(true);
    // Its own side always, the far enemies not.
    for (const s of [2, 4, 6]) expect(sim.isVisible(0, u(s).id)).toBe(true);
    expect(sim.isVisible(0, u(3).id)).toBe(false);
    // An attack order on an ally, live or replayed, is no order.
    applySimCommand(sim, 0, u(0).id, { t: 'attack', targetId: u(2).id });
    expect(u(0).attackTargetId).toBeNull();
    applySimCommand(sim, 0, u(0).id, { t: 'attack', targetId: u(1).id });
    expect(u(0).attackTargetId).toBe(u(1).id);
    // And on an enemy its side does not see.
    const teams = new Map(SEATS.map((s) => [u(s).id, u(s).team]));
    const c = { t: 'attack' as const, targetId: u(3).id };
    applyReplayEvent(sim, teams, { k: sim.tickCount, u: u(4).id, e: 'cmd', c });
    expect(u(4).attackTargetId).toBeNull();
  });

  it('are the picks teams of the round record', () => {
    // A replay checks an attack order against the pick's team, so the server
    // deals the seats their sides (server/thornfray_match.ts).
    const m = dealThornfray([], 3, frayGameOf('team_takedowns')!);
    const build = nextBoutBuild(m, () => null)!;
    const built = royaleFactory(loadPlanet)(build.seed, 'respawn', build.seats, 1, build.bout);
    expect(built.replay.picks.map((p) => p.team)).toEqual([0, 1, 0, 1, 0, 1, 0, 1]);
    built.unitIds.forEach((id, seat) => {
      expect(built.sim.units.get(id)!.team).toBe(built.replay.picks[seat]!.team);
    });
  });
});

describe('the end of a round with sides', () => {
  it('counts a takedown for its seat and its side, and ends at the score', () => {
    const { sim, b, u } = still(5);
    b.scores = [28, 12];
    strikeDown(sim, u(3).id, u(4).id);
    sim.tick();
    expect(b.counts[4]).toBe(1);
    expect(b.scores).toEqual([29, 12]);
    expect(b.ranking).toBeNull();
    pass(sim, 2);
    strikeDown(sim, u(1).id, u(0).id);
    sim.tick();
    expect(b.scores).toEqual([30, 12]);
    expect(boutOutcome(sim.royaleMode!)).toEqual({ sd: 0 });
    // The winning side first, by takedowns, then the other's.
    const ranking = boutRanking(sim.royaleMode!, sim);
    expect(ranking.slice(0, 4).every((s) => s % 2 === 0)).toBe(true);
    expect(ranking.slice(0, 2).sort()).toEqual([0, 4]);
    expect(boutResult(sim.royaleMode!, sim).scores).toEqual([30, 12]);
  });

  it('ends at the clock for the side ahead', () => {
    const { sim, b, u } = still(6);
    strikeDown(sim, u(0).id, u(7).id);
    sim.tick();
    sim.royale!.endsAt = sim.time + 5;
    while (!b.ranking) pass(sim, 1);
    expect(sim.time - sim.royale!.endsAt).toBeCloseTo(DT, 6);
    expect(boutOutcome(sim.royaleMode!)).toEqual({ sd: 1 });
  });

  it('plays on level at the clock until the next takedown', () => {
    const { sim, b, u } = still(7);
    b.scores = [9, 9];
    sim.royale!.endsAt = sim.time + 1;
    pass(sim, 20 * 10);
    expect(sim.time).toBeGreaterThan(sim.royale!.endsAt + 5);
    expect(b.ranking).toBeNull();
    strikeDown(sim, u(2).id, u(5).id);
    sim.tick();
    expect(b.scores).toEqual([9, 10]);
    expect(boutOutcome(sim.royaleMode!)).toEqual({ sd: 1 });
  });

  it('never plays on past the overtime: the fewer falls win', () => {
    const { sim, b } = still(8);
    b.scores = [9, 9];
    b.falls = [2, 1, 3, 2, 3, 3, 2, 2];
    sim.royale!.endsAt = sim.time + 1;
    while (!b.ranking) pass(sim, 1);
    expect(sim.time - sim.royale!.endsAt).toBeCloseTo(OVERTIME_S + DT, 6);
    expect(boutOutcome(sim.royaleMode!)).toEqual({ sd: 1 });
  });
});

describe('a side observed', () => {
  it('shows a seat its side, the two scores and the ally it goes with', () => {
    const { sim, b, mode, u } = still(9);
    b.scores = [4, 7];
    const seen = (seat: number) => mode.observe(sim, u(seat));
    expect(seen(2).bout).toMatchObject({ side: 0, scores: { own: 4, other: 7 }, scoreTo: 30 });
    expect(seen(3).bout).toMatchObject({ side: 1, scores: { own: 7, other: 4 } });
    // No bot plays here and nobody moves: the first standing.
    expect(seen(2).anchor).toBe(u(0).id);
  });

  it('goes with a person on the move, never waits on one who stands idle', () => {
    const { sim, unitIds } = buildBout({ kind: TEAM_TAKEDOWNS, seed: 3 });
    // Seat 0 a person's.
    sim.policies.delete(unitIds[0]!);
    land(sim);
    const lead = () => sideLeads(sim).get(0);
    expect(lead()).toBe(unitIds[2]);
    const person = sim.units.get(unitIds[0]!)!;
    person.path = [{ ...person.pos }];
    expect(lead()).toBe(person.id);
    person.path = [];
    person.lastDealtDamageAt = sim.time;
    expect(lead()).toBe(person.id);
    person.dead = true;
    expect(lead()).toBe(unitIds[2]);
  });
});

describe('the skills of the sides', () => {
  const RANK = ROYALE_SKILL_RANK;
  const deal = (seats: number[], newcomers: number[] = [], guestsOnly = false, seed = 5) =>
    sidedSeatSkills(TEAM_TAKEDOWNS, seed, 8, { seats, newcomers }, guestsOnly);
  const sumOf = (skills: readonly RoyaleSkillId[], side: number): number =>
    skills.reduce((a, s, i) => a + (i % 2 === side ? RANK[s] : 0), 0);

  it('are the same four for both when only bots play, on seats the seed draws', () => {
    const orders = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const skills = deal([], [], false, seed);
      for (const side of [0, 1]) {
        const own = skills.filter((_, i) => i % 2 === side);
        expect([...own].sort()).toEqual(['gentle', 'gentle', 'normal', 'strong']);
      }
      orders.add(skills.join());
      expect(deal([], [], false, seed)).toEqual(skills);
    }
    expect(orders.size).toBeGreaterThan(20);
  });

  it('count the people of each side, a newcomer as a gentle bot', () => {
    // One person: their three bots weaker by a normal one, the sides level.
    const one = deal([0]);
    expect(one[0]).toBe('normal');
    expect([one[2], one[4], one[6]].sort()).toEqual(['gentle', 'gentle', 'strong']);
    // A newcomer: their three bots make up for it.
    const fresh = deal([0], [0]);
    expect(fresh[0]).toBe('gentle');
    expect([fresh[2], fresh[4], fresh[6]].sort()).toEqual(['gentle', 'normal', 'strong']);
    for (const [seats, newcomers] of [
      [[], []],
      [[0], []],
      [[0], [0]],
      [[0, 1], [1]],
      [
        [0, 1, 2],
        [0, 2],
      ],
      [
        [0, 1, 2, 3, 4],
        [2, 3, 4],
      ],
    ] as const) {
      const skills = deal([...seats], [...newcomers]);
      expect(sumOf(skills, 0)).toBe(sumOf(skills, 1));
      const guests = deal([...seats], [...newcomers], true);
      expect(guests).not.toContain('strong');
      expect(sumOf(guests, 0)).toBe(sumOf(guests, 1));
    }
  });

  it('are the ones a round is built with, and stay to its end whatever the score', () => {
    const args = firstRound(TEAM_TAKEDOWNS, 4);
    const picks = boutPicks(4, 8, TEAM_TAKEDOWNS).map((p, i) => {
      const { bot: _bot, ...person } = p;
      return i === 1 ? person : p;
    });
    const { sim, unitIds } = buildBout({ ...args, picks });
    const dealt = () => unitIds.map((id) => sim.royaleMode!.skillOf(id));
    expect(dealt()).toEqual(deal([1], [], false, 4));
    land(sim);
    const before = dealt();
    for (const scores of [
      [29, 0],
      [0, 29],
    ] as [number, number][]) {
      sim.royale!.bout!.scores = scores;
      unitIds.forEach((id, seat) => {
        const own = ROYALE_SKILLS[before[seat]!];
        const seen = sim.royaleMode!.observe(sim, sim.units.get(id)!);
        expect(effectiveSkill(own, { ...seen, score: 9 })).toBe(own);
      });
    }
    expect(dealt()).toEqual(before);
  });
});
