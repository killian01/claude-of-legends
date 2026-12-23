// Team Takedowns' round (docs/design/thornfray.md), on the real Wanderseed
// through buildBoutSim: eight house bots, four a side, fight from the
// landing, keep to their allies, seldom fall alone, and bring a side to
// thirty or the clock to five minutes; and a replay that plays the round it
// recorded. The sides' own rules are tests/thornfray_sides.test.ts.

import { describe, expect, it } from 'vitest';
import { loadRoyaleReplay, royaleReplayPlayable } from '../src/net/replay';
import { TEAM_TAKEDOWNS } from '../src/sim/content/bouts/team_takedowns';
import { dist } from '../src/sim/geo';
import { boutResult } from '../src/sim/royale/bouts/end';
import type { Sim } from '../src/sim/sim';
import { loadPlanet } from './royale_planet';
import { boutReplay, buildBout, firstRound, land, playOut } from './thornfray_fixture';

const ALLY_M = 14;

// The first round of match `seed` to its decision: the falls, those of a
// champion with no ally in reach, and the share of a standing champion's
// time with one.
function played(seed: number) {
  const { sim, unitIds } = buildBout(firstRound(TEAM_TAKEDOWNS, seed));
  land(sim);
  const b = sim.royale!.bout!;
  const landAt = sim.royale!.dropEndsAt;
  const units = unitIds.map((id) => sim.units.get(id)!);
  const beside = (i: number): boolean =>
    units.some(
      (o, j) =>
        j !== i && !o.dead && o.team === units[i]!.team && dist(o.pos, units[i]!.pos) <= ALLY_M,
    );
  let firstFall: number | null = null;
  let falls = 0;
  let alone = 0;
  let near = 0;
  let standing = 0;
  while (!b.ranking) {
    for (const e of sim.tick()) {
      // A seat's fall: what a champion raised falls without being one.
      if (e.type !== 'death' || !unitIds.includes(e.unitId)) continue;
      firstFall ??= sim.time - landAt;
      falls++;
      if (!beside(unitIds.indexOf(e.unitId))) alone++;
    }
    if (sim.tickCount % 20 !== 0) continue;
    units.forEach((u, i) => {
      if (u.dead) return;
      standing++;
      if (beside(i)) near++;
    });
  }
  return { b, lengthS: sim.time - landAt, firstFall, falls, alone, near: near / standing };
}

describe('a round of Team Takedowns', () => {
  it('is fought by two sides that keep together', () => {
    let falls = 0;
    let alone = 0;
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const r = played(seed);
      const [zero, one] = r.b.scores!;
      expect(r.firstFall).toBeLessThan(45);
      expect(r.near).toBeGreaterThan(0.75);
      // Every takedown is its side's, and somebody's.
      const by = (side: number): number =>
        r.b.counts.reduce((a, n, seat) => a + (seat % 2 === side ? n : 0), 0);
      expect([by(0), by(1)]).toEqual([zero, one]);
      expect(r.b.counts).toEqual(r.b.takedowns);
      expect(zero + one).toBeGreaterThan(30);
      expect(Math.max(zero, one) >= 30 || r.lengthS >= TEAM_TAKEDOWNS.playS).toBe(true);
      expect(r.b.ranking![0]! % 2).toBe(zero > one ? 0 : 1);
      falls += r.falls;
      alone += r.alone;
    }
    // Nobody trickles in: few fall with no ally in reach.
    expect(alone / falls).toBeLessThan(0.2);
  });

  it('replays the round it recorded, from the registry', () => {
    const args = firstRound(TEAM_TAKEDOWNS, 3);
    const record = boutReplay(args);
    expect(royaleReplayPlayable(record)).toBe(true);
    const live = buildBout(args);
    const again = loadRoyaleReplay(loadPlanet(), record)!;
    const summary = (sim: Sim) => ({
      ...boutResult(sim.royaleMode!, sim),
      checksum: sim.checksum(),
      ticks: sim.tickCount,
    });
    const checks = playOut(live.sim, 400).checks;
    expect(playOut(again.sim, 400).checks).toEqual(checks);
    expect(live.sim.royale!.stage).toBe('over');
    expect(summary(again.sim)).toEqual(summary(live.sim));
  });
});
