// Sapchase (CONTEXT.md: Sapchase, Sapwell; docs/design/sapchase.md), on the
// real Wanderseed through the one construction (src/net/replay.ts
// buildBoutSim): one Sapwell at a time on a route drawn at landing, each
// stop lit to the clock and on walkable ground on both its regions, every
// leg 16 to 30 m; a well drunk by a champion standing in it alone 1.5 s,
// counted one, and the next welling up at once; a second champion stopping
// the drink, a returning champion unable to drink; the claim errand to the
// well; a bot in the well still fights an enemy beside it; one closing as
// phase 5 and the light held to 115 s; eight house bots played to its clock
// at 100 s, wells drunk, the ranking total and by the count; no Seedfall,
// Rising, camp, pad, mark, Burr, Last light, Upstart or Graft; a replay that
// plays the bout it recorded.

import { describe, expect, it } from 'vitest';
import { loadRoyaleReplay, royaleReplayPlayable } from '../src/net/replay';
import { BOUT_KINDS, boutPool } from '../src/sim/content/bouts';
import { SAPCHASE } from '../src/sim/content/bouts/sapchase';
import { dist, heading, type Vec3 } from '../src/sim/geo';
import type { ObsGoal } from '../src/sim/policy';
import { Rng } from '../src/sim/rng';
import { claimCall } from '../src/sim/royale/bot/bout_calls';
import type { Sense } from '../src/sim/royale/bot/sense';
import { boutResult } from '../src/sim/royale/bouts/end';
import {
  WELL_DRINK_S,
  WELL_GOAL_ID,
  WELL_MAX_LEG_M,
  WELL_MIN_LEG_M,
  WELL_RADIUS_M,
  WELL_ROAM_M,
  WELL_STOPS,
  wellRoute,
  wellsDrunk,
} from '../src/sim/royale/bouts/goal_sapchase';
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
  const region = drawBouts(seed, [SAPCHASE])[0]!.region;
  return { kind: SAPCHASE, matchSeed: seed, seed: boutSeed(seed, 0), index: 0, region };
}

function standAt(u: Unit, p: Vec3): void {
  u.pos = { ...p };
  u.path = [];
}

function slotOf(sim: Sim) {
  return sim.royale!.bout!.goals.find((g) => g.id === WELL_GOAL_ID)!;
}

function wellAt(sim: Sim): Vec3 {
  return slotOf(sim).prims[0]!.at;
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

describe('the Sapchase kind', () => {
  it('is registered and out of the pool until released, on the Ruins and the Cliffs, with Respawn', () => {
    expect(BOUT_KINDS).toContain(SAPCHASE);
    expect(boutPool()).not.toContain(SAPCHASE);
    expect(SAPCHASE.base).toBe('respawn');
    expect(SAPCHASE.thornyard.regions).toEqual(['ruins', 'cliffs']);
  });

  it('lights the Thornyard to 65 s, closes once to 34 m as phase 5 and holds the light to 115 s', () => {
    for (const region of REGION_IDS) {
      const yard = thornyardOf(layout, region, SAPCHASE.thornyard.radius);
      const plan = boutPlan(SAPCHASE, yard);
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

describe('the Sapwells', () => {
  it('stand one at a time on a route of legs 16 to 30 m, lit to the clock and on walkable ground', () => {
    let walkable = 0;
    let points = 0;
    let legs = 0;
    let fair = 0;
    for (const region of SAPCHASE.thornyard.regions!) {
      for (let seed = 1; seed <= 4; seed++) {
        const { sim } = buildBout({ kind: SAPCHASE, region, seed: 60 + seed });
        land(sim);
        const yard = sim.royaleMode!.schedule.caps[0]!;
        const R = dist(yard.center, { x: 0, y: 0, z: 0 });
        const slot = slotOf(sim);
        const route = wellRoute(slot.nums);
        expect(route).toHaveLength(WELL_STOPS);
        expect(slot.prims.map((p) => [p.shape, p.radius, p.holder])).toEqual([
          ['circle', WELL_RADIUS_M, null],
        ]);
        expect(slot.prims[0]!.at).toEqual(route[0]);
        const schedule = sim.royaleMode!.schedule;
        const landAt = sim.royaleMode!.state.dropEndsAt;
        for (let k = 0; k < route.length; k++) {
          expect(dist(route[k]!, yard.center)).toBeLessThanOrEqual(WELL_ROAM_M + 0.01);
          if (k > 0) {
            legs++;
            const leg = dist(route[k - 1]!, route[k]!);
            if (leg >= WELL_MIN_LEG_M && leg <= WELL_MAX_LEG_M) fair++;
          }
        }
        for (let t = 0; t <= SAPCHASE.playS; t += 1) {
          const cap = duskAt(schedule, landAt + t).now;
          for (const w of route) expect(depthInside(cap, w)).toBeGreaterThanOrEqual(WELL_RADIUS_M);
        }
        for (const w of route) {
          for (const share of [0, 0.5, 1]) {
            for (let a = 0; a < 12; a++) {
              const p = along(w, heading(w, (a * Math.PI) / 6) as Vec3, share * WELL_RADIUS_M, R);
              points++;
              if (ground.walkable(p)) walkable++;
            }
          }
        }
      }
    }
    expect(fair / legs).toBeGreaterThan(0.95);
    expect(walkable / points).toBeGreaterThan(0.9);
  });

  it('is drunk by one champion alone in it 1.5 s, stopped by a second, never by a returning one', () => {
    const { sim, unitIds } = buildBout(firstBout(1));
    for (const id of unitIds) sim.policies.delete(id);
    land(sim);
    const yard = sim.royaleMode!.schedule.caps[0]!;
    const R = dist(yard.center, { x: 0, y: 0, z: 0 });
    const slot = slotOf(sim);
    const route = wellRoute(slot.nums);
    const far = along(yard.center, heading(yard.center, 0) as Vec3, 36, R);
    for (const id of unitIds) standAt(sim.units.get(id)!, far);
    const u = (seat: number) => sim.units.get(unitIds[seat]!)!;
    const b = sim.royale!.bout!;
    const w0 = wellAt(sim);

    // Seat 0 alone: not before 1.5 s, then drunk, counted one, and the next
    // well stands at the route's next stop.
    ticks(sim, WELL_DRINK_S - DT, () => standAt(u(0), w0));
    expect(b.counts[0]).toBe(0);
    expect(wellAt(sim)).toEqual(w0);
    ticks(sim, DT, () => standAt(u(0), w0));
    expect(b.counts[0]).toBe(1);
    expect(wellsDrunk(slot.nums)).toBe(1);
    expect(wellAt(sim)).toEqual(route[1]);
    // Standing on in the dry well counts nothing more.
    ticks(sim, 3, () => standAt(u(0), w0));
    expect(b.counts[0]).toBe(1);

    // Seats 1 and 2 in the next one: no drink however long.
    const w1 = wellAt(sim);
    const beside = along(w1, heading(w1, 1) as Vec3, 1.5, R);
    ticks(sim, 4, () => {
      standAt(u(1), w1);
      standAt(u(2), beside);
    });
    expect(b.counts[1]! + b.counts[2]!).toBe(0);
    expect(wellAt(sim)).toEqual(w1);

    // Seat 3 untargetable from its return: it neither drinks nor stops
    // seat 1, who drinks once seat 2 is gone.
    standAt(u(2), far);
    u(3).statuses.push({ kind: 'untargetable', until: sim.time + 10 });
    ticks(sim, WELL_DRINK_S, () => {
      standAt(u(1), w1);
      standAt(u(2), far);
      standAt(u(3), beside);
    });
    expect(b.counts[3]).toBe(0);
    expect(b.counts[1]).toBe(1);
    expect(wellAt(sim)).toEqual(route[2]);

    // Alone in the next one, still untargetable: it never drinks.
    const w2 = wellAt(sim);
    ticks(sim, 3, () => {
      for (const s of [0, 1, 2]) standAt(u(s), far);
      standAt(u(3), w2);
    });
    expect(b.counts[3]).toBe(0);
    expect(wellAt(sim)).toEqual(w2);
  });
});

const yard = thornyardOf(layout, 'ruins', 40);
const R = dist(yard.center, { x: 0, y: 0, z: 0 });
const heart = yard.center;

function sense(me: Vec3, goals: ObsGoal[], hpFrac = 1): Sense {
  return {
    me,
    s: { id: 1, hpFrac, dest: null, holding: false },
    r: { bout: { goals } },
    now: { center: heart, radius: 40 },
    enemies: [],
  } as unknown as Sense;
}

const well = (p: Vec3): ObsGoal => ({
  shape: 'circle',
  x: p.x,
  y: p.y,
  z: p.z,
  radius: WELL_RADIUS_M,
  holder: null,
});

describe('the claim errand on a Sapwell', () => {
  const w = along(heart, heading(heart, 1) as Vec3, 12, R);

  it('walks to the well and holds in it', () => {
    const near = along(w, heading(w, 2) as Vec3, 10, R);
    const out = claimCall(sense(near, [well(w)]), SAPCHASE.bots)!;
    expect(out.why).toBe('claim');
    expect(out.action).toMatchObject({ kind: 'move', x: w.x, y: w.y, z: w.z });
    const inW = along(w, heading(w, 2) as Vec3, 1, R);
    expect(claimCall(sense(inW, [well(w)]), SAPCHASE.bots)!.why).toBe('claim-hold');
  });

  it('asks nothing under its health floor', () => {
    expect(claimCall(sense(heart, [well(w)], 0.2), SAPCHASE.bots)).toBeNull();
  });

  it('a bot in the well still fights an enemy beside it', () => {
    const { sim, unitIds } = buildBout(firstBout(1));
    for (const id of unitIds.slice(1)) sim.policies.delete(id);
    land(sim);
    const y = sim.royaleMode!.schedule.caps[0]!;
    const R2 = dist(y.center, { x: 0, y: 0, z: 0 });
    const at = wellAt(sim);
    const away = ground.nearestWalkable(along(y.center, heading(y.center, 0) as Vec3, 34, R2))!;
    for (const id of unitIds.slice(2)) standAt(sim.units.get(id)!, away);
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

describe('a Sapchase bout', () => {
  for (const seed of [1, 2, 3]) {
    it(`ends at its clock, 100 s, with eight house bots on seed ${seed}`, () => {
      const { sim, unitIds } = buildBout(firstBout(seed));
      land(sim);
      let falls = 0;
      while (sim.royale!.stage !== 'over' && sim.time < DROP_S + 200) {
        for (const e of sim.tick()) if (e.type === 'death') falls++;
      }
      expect(sim.royale!.stage).toBe('over');
      expect(sim.time - DROP_S).toBeCloseTo(SAPCHASE.playS + DT, 6);
      expect(falls).toBeGreaterThan(0);
      const r = boutResult(sim.royaleMode!, sim);
      expect([...r.ranking].sort((a, c) => a - c)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
      for (let i = 1; i < r.ranking.length; i++) {
        expect(r.counts[r.ranking[i - 1]!]!).toBeGreaterThanOrEqual(r.counts[r.ranking[i]!]!);
      }
      expect(sim.royale!.winnerId).toBe(unitIds[r.ranking[0]!]);
      // The bots go for them: several wells are drunk, each counted once.
      const drunk = r.counts.reduce((s, c) => s + c, 0);
      expect(drunk).toBeGreaterThanOrEqual(5);
      expect(drunk).toBe(wellsDrunk(slotOf(sim).nums));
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
    expect(BOUT_KINDS).toContain(SAPCHASE);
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
