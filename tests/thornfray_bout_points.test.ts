// Hold the Points' round (docs/design/thornfray.md; src/sim/royale/bouts/
// goal_points.ts and score_points.ts), on the real Wanderseed through
// buildBoutSim: A, B and C on walkable ground, as far from one side as from
// the other; taken in three seconds by a side alone in one, falling back
// when it leaves, waiting while both stand in it, kept until taken; one a
// second for each held; the round decided at the score. Then eight house
// bots: they spread over the points, stop attacks on the ones they hold and
// stand idle on none; and a replay that plays the round it recorded.

import { describe, expect, it } from 'vitest';
import { PointsGauge } from '../scripts/thornfray_points_gauge';
import { loadRoyaleReplay, royaleReplayPlayable } from '../src/net/replay';
import { POINTS } from '../src/sim/content/bouts/points';
import { dist, heading, type Vec3 } from '../src/sim/geo';
import { boutOutcome, boutResult } from '../src/sim/royale/bouts/end';
import {
  POINT_FROM_HEART_M,
  POINT_RADIUS_M,
  POINT_TAKE_S,
  placePoints,
} from '../src/sim/royale/bouts/goal_points';
import { boutClaims, boutPrimitives } from '../src/sim/royale/bouts/goals';
import { SIDE_LAND_M } from '../src/sim/royale/bouts/places';
import { yardOf } from '../src/sim/royale/bouts/plan';
import { intoHalf, towardEnd } from '../src/sim/royale/bouts/sides';
import { along } from '../src/sim/royale/layout';
import { royaleGround } from '../src/sim/royale/mode';
import { royaleLayoutOf } from '../src/sim/royale/planet_map';
import type { Sim } from '../src/sim/sim';
import { DT } from '../src/sim/types';
import { loadPlanet } from './royale_planet';
import { boutReplay, buildBout, firstRound, idle, land, playOut } from './thornfray_fixture';

const planet = loadPlanet();
const layout = royaleLayoutOf(planet.layout);
const ground = royaleGround(planet.ground());

// A round with no bot deciding, landed: everyone kept whole at the yard's
// heart but those named at a point.
function staged(seed = 1) {
  const { sim, unitIds } = buildBout({ kind: POINTS, seed, region: 'ruins' });
  idle(sim, unitIds);
  land(sim);
  const mode = sim.royaleMode!;
  const b = mode.state.bout!;
  const heart = mode.schedule.caps[0]!.center;
  const at = boutPrimitives(mode).map((p) => p.at);
  const u = (seat: number) => sim.units.get(unitIds[seat]!)!;
  const hold = (seconds: number, where: Record<number, number> = {}): void => {
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      unitIds.forEach((_, seat) => {
        const p = where[seat];
        u(seat).pos = { ...(p === undefined ? heart : at[p]!) };
        u(seat).path = [];
        if (!u(seat).dead) u(seat).hp = u(seat).maxHp;
      });
      sim.tick();
    }
  };
  return { sim, mode, b, u, hold, claims: () => boutClaims(mode) };
}

describe('the points', () => {
  it('stand on walkable ground, as far from one side as from the other', () => {
    for (const region of POINTS.yard.regions!) {
      const heart = yardOf(layout, region, POINTS.yard.radius).center;
      for (let k = 0; k < 24; k++) {
        const axis = heading(heart, (k * Math.PI) / 12) as Vec3;
        const [a, b, c] = placePoints(heart, axis) as [Vec3, Vec3, Vec3];
        for (const p of [a, b, c]) {
          expect(dist(p, heart)).toBeCloseTo(POINT_FROM_HEART_M, 0);
          expect(ground.walkable(p)).toBe(true);
          let open = 0;
          for (let i = 0; i < 16; i++) {
            const rim = along(p, heading(p, (i * Math.PI) / 8) as Vec3, 4, layout.radius);
            if (ground.walkable(rim)) open++;
          }
          expect(open).toBeGreaterThanOrEqual(12);
        }
        for (const [p, q] of [
          [a, b],
          [b, c],
          [c, a],
        ] as const) {
          expect(dist(p, q)).toBeGreaterThan(6 * POINT_RADIUS_M);
        }
        // A on side 0's half, C on side 1's, B between the two.
        expect(intoHalf(a, heart, axis, 0)).toBeGreaterThan(12);
        expect(intoHalf(c, heart, axis, 1)).toBeGreaterThan(12);
        expect(Math.abs(intoHalf(b, heart, axis, 0))).toBeLessThan(0.01);
        const ends = [0, 1].map((s) =>
          towardEnd(heart, axis, s as 0 | 1, SIDE_LAND_M, layout.radius),
        ) as [Vec3, Vec3];
        expect(dist(ends[0], a)).toBeCloseTo(dist(ends[1], c), 6);
        expect(dist(ends[0], b)).toBeCloseTo(dist(ends[1], b), 6);
      }
    }
  });

  it('are taken alone in three seconds, and kept from afar', () => {
    const { hold, claims, b } = staged();
    expect(claims().map((c) => c.held)).toEqual([null, null, null]);
    hold(POINT_TAKE_S - DT, { 0: 1, 2: 1 });
    expect(claims()[1]).toMatchObject({ held: null, taking: 0, contested: false });
    expect(claims()[1]!.share).toBeGreaterThan(0.95);
    hold(DT, { 0: 1, 2: 1 });
    expect(claims()[1]).toEqual({ held: 0, taking: null, share: 0, contested: false });
    // Both who stood in it took it.
    expect(b.counts).toEqual([1, 0, 1, 0, 0, 0, 0, 0]);
    hold(5);
    expect(claims()[1]!.held).toBe(0);
    // The other side takes it from them the same way.
    hold(POINT_TAKE_S, { 5: 1 });
    expect(claims()[1]!.held).toBe(1);
    expect(b.counts[5]).toBe(1);
  });

  it('fall back when the side leaves, and wait while both stand in one', () => {
    const { hold, claims } = staged(2);
    hold(2, { 0: 2 });
    expect(claims()[2]!.share).toBeCloseTo(2 / 3, 6);
    hold(1);
    expect(claims()[2]).toMatchObject({ taking: 0, contested: false });
    expect(claims()[2]!.share).toBeCloseTo(1 / 3, 6);
    hold(1, { 0: 2, 3: 2 });
    expect(claims()[2]).toMatchObject({ held: null, taking: 0, contested: true });
    expect(claims()[2]!.share).toBeCloseTo(1 / 3, 6);
    // The other side alone in it: first what was taken goes, then its own.
    hold(1, { 3: 2 });
    expect(claims()[2]).toMatchObject({ held: null, share: 0 });
    hold(POINT_TAKE_S + DT, { 3: 2 });
    expect(claims()[2]!.held).toBe(1);
  });

  it('count nobody fallen, nor untargetable from its return', () => {
    const { sim, hold, claims, u } = staged(3);
    u(1).statuses.push({ kind: 'untargetable', until: sim.time + 60 });
    hold(4, { 1: 0 });
    expect(claims()[0]).toMatchObject({ held: null, taking: null });
    hold(POINT_TAKE_S, { 1: 0, 2: 0 });
    expect(claims()[0]!.held).toBe(0);
  });

  it('give one a second for each held, and end the round at the score', () => {
    const { sim, mode, b, hold } = staged(4);
    hold(POINT_TAKE_S, { 0: 0, 2: 1, 1: 2 });
    const from = [...b.scores!];
    hold(10);
    expect(b.scores![0] - from[0]!).toBeCloseTo(20, 6);
    expect(b.scores![1] - from[1]!).toBeCloseTo(10, 6);
    b.scores = [POINTS.scoreTo! - 1, 90];
    hold(0.5 - DT);
    expect(b.ranking).toBeNull();
    hold(DT);
    expect(boutOutcome(mode)).toEqual({ sd: 0 });
    expect(boutResult(mode, sim).scores).toEqual([POINTS.scoreTo, 95 - 5]);
  });

  it('are observed with who holds and who takes them, in their order', () => {
    const { mode, hold, u, sim } = staged(5);
    hold(POINT_TAKE_S, { 1: 0 });
    hold(1.5, { 2: 0 });
    const goals = mode.observe(sim, u(6)).bout!.goals!;
    expect(goals.map((g) => [g.shape, g.side])).toEqual([
      ['circle', 1],
      ['circle', null],
      ['circle', null],
    ]);
    expect(goals[0]).toMatchObject({ holder: null, taking: 0 });
    expect(goals[0]!.share).toBeCloseTo(0.5, 6);
  });
});

describe('a round of Hold the Points', () => {
  it('is played over the three points by eight house bots', () => {
    let repelled = 0;
    let idleS = 0;
    let onOne = 0;
    let sideS = 0;
    for (const seed of [1, 2, 3, 4]) {
      const { sim, unitIds } = buildBout(firstRound(POINTS, seed));
      land(sim);
      const b = sim.royale!.bout!;
      const gauge = new PointsGauge(unitIds);
      while (!b.ranking) {
        sim.tick();
        gauge.onTick(sim);
        if (sim.tickCount % 20 === 0) gauge.sample(sim);
      }
      // A match (the countdown and the result with it) of about 3:30 to 5:00.
      const matchS = sim.time + 3;
      expect(matchS).toBeGreaterThan(200);
      expect(matchS).toBeLessThan(300);
      expect(Math.min(...b.scores!)).toBeGreaterThan(60);
      const { row } = gauge;
      expect(row.taken).toBeGreaterThan(8);
      repelled += row.repelled;
      idleS += row.idleS;
      onOne += row.allOnOneS;
      sideS += row.sideS;
    }
    // Attacks on a held point are met, nobody waits on one in peace, and a
    // side is hardly ever all on one.
    expect(repelled).toBeGreaterThan(8);
    expect(idleS).toBeLessThan(20);
    expect(onOne / sideS).toBeLessThan(0.05);
  });

  it('replays the round it recorded, from the registry', () => {
    const args = firstRound(POINTS, 3);
    const record = boutReplay(args);
    expect(royaleReplayPlayable(record)).toBe(true);
    const live = buildBout(args);
    const again = loadRoyaleReplay(planet, record)!;
    const summary = (sim: Sim) => ({
      ...boutResult(sim.royaleMode!, sim),
      claims: boutClaims(sim.royaleMode!),
      checksum: sim.checksum(),
      ticks: sim.tickCount,
    });
    const checks = playOut(live.sim, 400).checks;
    expect(playOut(again.sim, 400).checks).toEqual(checks);
    expect(live.sim.royale!.stage).toBe('over');
    expect(summary(again.sim)).toEqual(summary(live.sim));
  });

  it('plays on alike from a checkpoint restored midway, the points with it', () => {
    const { sim } = buildBout(firstRound(POINTS, 5));
    while (sim.time < 60) sim.tick();
    const snap = sim.snapshot();
    const claims = boutClaims(sim.royaleMode!);
    playOut(sim, 400);
    const end = sim.checksum();
    sim.restore(snap);
    expect(boutClaims(sim.royaleMode!)).toEqual(claims);
    playOut(sim, 400);
    expect(sim.checksum()).toBe(end);
  });
});
