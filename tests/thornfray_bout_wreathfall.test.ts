// Wreathfall (CONTEXT.md: Wreathfall, Gildwreath; docs/design/wreathfall.md),
// on the real Wanderseed through the one construction (src/net/replay.ts
// buildBoutSim): two closings as phases 4 and 5 and the light held to
// 115 s; no Gildwreath before the first takedown; worn by the standing
// champion with the most, kept on a tie, else the lower seat, at its
// wearer's feet; a takedown counting one, its wearer's three, a fall to
// the Dusk nothing; worn by nobody while its wearer is down; the crown
// errand (strike the wearer in sight, walk to it out of sight, hunt
// otherwise); eight house bots played to its clock at 100 s; a replay that
// plays the bout it recorded.

import { describe, expect, it } from 'vitest';
import { loadRoyaleReplay, royaleReplayPlayable } from '../src/net/replay';
import { dealDamage } from '../src/sim/combat/damage';
import { BOUT_KINDS, boutPool } from '../src/sim/content/bouts';
import { WREATHFALL } from '../src/sim/content/bouts/wreathfall';
import { dist, heading, type Vec3 } from '../src/sim/geo';
import type { ObsGoal, ObsUnit } from '../src/sim/policy';
import { Rng } from '../src/sim/rng';
import { crownCall } from '../src/sim/royale/bot/bout_calls';
import type { Sense } from '../src/sim/royale/bot/sense';
import { boutResult } from '../src/sim/royale/bouts/end';
import { GILDWREATH_GOAL_ID, GILDWREATH_RING_M } from '../src/sim/royale/bouts/goal_wreathfall';
import { boutSeed, drawBouts } from '../src/sim/royale/bouts/ledger';
import { boutPlan, thornyardOf } from '../src/sim/royale/bouts/plan';
import { WREATH_TAKEDOWN } from '../src/sim/royale/bouts/score_wreathfall';
import { DARK_PHASE, drawDusk, duskAt } from '../src/sim/royale/dusk';
import { along, REGION_IDS } from '../src/sim/royale/layout';
import { royaleGround } from '../src/sim/royale/mode';
import { royaleLayoutOf } from '../src/sim/royale/planet_map';
import { DROP_S } from '../src/sim/royale/types';
import type { Sim } from '../src/sim/sim';
import type { CombatCtx } from '../src/sim/sim_context';
import { DT } from '../src/sim/types';
import type { Unit } from '../src/sim/unit';
import { loadPlanet } from './royale_planet';
import { type BoutArgs, boutReplay, buildBout, land, playOut } from './thornfray_fixture';

const ctxOf = (sim: Sim): CombatCtx => (sim as unknown as { ctx(): CombatCtx }).ctx();
const planet = loadPlanet();
const layout = royaleLayoutOf(planet.layout);
const ground = royaleGround(planet.ground());

function firstBout(seed: number): BoutArgs {
  const region = drawBouts(seed, [WREATHFALL])[0]!.region;
  return { kind: WREATHFALL, matchSeed: seed, seed: boutSeed(seed, 0), index: 0, region };
}

function standAt(u: Unit, p: Vec3): void {
  u.pos = { ...p };
  u.path = [];
}

function radiusOf(p: Vec3): number {
  return dist(p, { x: 0, y: 0, z: 0 });
}

function wreath(sim: Sim) {
  return sim.royale!.bout!.goals.find((g) => g.id === GILDWREATH_GOAL_ID)!.prims[0] ?? null;
}

// A staged bout: every seat idle and landed, each on its own spot 12 m
// round the heart, in the light and out of one another's reach.
function staged(seed: number) {
  const { sim, unitIds } = buildBout(firstBout(seed));
  for (const id of unitIds) sim.policies.delete(id);
  land(sim);
  const yard = sim.royaleMode!.schedule.caps[0]!;
  const R = radiusOf(yard.center);
  const spots = unitIds.map(
    (_, i) =>
      ground.nearestWalkable(along(yard.center, heading(yard.center, i * 0.785) as Vec3, 14, R))!,
  );
  for (const [i, id] of unitIds.entries()) standAt(sim.units.get(id)!, spots[i]!);
  return { sim, unitIds, spots, b: sim.royale!.bout! };
}

// Seat `fell` taken down by seat `by` (null: by nothing of the bout, as
// the Dusk's burn), then ticked until it is down.
function takeDown(sim: Sim, unitIds: readonly number[], fell: number, by: number | null): void {
  const u = sim.units.get(unitIds[fell]!)!;
  dealDamage(ctxOf(sim), by === null ? 0 : unitIds[by]!, u, 99999, 'true');
  for (let i = 0; i < 40 && !u.dead; i++) sim.tick();
  expect(u.dead).toBe(true);
}

describe('the Wreathfall Dusk', () => {
  it('closes to 32 m as phase 4 and to 24 m as phase 5, and holds the light to 115 s', () => {
    for (const region of REGION_IDS) {
      const yard = thornyardOf(layout, region, WREATHFALL.thornyard.radius);
      const plan = boutPlan(WREATHFALL, yard);
      expect(plan.dusk.lightOutS).toBe(115);
      expect(plan.playS).toBe(100);
      for (let seed = 1; seed <= 3; seed++) {
        const s = drawDusk(new Rng(seed), layout, ground, DROP_S, plan.dusk);
        expect(s.caps.map((c) => c.radius)).toEqual([40, 32, 24]);
        const at = (t: number) => duskAt(s, DROP_S + t);
        expect(at(0)).toMatchObject({ phase: 0, burn: 0.04 });
        expect(at(40)).toMatchObject({ phase: 4, shrinking: true, burn: 0.05 });
        expect(at(75)).toMatchObject({ phase: 5, shrinking: true, burn: 0.07 });
        expect(at(88).now.radius).toBe(24);
        expect(at(115).phase).toBe(DARK_PHASE);
      }
    }
  });

  it('is in the pool, in every region', () => {
    expect(boutPool()).toContain(WREATHFALL);
    expect(WREATHFALL.thornyard.regions).toBeUndefined();
  });
});

describe('the Gildwreath', () => {
  it('waits for a returning leader to be struck before it crowns it again', () => {
    const { sim, unitIds, b } = staged(4);
    takeDown(sim, unitIds, 0, 3);
    takeDown(sim, unitIds, 1, 3);
    takeDown(sim, unitIds, 2, 6);
    sim.tick();
    expect(wreath(sim)!.holder).toBe(3);
    // Seat 3 falls to the Dusk: seat 6 wears it while seat 3 is down.
    takeDown(sim, unitIds, 3, null);
    sim.tick();
    expect(wreath(sim)!.holder).toBe(6);
    // Seat 3 back, in its grace: seat 6 keeps it until seat 3 can be struck.
    const leader = sim.units.get(unitIds[3]!)!;
    for (let i = 0; i < Math.round(12 / DT) && leader.dead; i++) sim.tick();
    expect(leader.dead).toBe(false);
    const graced = () =>
      leader.statuses.some((s) => s.kind === 'untargetable' && s.until > sim.time);
    expect(graced()).toBe(true);
    sim.tick();
    expect(wreath(sim)!.holder).toBe(6);
    leader.statuses = leader.statuses.filter((s) => s.kind !== 'untargetable');
    sim.tick();
    expect(wreath(sim)!.holder).toBe(3);
    expect(b.counts[3]).toBe(2);
    // A wearer a kit makes untargetable for a moment keeps it.
    leader.statuses.push({ kind: 'untargetable', until: sim.time + 1 });
    sim.tick();
    expect(wreath(sim)!.holder).toBe(3);
  });

  it('stands nowhere before the first takedown', () => {
    const { sim } = staged(1);
    for (let i = 0; i < 40; i++) sim.tick();
    expect(wreath(sim)).toBeNull();
  });

  it('crowns the leader, pays three for its wearer and one for anyone else, and moves on', () => {
    const { sim, unitIds, b } = staged(2);
    // Seat 2 takes down seat 5: one, and the Gildwreath at its feet.
    takeDown(sim, unitIds, 5, 2);
    expect(b.counts[2]).toBe(1);
    sim.tick();
    const w = wreath(sim)!;
    expect(w).toMatchObject({ shape: 'carrier', holder: 2, radius: GILDWREATH_RING_M });
    expect(dist(w.at, sim.units.get(unitIds[2]!)!.pos)).toBeLessThan(1e-9);
    // Seat 1 draws level: a tie keeps it where it is.
    takeDown(sim, unitIds, 6, 1);
    sim.tick();
    expect(b.counts[1]).toBe(1);
    expect(wreath(sim)!.holder).toBe(2);
    // Seat 4 takes the wearer down: three, and it wears it.
    takeDown(sim, unitIds, 2, 4);
    expect(b.counts[4]).toBe(WREATH_TAKEDOWN);
    sim.tick();
    expect(wreath(sim)!.holder).toBe(4);
    // A plain takedown by the wearer counts one.
    takeDown(sim, unitIds, 7, 4);
    expect(b.counts[4]).toBe(WREATH_TAKEDOWN + 1);
    for (const seat of [0, 3, 5, 6, 7]) expect(b.counts[seat]).toBe(0);
  });

  it('is worn by the next standing leader, the lower seat on a tie, while its wearer is down', () => {
    const { sim, unitIds, b } = staged(3);
    takeDown(sim, unitIds, 0, 3);
    takeDown(sim, unitIds, 7, 3);
    takeDown(sim, unitIds, 4, 6);
    takeDown(sim, unitIds, 5, 1);
    sim.tick();
    expect(wreath(sim)!.holder).toBe(3);
    // The wearer falls to the Dusk: nobody counts, and seats 1 and 6 tie.
    const before = [...b.counts];
    takeDown(sim, unitIds, 3, null);
    expect(b.counts).toEqual(before);
    sim.tick();
    expect(wreath(sim)!.holder).toBe(1);
  });
});

// The fields of a bot's sense the crown errand reads.
const yardR = thornyardOf(layout, 'ruins', 40);
const heart = yardR.center;
const R0 = radiusOf(heart);

function sense(
  me: Vec3,
  goal: ObsGoal | null,
  opts: { id?: number; hpFrac?: number; enemies?: ObsUnit[] } = {},
): Sense {
  return {
    me,
    s: { id: opts.id ?? 1, hpFrac: opts.hpFrac ?? 1, dest: null, holding: false },
    r: { bout: { goals: goal ? [goal] : [] }, caches: [] },
    now: { center: heart, radius: 40 },
    enemies: opts.enemies ?? [],
  } as unknown as Sense;
}

describe('the crown errand', () => {
  const far = along(heart, heading(heart, 1) as Vec3, 20, R0);
  const worn: ObsGoal = { shape: 'carrier', ...heart, radius: GILDWREATH_RING_M, holder: 9 };

  it('strikes the wearer in sight, and walks to one out of sight', () => {
    const enemy = { id: 9, x: heart.x, y: heart.y, z: heart.z } as ObsUnit;
    const strike = crownCall(sense(far, worn, { enemies: [enemy] }), WREATHFALL.bots)!;
    expect(strike).toEqual({ why: 'crown-strike', action: { kind: 'attack', targetId: 9 } });
    const chase = crownCall(sense(far, worn), WREATHFALL.bots)!;
    expect(chase.why).toBe('crown-chase');
    expect(chase.action).toMatchObject({ kind: 'move', x: heart.x, z: heart.z });
  });

  it('never chases its own, nor out of reach, and leaves a seen enemy to the fight block', () => {
    // With an enemy in sight that is not a wearer to chase, the hunt asks
    // nothing (huntCall): the fight block has decided.
    const other = { id: 7, x: far.x, y: far.y, z: far.z } as ObsUnit;
    const seen = { enemies: [other] };
    expect(crownCall(sense(far, { ...worn, holder: 1 }, seen), WREATHFALL.bots)).toBeNull();
    expect(crownCall(sense(far, null, seen), WREATHFALL.bots)).toBeNull();
    const short = { ...WREATHFALL.bots, reach: 10 };
    expect(crownCall(sense(far, worn, seen), short)).toBeNull();
  });

  it('neither strikes a wearer in its grace nor follows one into the dark', () => {
    const enemy = { id: 9, x: heart.x, y: heart.y, z: heart.z } as ObsUnit;
    const graced = sense(far, worn, { enemies: [enemy] });
    (graced as unknown as { r: { graced: unknown[] } }).r.graced = [{ id: 9, until: 99 }];
    (graced as unknown as { obs: { time: number } }).obs = { time: 1 };
    // A graced wearer in sight is left to the fight block (the hunt asks
    // nothing with an enemy in sight).
    expect(crownCall(graced, WREATHFALL.bots)).toBeNull();
    const dark = along(heart, heading(heart, 1) as Vec3, 46, R0);
    const out: ObsGoal = { ...worn, ...dark };
    const seen = { enemies: [{ id: 7, x: far.x, y: far.y, z: far.z } as ObsUnit] };
    expect(crownCall(sense(far, out, seen), WREATHFALL.bots)).toBeNull();
    // With the light out there is no lit ground to prefer.
    const unlit = { ...sense(far, out), now: { center: heart, radius: 0 } } as unknown as Sense;
    expect(crownCall(unlit, WREATHFALL.bots)!.why).toBe('crown-chase');
  });

  it('asks nothing under its health floor', () => {
    expect(crownCall(sense(far, worn, { hpFrac: 0.2 }), WREATHFALL.bots)).toBeNull();
  });
});

describe('a Wreathfall bout', () => {
  for (const seed of [1, 2]) {
    it(`ends at its clock, 100 s, with eight house bots on seed ${seed}, the Gildwreath changing heads`, () => {
      const { sim, unitIds } = buildBout(firstBout(seed));
      land(sim);
      const wearers = new Set<number>();
      let falls = 0;
      while (sim.royale!.stage !== 'over' && sim.time < DROP_S + 200) {
        for (const e of sim.tick()) if (e.type === 'death') falls++;
        const h = wreath(sim)?.holder;
        if (h !== undefined && h !== null) wearers.add(h);
      }
      expect(sim.royale!.stage).toBe('over');
      expect(sim.time - DROP_S).toBeCloseTo(WREATHFALL.playS + DT, 6);
      expect(wearers.size).toBeGreaterThan(1);
      const r = boutResult(sim.royaleMode!, sim);
      expect([...r.ranking].sort((a, c) => a - c)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
      for (let i = 1; i < r.ranking.length; i++) {
        expect(r.counts[r.ranking[i - 1]!]!).toBeGreaterThanOrEqual(r.counts[r.ranking[i]!]!);
      }
      expect(sim.royale!.winnerId).toBe(unitIds[r.ranking[0]!]);
      // Whole takedowns, never more than three for each fall.
      const total = r.counts.reduce((a, c) => a + c, 0);
      expect(r.counts.every((c) => Number.isInteger(c))).toBe(true);
      expect(total).toBeGreaterThan(falls / 2);
      expect(total).toBeLessThanOrEqual(WREATH_TAKEDOWN * falls);
    });
  }

  it('runs its Clamors and caches, and no Seedfall, Rising, camp, pad, mark, Burr, Last light or Upstart', () => {
    const { sim } = buildBout(firstBout(1));
    const mode = sim.royaleMode!;
    expect(mode.seedfallCalls).toHaveLength(0);
    expect(sim.map.camps).toEqual([]);
    for (const system of ['pads', 'burr', 'lastLight', 'marks', 'upstart', 'camps'] as const) {
      expect(mode.runs(system)).toBe(false);
    }
    expect(mode.runs('clamors')).toBe(true);
  });

  it('replays the bout it recorded, from the registry', () => {
    const args = firstBout(3);
    const record = boutReplay(args);
    expect(BOUT_KINDS).toContain(WREATHFALL);
    expect(royaleReplayPlayable(record)).toBe(true);
    const live = buildBout(args);
    const again = loadRoyaleReplay(planet, record)!;
    const a = playOut(live.sim);
    const b = playOut(again.sim);
    expect(b.checks).toEqual(a.checks);
    const summary = (sim: Sim) => {
      const r = boutResult(sim.royaleMode!, sim);
      return { checksum: sim.checksum(), ticks: sim.tickCount, counts: r.counts };
    };
    expect(summary(again.sim)).toEqual(summary(live.sim));
  });
});
