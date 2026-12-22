// The bout seams (ADR 0035; docs/design/thornfray.md, Rules every game
// shares): every seam the battle royale reads reads a round's plan when one
// is set. The yard lit and burning outside from the first tick, its edge
// standing still for good or closing with its closings numbered from the
// end; everyone landed inside it with nobody picking, at one level with one
// build that never move; a fall costing five seconds in the respawn games,
// and the return on ground that does not burn, away from every enemy; the
// countdown six seconds, then four; and none of the planet's caches, pads,
// Seedfalls, creatures, marks, Grafts or experience. The battle royale
// itself does not move (tests/royale_golden.test.ts).

import { describe, expect, it } from 'vitest';
import {
  BOUT_SEATS,
  COUNTDOWN_S,
  FIRST_COUNTDOWN_S,
  FLAT_LEVEL,
  FLAT_PIECES,
} from '../src/sim/content/bouts/match';
import type { BoutClosing, BoutKind } from '../src/sim/content/bouts/types';
import { DARK_BURN } from '../src/sim/content/dusk';
import { dist, type Vec3 } from '../src/sim/geo';
import { Rng } from '../src/sim/rng';
import { survivalScorer, takedownScorer } from '../src/sim/royale/bouts/count';
import { RETURN_FAR_M, roundLandings, roundReturn } from '../src/sim/royale/bouts/places';
import { boutGameMap, boutPlan, yardOf } from '../src/sim/royale/bouts/plan';
import {
  DARK_PHASE,
  depthInside,
  drawDusk,
  duskAt,
  insideCap,
  LAST_CLOSING_PHASE,
  maxShift,
} from '../src/sim/royale/dusk';
import { REGION_IDS, type RegionId } from '../src/sim/royale/layout';
import { royaleGround } from '../src/sim/royale/mode';
import { planetGameMap, royaleLayoutOf } from '../src/sim/royale/planet_map';
import { RESPAWN_S } from '../src/sim/royale/types';
import type { Sim } from '../src/sim/sim';
import { effectiveRank } from '../src/sim/stats';
import { DT } from '../src/sim/types';
import { loadPlanet } from './royale_planet';
import {
  buildBout,
  farOut,
  idle,
  land,
  playOut,
  strikeDown,
  TEST_BOUT,
  testKind,
} from './thornfray_fixture';

const planet = loadPlanet();
const layout = royaleLayoutOf(planet.layout);
const ground = royaleGround(planet.ground());
const LAND = 6;

const close = (radius: number, from: number, burn: number): BoutClosing => ({
  radius,
  closeFrom: from,
  closeTo: from + 15,
  holdTo: from + 25,
  burn,
});

// One life's death, three closings (phases 3, 4, 5), the survival count.
const THREE = testKind({
  id: 'testthree',
  base: 'one_life',
  playS: 115,
  edge: {
    burn: 0.03,
    closing: {
      closings: [close(26, 20, 0.04), close(14, 45, 0.07), close(5, 70, 0.12)],
      edgeSpeed: 1.1,
      lightOutS: 95,
    },
  },
  goals: undefined,
  count: survivalScorer,
  ties: ['health', 'seat'],
});

// A yard whose edge never moves.
const STILL = testKind({
  id: 'teststill',
  playS: 120,
  edge: { burn: 0.08 },
  goals: undefined,
  count: takedownScorer,
});

function planOf(kind: BoutKind, region: RegionId) {
  return boutPlan(kind, yardOf(layout, region, kind.yard.radius));
}

function champions(sim: Sim) {
  return [...sim.units.values()].filter((u) => u.kind === 'champion');
}

describe('the edge of a yard', () => {
  it('never moves in a kind with no closing, however long the round runs', () => {
    for (const region of REGION_IDS) {
      const plan = planOf(STILL, region);
      const s = drawDusk(new Rng(3), layout, ground, LAND, plan.dusk);
      expect(s.caps).toEqual([plan.yard]);
      for (const t of [0, 60, 119, 121, 600]) {
        expect(duskAt(s, LAND + t)).toEqual({
          phase: 0,
          now: plan.yard,
          next: null,
          phaseEndsAt: LAND + STILL.playS,
          shrinking: false,
          burn: 0.08,
        });
      }
    }
  });

  it('nests every closing inside the yard around a final point on its ground', () => {
    for (const kind of [TEST_BOUT, THREE]) {
      for (const region of REGION_IDS) {
        const plan = planOf(kind, region);
        for (let seed = 1; seed <= 20; seed++) {
          const s = drawDusk(new Rng(seed), layout, ground, LAND, plan.dusk);
          expect(s.caps[0]).toEqual(plan.yard);
          expect(s.caps).toHaveLength(kind.edge.closing!.closings.length + 1);
          for (let k = 1; k < s.caps.length; k++) {
            const [outer, inner] = [s.caps[k - 1]!, s.caps[k]!];
            const slide = dist(outer.center, inner.center);
            expect(slide + inner.radius).toBeLessThanOrEqual(outer.radius + 1e-9);
            expect(slide).toBeLessThanOrEqual(maxShift(k, layout.radius, plan.dusk) + 1e-6);
            expect(insideCap(inner, s.final)).toBe(true);
          }
          expect(ground.walkable(s.final)).toBe(true);
        }
      }
    }
  });

  it('numbers its closings from the end and counts the dark from lightOutS', () => {
    for (const kind of [TEST_BOUT, THREE]) {
      const plan = planOf(kind, 'ruins');
      const s = drawDusk(new Rng(3), layout, ground, LAND, plan.dusk);
      const closings = kind.edge.closing!.closings;
      const n = closings.length;
      const want = Array.from({ length: n }, (_, i) => LAST_CLOSING_PHASE - n + 1 + i);
      expect(closings.map((c) => duskAt(s, LAND + c.closeFrom + 1).phase)).toEqual(want);
      expect(closings.map((c) => duskAt(s, LAND + c.closeTo + 1).phase)).toEqual(want);
      const out = plan.dusk.lightOutS;
      expect(duskAt(s, LAND + out - 0.5).phase).toBe(5);
      const dark = duskAt(s, LAND + out + 15);
      expect(dark.phase).toBe(DARK_PHASE);
      expect(dark.now.radius).toBe(0);
      expect(dark.burn).toBeCloseTo(DARK_BURN * 2, 9);
    }
  });

  it('burns outside from the first tick, never inside', () => {
    for (const kind of [THREE, STILL]) {
      const { sim, unitIds } = buildBout({ kind, region: 'cliffs' });
      idle(sim, unitIds);
      land(sim);
      const [out, inside] = [sim.units.get(unitIds[0]!)!, sim.units.get(unitIds[1]!)!];
      out.pos = farOut(sim);
      out.path = [];
      const before = { out: out.hp, inside: inside.hp };
      sim.tick();
      expect(before.out - out.hp).toBeCloseTo(out.maxHp * kind.edge.burn * DT, 6);
      expect(inside.hp).toBeGreaterThanOrEqual(before.inside);
    }
  });
});

describe('the countdown', () => {
  it('lasts six seconds before the first round and four before the others', () => {
    expect([FIRST_COUNTDOWN_S, COUNTDOWN_S]).toEqual([6, 4]);
    for (const [index, seconds] of [
      [0, 6],
      [1, 4],
      [2, 4],
    ] as const) {
      const { sim } = buildBout({ index });
      expect(sim.royale!.dropEndsAt).toBe(seconds);
      expect(sim.royale!.endsAt).toBe(seconds + TEST_BOUT.playS);
      land(sim);
      expect(sim.time).toBeCloseTo(seconds, 6);
    }
  });
});

describe('where a round sets its champions down', () => {
  it('lands every seat inside the yard, apart, whatever it asked for', () => {
    REGION_IDS.forEach((region, i) => {
      const { sim, unitIds } = buildBout({ kind: STILL, region, seed: 30 + i });
      expect(sim.pickDrop(unitIds[0]!, farOut(sim))).toBe(false);
      expect(sim.royale!.drops.size).toBe(0);
      land(sim);
      const yard = sim.royaleMode!.schedule.caps[0]!;
      const seats = champions(sim);
      expect(seats).toHaveLength(BOUT_SEATS);
      for (const u of seats) {
        expect(insideCap(yard, u.pos as Vec3)).toBe(true);
        for (const o of seats) {
          if (o.id !== u.id) expect(dist(u.pos, o.pos)).toBeGreaterThan(8);
        }
      }
    });
    // The bots pick nothing either.
    const { sim } = buildBout();
    land(sim);
    expect(sim.royale!.drops.size).toBe(0);
  });

  it('brings a fallen champion back by itself after five seconds, no pick taken', () => {
    const { sim, unitIds } = buildBout({ kind: STILL, region: 'ruins', seed: 4 });
    idle(sim, unitIds);
    land(sim);
    const u = sim.units.get(unitIds[2]!)!;
    strikeDown(sim, u.id);
    sim.tick();
    expect(u.dead).toBe(true);
    const fell = sim.time;
    expect(sim.pickDrop(u.id, farOut(sim))).toBe(false);
    expect(sim.royale!.respawnPicks.size).toBe(0);
    while (u.dead) sim.tick();
    expect(sim.time - fell).toBeCloseTo(RESPAWN_S, 1);
    const yard = sim.royaleMode!.schedule.caps[0]!;
    expect(depthInside(yard, u.pos as Vec3)).toBeGreaterThan(5);
    expect(u.hp).toBe(u.maxHp);
  });

  it('sets a return deep in the light, far from every enemy when the yard has room', () => {
    for (const region of REGION_IDS) {
      const yard = planOf(STILL, region).yard;
      for (let seed = 1; seed <= 20; seed++) {
        const rng = new Rng(seed);
        const seats = [1, 2, 3];
        const landed = [...roundLandings(seats, rng, yard, layout, ground).values()];
        const at = roundReturn(rng, yard, landed, layout, ground);
        expect(ground.walkable(at)).toBe(true);
        expect(depthInside(yard, at)).toBeGreaterThan(5);
        for (const e of landed) expect(dist(at, e)).toBeGreaterThanOrEqual(RETURN_FAR_M);
        // With enemies everywhere, the farthest from them all of those drawn.
        const crowd = [...roundLandings([...Array(40).keys()], rng, yard, layout, ground).values()];
        const squeezed = roundReturn(rng, yard, crowd, layout, ground);
        expect(depthInside(yard, squeezed)).toBeGreaterThan(5);
      }
    }
  });
});

describe('the flat arc', () => {
  it('lands every seat at the same level and build, full, and never moves them', () => {
    for (const index of [0, 2]) {
      const { sim } = buildBout({ kind: STILL, index, seed: 8 });
      const kit = () => champions(sim).map((u) => [u.level, u.xp, u.skillPoints, [...u.items]]);
      const first = kit();
      for (const u of champions(sim)) {
        expect(u.level).toBe(FLAT_LEVEL);
        expect(u.skillPoints).toBe(0);
        expect(effectiveRank(u, 'R')).toBe(2);
        expect(u.items.length).toBeGreaterThan(0);
        expect(u.hp).toBe(u.maxHp);
        expect(u.mana).toBe(u.maxMana);
      }
      playOut(sim);
      expect(sim.royaleMode!.tally.takedowns).toBeGreaterThan(5);
      expect(kit()).toEqual(first);
    }
    expect([FLAT_LEVEL, FLAT_PIECES]).toEqual([11, 8]);
  });
});

describe('the planet systems in a round', () => {
  it('are none of them there', () => {
    const bare = boutGameMap(planetGameMap(planet.layout));
    expect([bare.camps, bare.rings, bare.wardenPits]).toEqual([[], [], []]);
    const { sim } = buildBout({ kind: STILL, region: 'cliffs', seed: 9 });
    const mode = sim.royaleMode!;
    expect(mode.seedfallCalls).toEqual([]);
    expect(sim.ringStates).toHaveLength(0);
    expect(sim.objectives.nextSpawnAt).toBe(Number.POSITIVE_INFINITY);
    const seen = new Set<string>();
    while (sim.royale!.stage !== 'over') {
      for (const e of sim.tick()) seen.add(e.type);
      for (const u of sim.units.values()) expect(u.kind).toBe('champion');
    }
    expect([...seen].filter((t) => t.startsWith('royale_')).sort()).toEqual([
      'royale_end',
      'royale_land',
    ]);
    const s = sim.royale!;
    expect(s.caches).toEqual([]);
    expect(s.pads).toEqual([]);
    expect(s.seedfalls).toEqual([]);
    expect(s.risings).toEqual([]);
    expect(s.marks).toEqual([]);
    expect(s.clamors).toEqual([]);
    expect(s.burrs.size).toBe(0);
    expect(s.offers.size).toBe(0);
    expect([...s.grafts.values()].flat()).toEqual([]);
    expect(mode.tally.upstarts).toBe(0);
  });
});
