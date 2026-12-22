// The cairns a round may stand (src/sim/royale/bouts/goal_cairnhold.ts, its
// count score_cairnhold.ts and the claim errand of
// src/sim/royale/bot/bout_calls.ts), on a test kind built from them: three
// circles a third of a turn apart round the yard's heart, claimed by one
// champion alone in one two seconds, kept until another takes it, each
// counting its holder's seconds.

import { describe, expect, it } from 'vitest';
import { dist, type Vec3 } from '../src/sim/geo';
import {
  CAIRN_CLAIM_S,
  CAIRN_COUNT,
  CAIRN_FROM_HEART_M,
  CAIRN_GOAL_ID,
  cairnGoal,
  cairnPoints,
} from '../src/sim/royale/bouts/goal_cairnhold';
import { cairnholdScorer } from '../src/sim/royale/bouts/score_cairnhold';
import type { Sim } from '../src/sim/sim';
import { DT } from '../src/sim/types';
import type { Unit } from '../src/sim/unit';
import { buildBout, idle, land, playOut, TEST_BOUT, testKind } from './thornfray_fixture';

const CAIRNS = testKind({
  id: 'testcairns',
  edge: { burn: 0.08 },
  goals: [cairnGoal],
  count: cairnholdScorer,
  bots: { ...TEST_BOUT.bots, errand: 'claim', floor: 0.3, reach: 80 },
});

function standAt(u: Unit, p: Vec3): void {
  u.pos = { ...p };
  u.path = [];
}

const slotOf = (sim: Sim) => sim.royale!.bout!.goals.find((g) => g.id === CAIRN_GOAL_ID)!;

describe('the cairns', () => {
  it('stand three, a third of a turn apart round the heart', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const { sim } = buildBout({ kind: CAIRNS, seed });
      land(sim);
      const heart = sim.royaleMode!.schedule.caps[0]!.center;
      const cairns = cairnPoints(slotOf(sim).nums);
      expect(cairns).toHaveLength(CAIRN_COUNT);
      cairns.forEach((c, k) => {
        expect(dist(c, heart)).toBeCloseTo(CAIRN_FROM_HEART_M, 0);
        expect(dist(c, cairns[(k + 1) % CAIRN_COUNT]!)).toBeGreaterThan(34);
      });
    }
  });

  it('are claimed alone in two seconds, kept while away, stopped while two stand in one', () => {
    const { sim, unitIds } = buildBout({ kind: CAIRNS, seed: 3 });
    idle(sim, unitIds);
    land(sim);
    const heart = sim.royaleMode!.schedule.caps[0]!.center;
    const slot = slotOf(sim);
    const b = sim.royale!.bout!;
    const [c0] = cairnPoints(slot.nums) as [Vec3];
    const u = (seat: number) => sim.units.get(unitIds[seat]!)!;
    // Every champion at the heart but those named, for some seconds, whole.
    const hold = (seconds: number, inside: number[]): void => {
      for (let i = 0; i < Math.round(seconds / DT); i++) {
        unitIds.forEach((_, seat) => {
          standAt(u(seat), inside.includes(seat) ? c0 : heart);
          if (!u(seat).dead) u(seat).hp = u(seat).maxHp;
        });
        sim.tick();
      }
    };
    hold(CAIRN_CLAIM_S - DT, [0]);
    expect(slot.prims[0]!.holder).toBeNull();
    hold(DT, [0]);
    expect(slot.prims[0]!.holder).toBe(0);
    const before = b.counts[0]!;
    hold(3, []);
    expect(b.counts[0]! - before).toBeCloseTo(3, 6);
    hold(4, [1, 2]);
    expect(slot.prims[0]!.holder).toBe(0);
    hold(CAIRN_CLAIM_S, [1]);
    expect(slot.prims[0]!.holder).toBe(1);
  });

  it('are claimed and held by eight house bots', () => {
    const { sim } = buildBout({ kind: CAIRNS, seed: 2 });
    playOut(sim);
    const counts = sim.royale!.bout!.counts;
    expect(counts.reduce((a, n) => a + n, 0)).toBeGreaterThan(CAIRNS.playS);
  });
});
