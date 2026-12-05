// Cairnhold (CONTEXT.md: Cairnhold, Cairn; docs/design/cairnhold.md), on the
// real Wanderseed through the one construction (src/net/replay.ts
// buildBoutSim): three cairns drawn at landing a third of a turn apart
// around the Thornyard's heart, lit to the clock and on walkable ground on
// both its regions; a cairn claimed by a champion standing in it alone two
// seconds, a second champion stopping the claim, a returning champion
// unable to claim, the claim kept while its holder stands elsewhere and
// taken by another; every cairn counting its holder's seconds; the claim
// errand to the nearest cairn not its own; a bot in a cairn still fights an
// enemy beside it; one closing as phase 5 and the light held to 115 s;
// eight house bots played to its clock at 100 s, the ranking total and by
// the count; no Seedfall, Rising, camp, pad, mark, Burr, Last light,
// Upstart or Graft; a replay that plays the bout it recorded.

import { describe, expect, it } from 'vitest';
import { loadRoyaleReplay, royaleReplayPlayable } from '../src/net/replay';
import { BOUT_KINDS } from '../src/sim/content/bouts';
import { CAIRNHOLD } from '../src/sim/content/bouts/cairnhold';
import { dist, heading, type Vec3 } from '../src/sim/geo';
import type { ObsGoal } from '../src/sim/policy';
import { Rng } from '../src/sim/rng';
import { claimCall } from '../src/sim/royale/bot/bout_calls';
import type { Sense } from '../src/sim/royale/bot/sense';
import { boutResult } from '../src/sim/royale/bouts/end';
import {
  CAIRN_CLAIM_S,
  CAIRN_COUNT,
  CAIRN_FROM_HEART_M,
  CAIRN_GOAL_ID,
  CAIRN_RADIUS_M,
  cairnPoints,
} from '../src/sim/royale/bouts/goal_cairnhold';
import { boutSeed, drawBouts } from '../src/sim/royale/bouts/ledger';
import { boutPlan, thornyardOf } from '../src/sim/royale/bouts/plan';
import { DARK_PHASE, depthInside, drawDusk, duskAt } from '../src/sim/royale/dusk';
import { along, REGION_IDS } from '../src/sim/royale/layout';
import { royaleGround } from '../src/sim/royale/mode';
import { royaleLayoutOf } from '../src/sim/royale/planet_map';
import { DROP_S } from '../src/sim/royale/types';
import type { Sim } from '../src/sim/sim';
import { DT } from '../src/sim/types';
import type { Unit } from '../src/sim/unit';
import { loadPlanet } from './royale_planet';
import { type BoutArgs, boutReplay, buildBout, land, playOut } from './thornfray_fixture';

const planet = loadPlanet();
const layout = royaleLayoutOf(planet.layout);
const ground = royaleGround(planet.ground());

function firstBout(seed: number): BoutArgs {
  const region = drawBouts(seed, [CAIRNHOLD])[0]!.region;
  return { kind: CAIRNHOLD, matchSeed: seed, seed: boutSeed(seed, 0), index: 0, region };
}

function standAt(u: Unit, p: Vec3): void {
  u.pos = { ...p };
  u.path = [];
}

function slotOf(sim: Sim) {
  return sim.royale!.bout!.goals.find((g) => g.id === CAIRN_GOAL_ID)!;
}

// Seconds of ticks on a staged scene, every champion kept whole (idle
// champions side by side still trade blows).
function ticks(sim: Sim, seconds: number, each?: () => void): void {
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    each?.();
    for (const u of sim.units.values()) if (!u.dead) u.hp = u.maxHp;
    sim.tick();
  }
}

describe('the Cairnhold Dusk', () => {
  it('lights the Thornyard to 65 s, closes once to 34 m as phase 5 and holds the light to 115 s', () => {
    for (const region of REGION_IDS) {
      const yard = thornyardOf(layout, region, CAIRNHOLD.thornyard.radius);
      const plan = boutPlan(CAIRNHOLD, yard);
      expect(plan.dusk.lightOutS).toBe(115);
      expect(plan.playS).toBe(100);
      for (let seed = 1; seed <= 3; seed++) {
        const s = drawDusk(new Rng(seed), layout, ground, DROP_S, plan.dusk);
        expect(s.caps.map((c) => c.radius)).toEqual([40, 34]);
        const at = (t: number) => duskAt(s, DROP_S + t);
        expect(at(0)).toMatchObject({ phase: 0, burn: 0.04, now: s.caps[0] });
        expect(at(65)).toMatchObject({ phase: 5, shrinking: true, burn: 0.06 });
        expect(at(80).now.radius).toBe(34);
        expect(at(115).phase).toBe(DARK_PHASE);
      }
    }
  });
});

describe('the cairns', () => {
  it('stand three, a third of a turn apart round the heart, lit to the clock and on walkable ground', () => {
    let walkable = 0;
    let points = 0;
    for (const region of CAIRNHOLD.thornyard.regions!) {
      for (let seed = 1; seed <= 4; seed++) {
        const { sim } = buildBout({ kind: CAIRNHOLD, region, seed: 60 + seed });
        land(sim);
        const yard = sim.royaleMode!.schedule.caps[0]!;
        const R = dist(yard.center, { x: 0, y: 0, z: 0 });
        const slot = slotOf(sim);
        const cairns = cairnPoints(slot.nums);
        expect(cairns).toHaveLength(CAIRN_COUNT);
        expect(slot.prims.map((p) => [p.shape, p.radius, p.holder])).toEqual(
          cairns.map(() => ['circle', CAIRN_RADIUS_M, null]),
        );
        for (let k = 0; k < cairns.length; k++) {
          expect(dist(cairns[k]!, yard.center)).toBeCloseTo(CAIRN_FROM_HEART_M, 0);
          const next = cairns[(k + 1) % cairns.length]!;
          // A third of a turn apart: the chord of 120 degrees at 21 m.
          expect(dist(cairns[k]!, next)).toBeGreaterThan(34);
        }
        const schedule = sim.royaleMode!.schedule;
        const landAt = sim.royaleMode!.state.dropEndsAt;
        for (let t = 0; t <= CAIRNHOLD.playS; t += 1) {
          const cap = duskAt(schedule, landAt + t).now;
          for (const c of cairns) {
            expect(depthInside(cap, c)).toBeGreaterThanOrEqual(CAIRN_RADIUS_M);
          }
        }
        for (const c of cairns) {
          for (const share of [0, 0.5, 1]) {
            for (let a = 0; a < 12; a++) {
              const p = along(c, heading(c, (a * Math.PI) / 6) as Vec3, share * CAIRN_RADIUS_M, R);
              points++;
              if (ground.walkable(p)) walkable++;
            }
          }
        }
      }
    }
    expect(walkable / points).toBeGreaterThan(0.95);
  });

  it('is claimed by one champion alone in it two seconds, stopped by a second, never by a returning one', () => {
    const { sim, unitIds } = buildBout(firstBout(1));
    for (const id of unitIds) sim.policies.delete(id);
    land(sim);
    const yard = sim.royaleMode!.schedule.caps[0]!;
    const R = dist(yard.center, { x: 0, y: 0, z: 0 });
    const slot = slotOf(sim);
    const [c0, c1] = cairnPoints(slot.nums) as [Vec3, Vec3];
    // Everyone at the heart, out of every cairn.
    for (const id of unitIds) standAt(sim.units.get(id)!, yard.center);
    const u = (seat: number) => sim.units.get(unitIds[seat]!)!;
    const b = sim.royale!.bout!;

    // Seat 0 alone in cairn 0: not before two seconds, then its own.
    standAt(u(0), c0);
    ticks(sim, CAIRN_CLAIM_S - DT, () => standAt(u(0), c0));
    expect(slot.prims[0]!.holder).toBeNull();
    ticks(sim, DT, () => standAt(u(0), c0));
    expect(slot.prims[0]!.holder).toBe(0);

    // Held while its holder walks away; it counts a second a second.
    standAt(u(0), yard.center);
    const before = b.counts[0]!;
    ticks(sim, 3, () => standAt(u(0), yard.center));
    expect(b.counts[0]! - before).toBeCloseTo(3, 6);

    // Seat 1 in it with seat 2: contested, no claim however long.
    const beside = along(c0, heading(c0, 1) as Vec3, 1.5, R);
    ticks(sim, 4, () => {
      standAt(u(1), c0);
      standAt(u(2), beside);
    });
    expect(slot.prims[0]!.holder).toBe(0);

    // Seat 3 untargetable from its return: no claim alone in cairn 1.
    u(3).statuses.push({ kind: 'untargetable', until: sim.time + 10 });
    ticks(sim, 3, () => standAt(u(3), c1));
    expect(slot.prims[1]!.holder).toBeNull();

    // Seat 2 leaves seat 1 alone: seat 1 takes cairn 0 from seat 0, and
    // counts it from then on while seat 0 counts no more.
    standAt(u(2), yard.center);
    ticks(sim, CAIRN_CLAIM_S, () => {
      standAt(u(1), c0);
      standAt(u(2), yard.center);
    });
    expect(slot.prims[0]!.holder).toBe(1);
    const zero = b.counts[0]!;
    const one = b.counts[1]!;
    ticks(sim, 2, () => standAt(u(1), yard.center));
    expect(b.counts[0]).toBe(zero);
    expect(b.counts[1]! - one).toBeCloseTo(2, 6);
  });

  it('counts two cairns held twice as fast as one', () => {
    const { sim, unitIds } = buildBout(firstBout(2));
    for (const id of unitIds) sim.policies.delete(id);
    land(sim);
    const yard = sim.royaleMode!.schedule.caps[0]!;
    const slot = slotOf(sim);
    const [c0, c1] = cairnPoints(slot.nums) as [Vec3, Vec3];
    for (const id of unitIds) standAt(sim.units.get(id)!, yard.center);
    const u0 = sim.units.get(unitIds[0]!)!;
    ticks(sim, CAIRN_CLAIM_S, () => standAt(u0, c0));
    ticks(sim, CAIRN_CLAIM_S, () => standAt(u0, c1));
    expect(slot.prims.slice(0, 2).map((p) => p.holder)).toEqual([0, 0]);
    const before = sim.royale!.bout!.counts[0]!;
    ticks(sim, 2, () => standAt(u0, yard.center));
    expect(sim.royale!.bout!.counts[0]! - before).toBeCloseTo(4, 6);
  });
});

const yard = thornyardOf(layout, 'ruins', 40);
const R = dist(yard.center, { x: 0, y: 0, z: 0 });
const heart = yard.center;
const cairnAt = (a: number) => along(heart, heading(heart, a) as Vec3, 21, R);

function sense(me: Vec3, goals: ObsGoal[], hpFrac = 1): Sense {
  return {
    me,
    s: { id: 1, hpFrac, dest: null, holding: false },
    r: { bout: { goals } },
    now: { center: heart, radius: 40 },
    enemies: [],
  } as unknown as Sense;
}

const cairn = (p: Vec3, holder: number | null): ObsGoal => ({
  shape: 'circle',
  x: p.x,
  y: p.y,
  z: p.z,
  radius: CAIRN_RADIUS_M,
  holder,
});

describe('the claim errand', () => {
  const a = cairnAt(0);
  const b = cairnAt((2 * Math.PI) / 3);
  const c = cairnAt((4 * Math.PI) / 3);
  const nearA = along(a, heading(a, 2) as Vec3, 6, R);

  it('walks to the nearest cairn not its own and holds in it', () => {
    const out = claimCall(
      sense(nearA, [cairn(a, null), cairn(b, 9), cairn(c, null)]),
      CAIRNHOLD.bots,
    )!;
    expect(out.why).toBe('claim');
    expect(out.action).toMatchObject({ kind: 'move', x: a.x, y: a.y, z: a.z });
    const inA = along(a, heading(a, 2) as Vec3, 1, R);
    expect(claimCall(sense(inA, [cairn(a, 9)]), CAIRNHOLD.bots)!.why).toBe('claim-hold');
  });

  it('passes its own cairn for another, and guards one once it holds all three', () => {
    const out = claimCall(
      sense(nearA, [cairn(a, 1), cairn(b, 9), cairn(c, null)]),
      CAIRNHOLD.bots,
    )!;
    expect(out.why).toBe('claim');
    const to = out.action as { x: number; z: number };
    expect([b.x, c.x]).toContain(to.x);
    const all = [cairn(a, 1), cairn(b, 1), cairn(c, 1)];
    expect(claimCall(sense(nearA, all), CAIRNHOLD.bots)!.why).toBe('claim-back');
    expect(claimCall(sense(a, all), CAIRNHOLD.bots)!.why).toBe('claim-guard');
  });

  it('asks nothing under its health floor or out of reach', () => {
    expect(claimCall(sense(nearA, [cairn(a, null)], 0.2), CAIRNHOLD.bots)).toBeNull();
    expect(claimCall(sense(heart, [cairn(a, null)]), { ...CAIRNHOLD.bots, reach: 5 })).toBeNull();
  });

  it('a bot in a cairn still fights an enemy beside it', () => {
    const { sim, unitIds } = buildBout(firstBout(1));
    for (const id of unitIds.slice(1)) sim.policies.delete(id);
    land(sim);
    const y = sim.royaleMode!.schedule.caps[0]!;
    const R2 = dist(y.center, { x: 0, y: 0, z: 0 });
    const away = ground.nearestWalkable(along(y.center, heading(y.center, 0) as Vec3, 32, R2))!;
    for (const id of unitIds.slice(2)) standAt(sim.units.get(id)!, away);
    const at = cairnPoints(slotOf(sim).nums)[0]!;
    standAt(sim.units.get(unitIds[0]!)!, at);
    standAt(sim.units.get(unitIds[1]!)!, along(at, heading(at, 2) as Vec3, 3, R2));
    let hit = false;
    for (let i = 0; i < Math.round(6 / DT) && !hit; i++) {
      for (const e of sim.tick()) {
        if (e.type === 'damage' && e.sourceId === unitIds[0] && e.targetId === unitIds[1]) {
          hit = true;
        }
      }
    }
    expect(hit).toBe(true);
  });
});

describe('a Cairnhold bout', () => {
  for (const seed of [1, 2, 3]) {
    it(`ends at its clock, 100 s, with eight house bots on seed ${seed}`, () => {
      const { sim, unitIds } = buildBout(firstBout(seed));
      land(sim);
      let falls = 0;
      while (sim.royale!.stage !== 'over' && sim.time < DROP_S + 200) {
        for (const e of sim.tick()) if (e.type === 'death') falls++;
      }
      expect(sim.royale!.stage).toBe('over');
      expect(sim.time - DROP_S).toBeCloseTo(CAIRNHOLD.playS + DT, 6);
      expect(falls).toBeGreaterThan(0);
      const r = boutResult(sim.royaleMode!, sim);
      expect([...r.ranking].sort((a, c) => a - c)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
      for (let i = 1; i < r.ranking.length; i++) {
        expect(r.counts[r.ranking[i - 1]!]!).toBeGreaterThanOrEqual(r.counts[r.ranking[i]!]!);
      }
      expect(sim.royale!.winnerId).toBe(unitIds[r.ranking[0]!]);
      // The bots claim them: the cairns are held most of the bout.
      const held = r.counts.reduce((s, c) => s + c, 0);
      expect(held).toBeGreaterThan(CAIRN_COUNT * CAIRNHOLD.playS * 0.6);
      expect(sim.royaleMode!.ranking(sim)).toEqual(r.ranking.map((s) => unitIds[s]));
    });
  }

  it('runs its Clamors and caches, and no Seedfall, Rising, camp, pad, mark, Burr, Last light, Upstart or Graft', () => {
    const { sim } = buildBout(firstBout(1));
    const mode = sim.royaleMode!;
    expect(mode.seedfallCalls).toHaveLength(0);
    expect(sim.map.camps).toEqual([]);
    expect(sim.map.rings ?? []).toEqual([]);
    expect(sim.map.wardenPits).toEqual([]);
    for (const system of ['pads', 'burr', 'lastLight', 'marks', 'upstart', 'camps'] as const) {
      expect(mode.runs(system)).toBe(false);
    }
    expect(mode.runs('clamors')).toBe(true);
    const seen = new Set<string>();
    let offers = 0;
    while (sim.royale!.stage !== 'over' && sim.time < DROP_S + 200) {
      for (const e of sim.tick()) seen.add(e.type);
      for (const q of sim.royale!.offers.values()) offers += q.length;
    }
    for (const type of [
      'royale_seedfall_land',
      'royale_rising',
      'royale_pad',
      'royale_mark',
      'royale_last_light',
    ]) {
      expect(seen.has(type)).toBe(false);
    }
    expect(mode.tally.upstarts).toBe(0);
    expect(offers).toBe(0);
  });

  it('replays the bout it recorded, from the registry', () => {
    const args = firstBout(3);
    const record = boutReplay(args);
    expect(BOUT_KINDS).toContain(CAIRNHOLD);
    expect(royaleReplayPlayable(record)).toBe(true);
    const live = buildBout(args);
    const again = loadRoyaleReplay(planet, record)!;
    const a = playOut(live.sim);
    const b = playOut(again.sim);
    expect(live.sim.royale!.stage).toBe('over');
    expect(b.checks).toEqual(a.checks);
    const summary = (sim: Sim) => {
      const r = boutResult(sim.royaleMode!, sim);
      return { checksum: sim.checksum(), ticks: sim.tickCount, counts: r.counts };
    };
    expect(summary(again.sim)).toEqual(summary(live.sim));
  });
});
