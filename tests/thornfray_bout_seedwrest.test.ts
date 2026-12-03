// Seedwrest (CONTEXT.md: Seedwrest, Sunpith; docs/design/seedwrest.md), on
// the real Wanderseed through the one construction (src/net/replay.ts
// buildBoutSim): the Sunpith lying at its home at the landing, on walkable
// ground deep in every light the bout leaves; taken up by the nearest
// champion within its reach (ties to the lower seat), carried at its
// carrier's feet, the carrier alone counting its seconds; lying where its
// carrier fell, five seconds to the champion that took the carrier down,
// and home again after ten seconds left alone; the wrest
// errand (take it, strike its carrier, keep it in the light); a carrier
// still fights an enemy beside it; one closing as phase 5 and the light
// held to 115 s; eight house bots played to its clock at 100 s, the
// ranking total and by the count; a replay that plays the bout it recorded.

import { describe, expect, it } from 'vitest';
import { loadRoyaleReplay, royaleReplayPlayable } from '../src/net/replay';
import { BOUT_KINDS, boutPool } from '../src/sim/content/bouts';
import { SEEDWREST } from '../src/sim/content/bouts/seedwrest';
import { dist, heading, type Vec3 } from '../src/sim/geo';
import type { ObsGoal, ObsUnit } from '../src/sim/policy';
import { Rng } from '../src/sim/rng';
import { wrestCall } from '../src/sim/royale/bot/bout_calls';
import type { Sense } from '../src/sim/royale/bot/sense';
import { boutResult } from '../src/sim/royale/bouts/end';
import {
  SUNPITH_GOAL_ID,
  SUNPITH_HOME_S,
  SUNPITH_REACH_M,
  sunpithHome,
} from '../src/sim/royale/bouts/goal_seedwrest';
import { boutSeed, drawBouts } from '../src/sim/royale/bouts/ledger';
import { boutPlan, thornyardOf } from '../src/sim/royale/bouts/plan';
import { WREST_FELL_BONUS_S } from '../src/sim/royale/bouts/score_seedwrest';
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
  const region = drawBouts(seed, [SEEDWREST])[0]!.region;
  return { kind: SEEDWREST, matchSeed: seed, seed: boutSeed(seed, 0), index: 0, region };
}

function idle(sim: Sim, unitIds: readonly number[]): void {
  for (const id of unitIds) sim.policies.delete(id);
}

function standAt(u: Unit, p: Vec3): void {
  u.pos = { ...p };
  u.path = [];
}

function pith(sim: Sim) {
  return sim.royale!.bout!.goals.find((g) => g.id === SUNPITH_GOAL_ID)!.prims[0]!;
}

function radiusOf(p: Vec3): number {
  return dist(p, { x: 0, y: 0, z: 0 });
}

// A staged bout: every seat idle, landed, and every seat but those named
// standing 30 m off the heart, in the light.
function staged(seed: number, keep: number) {
  const { sim, unitIds } = buildBout(firstBout(seed));
  idle(sim, unitIds);
  land(sim);
  const yard = sim.royaleMode!.schedule.caps[0]!;
  const R = radiusOf(yard.center);
  const away = ground.nearestWalkable(along(yard.center, heading(yard.center, 0) as Vec3, 30, R))!;
  for (const id of unitIds.slice(keep)) standAt(sim.units.get(id)!, away);
  return { sim, unitIds, yard, R };
}

describe('the Seedwrest Dusk', () => {
  it('lights the Thornyard to 60 s, closes once to 32 m as phase 5 and holds the light to 115 s', () => {
    for (const region of REGION_IDS) {
      const yard = thornyardOf(layout, region, SEEDWREST.thornyard.radius);
      const plan = boutPlan(SEEDWREST, yard);
      expect(plan.dusk.lightOutS).toBe(115);
      expect(plan.playS).toBe(100);
      for (let seed = 1; seed <= 4; seed++) {
        const s = drawDusk(new Rng(seed), layout, ground, DROP_S, plan.dusk);
        expect(s.caps.map((c) => c.radius)).toEqual([40, 32]);
        const at = (t: number) => duskAt(s, DROP_S + t);
        expect(at(0)).toMatchObject({ phase: 0, burn: 0.04, now: s.caps[0] });
        expect(at(59.9).phase).toBe(0);
        expect(at(60)).toMatchObject({ phase: 5, shrinking: true, burn: 0.06 });
        expect(at(75).now.radius).toBe(32);
        expect(at(114.9).phase).toBe(5);
        expect(at(115).phase).toBe(DARK_PHASE);
      }
    }
  });

  it('is in the pool, played in the Ruins and the Cliffs', () => {
    expect(boutPool()).toContain(SEEDWREST);
    expect(SEEDWREST.thornyard.regions).toEqual(['ruins', 'cliffs']);
  });
});

describe('the Sunpith', () => {
  it('lies at its home at the landing, on walkable ground deep in every light, on both its regions', () => {
    for (const region of SEEDWREST.thornyard.regions!) {
      for (let seed = 1; seed <= 4; seed++) {
        const { sim } = buildBout({ kind: SEEDWREST, region, seed: 60 + seed });
        land(sim);
        const p = pith(sim);
        const yard = sim.royaleMode!.schedule.caps[0]!;
        expect(p.shape).toBe('carrier');
        expect(p.radius).toBe(SUNPITH_REACH_M);
        expect(p.at).toEqual(sunpithHome({ thornyard: yard }));
        expect(ground.walkable(p.at)).toBe(true);
        const schedule = sim.royaleMode!.schedule;
        const landAt = sim.royaleMode!.state.dropEndsAt;
        for (let t = 0; t <= SEEDWREST.playS; t += 5) {
          expect(depthInside(duskAt(schedule, landAt + t).now, p.at)).toBeGreaterThan(8);
        }
      }
    }
  });

  it('steps its home off a pole landmark, away from the pole', () => {
    const R = 80;
    const pole = { x: 0, y: R, z: 0 };
    const home = sunpithHome({ thornyard: { center: pole, radius: 40 } });
    expect(dist(home, pole)).toBeGreaterThan(12);
    expect(radiusOf(home)).toBeCloseTo(R, 6);
    for (const c of [
      { x: -6, y: 0, z: 2 },
      { x: 3, y: 0, z: -6 },
    ]) {
      const center = { x: c.x, y: Math.sqrt(R * R - c.x * c.x - c.z * c.z), z: c.z };
      const off = sunpithHome({ thornyard: { center, radius: 40 } });
      expect(dist(off, pole)).toBeGreaterThan(dist(center, pole) + 10);
    }
  });

  it('is taken up by the nearest within reach, ties to the lower seat, and counts its carrier alone', () => {
    const { sim, unitIds, yard, R } = staged(1, 3);
    const home = pith(sim).at;
    const b = sim.royale!.bout!;
    // Seats 1 and 2 on one point inside its reach (a tie), seat 0 out of
    // it, seat 0 again on it while untargetable (a returning grace).
    const spot = along(home, heading(home, 0) as Vec3, 1.5, R);
    standAt(sim.units.get(unitIds[0]!)!, along(home, heading(home, 1) as Vec3, 6, R));
    standAt(sim.units.get(unitIds[2]!)!, spot);
    standAt(sim.units.get(unitIds[1]!)!, spot);
    const graced = sim.units.get(unitIds[0]!)!;
    graced.statuses.push({ kind: 'untargetable', until: sim.time + 5 });
    standAt(graced, home);
    sim.tick();
    expect(pith(sim).holder).toBe(1);
    // Carried at its feet wherever it walks; only the carrier counts.
    const before = [...b.counts];
    const walkTo = ground.nearestWalkable(
      along(yard.center, heading(yard.center, 2) as Vec3, 12, R),
    )!;
    for (let i = 0; i < Math.round(5 / DT); i++) {
      standAt(sim.units.get(unitIds[1]!)!, walkTo);
      // Seat 2 stands where the Sunpith lay: it is carried, not lying.
      standAt(sim.units.get(unitIds[2]!)!, home);
      sim.tick();
      expect(pith(sim).holder).toBe(1);
      expect(dist(pith(sim).at, walkTo)).toBeLessThan(1e-9);
    }
    expect(b.counts[1]! - before[1]!).toBeCloseTo(5, 6);
    for (const seat of [0, 2, 3, 4, 5, 6, 7]) expect(b.counts[seat]).toBe(before[seat]);
  });

  it('lies where its carrier fell, is taken up from there, and goes home ten seconds left alone', () => {
    const { sim, unitIds, yard, R } = staged(2, 2);
    const home = { ...pith(sim).at };
    const carrier = sim.units.get(unitIds[0]!)!;
    standAt(carrier, home);
    sim.tick();
    expect(pith(sim).holder).toBe(0);
    // Out of the light, where the outside burns, at the edge of its last breath.
    const out = ground.nearestWalkable(along(yard.center, heading(yard.center, 1) as Vec3, 48, R))!;
    standAt(carrier, out);
    sim.tick();
    expect(dist(pith(sim).at, out)).toBeLessThan(1e-9);
    // Its last hit taken from seat 2: the takedown counts five seconds.
    const b = sim.royale!.bout!;
    const before = [...b.counts];
    carrier.hp = 0.01;
    carrier.lastHitByChampion = unitIds[2]!;
    carrier.lastHitAt = sim.time;
    let killer = -1;
    for (let i = 0; i < 40 && killer < 0; i++) {
      for (const e of sim.tick()) {
        if (e.type === 'death' && e.unitId === carrier.id) killer = e.killerId;
      }
    }
    expect(killer).toBe(unitIds[2]);
    expect(b.counts[2]! - before[2]!).toBe(WREST_FELL_BONUS_S);
    expect(pith(sim).holder).toBeNull();
    expect(dist(pith(sim).at, out)).toBeLessThan(1e-9);
    // Seat 1 walks over it there and takes it up, and falls there too.
    const taker = sim.units.get(unitIds[1]!)!;
    standAt(taker, along(out, heading(out, 0) as Vec3, 1, R));
    sim.tick();
    expect(pith(sim).holder).toBe(1);
    const lay = { ...taker.pos };
    const beforeBurn = [...b.counts];
    taker.hp = 0.01;
    for (let i = 0; i < 40 && !taker.dead; i++) sim.tick();
    expect(taker.dead).toBe(true);
    expect(pith(sim).holder).toBeNull();
    // A fall to the light's burn pays nobody (seat 1 counted its ticks).
    const after = [...b.counts];
    for (const seat of [0, 2, 3, 4, 5, 6, 7]) expect(after[seat]).toBe(beforeBurn[seat]);
    expect(dist(pith(sim).at, lay)).toBeLessThan(1e-9);
    // Left alone, it lies there ten seconds, then goes home.
    const loose = sim.time;
    while (sim.time - loose < SUNPITH_HOME_S - 0.5) {
      sim.tick();
      expect(pith(sim).holder).toBeNull();
      expect(dist(pith(sim).at, lay)).toBeLessThan(1e-9);
    }
    for (let i = 0; i < Math.round(1 / DT); i++) sim.tick();
    expect(pith(sim).at).toEqual(home);
    expect(b.counts).toEqual(after);
  });
});

// The fields of a bot's sense the wrest errand reads.
function sense(
  me: Vec3,
  goal: ObsGoal,
  opts: { id?: number; hpFrac?: number; enemies?: ObsUnit[] } = {},
): Sense {
  return {
    me,
    s: { id: opts.id ?? 1, hpFrac: opts.hpFrac ?? 1, dest: null, holding: false },
    r: { bout: { goals: [goal] } },
    now: { center: heart, radius: 40 },
    enemies: opts.enemies ?? [],
  } as unknown as Sense;
}

const yardR = thornyardOf(layout, 'ruins', 40);
const heart = yardR.center;
const R0 = radiusOf(heart);

describe('the wrest errand', () => {
  const far = along(heart, heading(heart, 1) as Vec3, 20, R0);
  const loose: ObsGoal = { shape: 'carrier', ...heart, radius: SUNPITH_REACH_M, holder: null };

  it('walks onto the Sunpith lying loose', () => {
    const out = wrestCall(sense(far, loose), SEEDWREST.bots)!;
    expect(out.why).toBe('wrest-take');
    expect(out.action).toMatchObject({ kind: 'move', x: heart.x, y: heart.y, z: heart.z });
  });

  it('lets a Sunpith lying out in the dark go home alone', () => {
    const dark = along(heart, heading(heart, 1) as Vec3, 46, R0);
    const out: ObsGoal = { shape: 'carrier', ...dark, radius: SUNPITH_REACH_M, holder: null };
    expect(wrestCall(sense(far, out), SEEDWREST.bots)).toBeNull();
    const lit = along(heart, heading(heart, 1) as Vec3, 30, R0);
    const near: ObsGoal = { shape: 'carrier', ...lit, radius: SUNPITH_REACH_M, holder: null };
    expect(wrestCall(sense(far, near), SEEDWREST.bots)!.why).toBe('wrest-take');
    // With the light out there is no lit ground to prefer.
    const unlit = { ...sense(far, out), now: { center: heart, radius: 0 } } as unknown as Sense;
    expect(wrestCall(unlit, SEEDWREST.bots)!.why).toBe('wrest-take');
  });

  it('strikes an enemy carrier in sight, and walks to one out of sight', () => {
    const held: ObsGoal = { ...loose, holder: 9 };
    const enemy = { id: 9, x: heart.x, y: heart.y, z: heart.z } as ObsUnit;
    const strike = wrestCall(sense(far, held, { enemies: [enemy] }), SEEDWREST.bots)!;
    expect(strike).toEqual({ why: 'wrest-strike', action: { kind: 'attack', targetId: 9 } });
    const chase = wrestCall(sense(far, held), SEEDWREST.bots)!;
    expect(chase.why).toBe('wrest-chase');
    expect(chase.action).toMatchObject({ kind: 'move', x: heart.x });
  });

  it('keeps it still deep in the light, and walks it back toward the heart from the edge', () => {
    const mine: ObsGoal = { ...loose, holder: 1 };
    expect(wrestCall(sense(far, mine), SEEDWREST.bots)!.why).toBe('wrest-keep');
    const edge = along(heart, heading(heart, 1) as Vec3, 37, R0);
    const back = wrestCall(sense(edge, mine), SEEDWREST.bots)!;
    expect(back.why).toBe('wrest-home');
    expect(back.action).toMatchObject({ kind: 'move', x: heart.x, z: heart.z });
  });

  it('asks nothing under its health floor or out of reach', () => {
    expect(wrestCall(sense(far, loose, { hpFrac: 0.2 }), SEEDWREST.bots)).toBeNull();
    expect(wrestCall(sense(far, loose), { ...SEEDWREST.bots, reach: 10 })).toBeNull();
  });

  it('a carrier still fights an enemy beside it', () => {
    const { sim, unitIds, R } = staged(1, 2);
    sim.policies.set(unitIds[0]!, buildBout(firstBout(1)).sim.policies.get(unitIds[0]!)!);
    const home = pith(sim).at;
    standAt(sim.units.get(unitIds[0]!)!, home);
    standAt(sim.units.get(unitIds[1]!)!, along(home, heading(home, 2) as Vec3, 3, R));
    let hit = false;
    let carried = false;
    for (let i = 0; i < Math.round(6 / DT) && !hit; i++) {
      for (const e of sim.tick()) {
        if (e.type === 'damage' && e.sourceId === unitIds[0] && e.targetId === unitIds[1]) {
          hit = true;
          if (pith(sim).holder === 0) carried = true;
        }
      }
    }
    expect(carried).toBe(true);
    expect(hit).toBe(true);
  });
});

describe('a Seedwrest bout', () => {
  for (const seed of [1, 2, 3]) {
    it(`ends at its clock, 100 s, with eight house bots on seed ${seed}`, () => {
      const { sim, unitIds } = buildBout(firstBout(seed));
      land(sim);
      let falls = 0;
      let carriers = new Set<number>();
      while (sim.royale!.stage !== 'over' && sim.time < DROP_S + 200) {
        for (const e of sim.tick()) if (e.type === 'death') falls++;
        const h = pith(sim).holder;
        if (h !== null) carriers.add(h);
      }
      expect(sim.royale!.stage).toBe('over');
      expect(sim.time - DROP_S).toBeCloseTo(SEEDWREST.playS + DT, 6);
      expect(falls).toBeGreaterThan(0);
      // The Sunpith changes hands.
      expect(carriers.size).toBeGreaterThan(1);
      carriers = new Set();
      const r = boutResult(sim.royaleMode!, sim);
      expect([...r.ranking].sort((a, c) => a - c)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
      for (let i = 1; i < r.ranking.length; i++) {
        expect(r.counts[r.ranking[i - 1]!]!).toBeGreaterThanOrEqual(r.counts[r.ranking[i]!]!);
      }
      expect(sim.royale!.winnerId).toBe(unitIds[r.ranking[0]!]);
      // The bots wrest it: it is carried most of the bout.
      const total = r.counts.reduce((a, c) => a + c, 0);
      expect(total).toBeGreaterThan(SEEDWREST.playS / 2);
      // One carrier a tick, and five seconds for each fall at most.
      expect(total).toBeLessThanOrEqual(SEEDWREST.playS + WREST_FELL_BONUS_S * falls + 1e-6);
    });
  }

  it('runs its Clamors and caches, and no Seedfall, Rising, camp, pad, mark, Burr, Last light or Upstart', () => {
    const { sim } = buildBout(firstBout(1));
    const mode = sim.royaleMode!;
    expect(mode.seedfallCalls).toHaveLength(0);
    expect(sim.map.camps).toEqual([]);
    expect(sim.map.rings ?? []).toEqual([]);
    for (const system of ['pads', 'burr', 'lastLight', 'marks', 'upstart', 'camps'] as const) {
      expect(mode.runs(system)).toBe(false);
    }
    expect(mode.runs('clamors')).toBe(true);
  });

  it('replays the bout it recorded, from the registry', () => {
    const args = firstBout(3);
    const record = boutReplay(args);
    expect(BOUT_KINDS).toContain(SEEDWREST);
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
