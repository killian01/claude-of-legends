// Last One Standing's round (docs/design/thornfray.md), on the real
// Wanderseed through the one construction (src/net/replay.ts buildBoutSim):
// a yard of 40 m around its region's heart, its three closings phases 3, 4
// and 5 and the light out at 104 s (phase 6); every seat at the kind's
// health; the outside burning 3 percent a second from the first tick, past
// a shield that comes back; eight house bots ending the round by its rule
// by 115 s; the places the order of the falls, a same-tick pair placed by
// the health it had the tick before; its clock a backstop that ranks those
// standing by health; and a replay that plays the round it recorded.

import { describe, expect, it } from 'vitest';
import { loadRoyaleReplay, royaleReplayPlayable } from '../src/net/replay';
import { BOUT_KINDS } from '../src/sim/content/bouts';
import { LAST_STANDING } from '../src/sim/content/bouts/last_standing';
import { BOUT_SEATS, FIRST_COUNTDOWN_S } from '../src/sim/content/bouts/match';
import type { BoutKind } from '../src/sim/content/bouts/types';
import { DARK_BURN } from '../src/sim/content/dusk';
import type { Vec3 } from '../src/sim/geo';
import { Rng } from '../src/sim/rng';
import { boutResult } from '../src/sim/royale/bouts/end';
import { boutPlan, yardOf } from '../src/sim/royale/bouts/plan';
import { DARK_PHASE, drawDusk, duskAt, insideCap } from '../src/sim/royale/dusk';
import { REGION_IDS } from '../src/sim/royale/layout';
import { royaleGround } from '../src/sim/royale/mode';
import { royaleLayoutOf } from '../src/sim/royale/planet_map';
import type { Sim, SimEvent } from '../src/sim/sim';
import { DT } from '../src/sim/types';
import { loadPlanet } from './royale_planet';
import {
  boutPicks,
  boutReplay,
  buildBout,
  farOut,
  firstRound,
  idle,
  land,
  playOut,
} from './thornfray_fixture';

const planet = loadPlanet();
const layout = royaleLayoutOf(planet.layout);
const ground = royaleGround(planet.ground());
// The countdown before a first round: the landing's sim time.
const LAND = FIRST_COUNTDOWN_S;

function champions(sim: Sim) {
  return [...sim.units.values()].filter((u) => u.kind === 'champion');
}

describe('the edge of Last One Standing', () => {
  it('stands its yard 40 m around the heart and closes it as phases 3, 4 and 5', () => {
    for (const region of REGION_IDS) {
      const yard = yardOf(layout, region, LAST_STANDING.yard.radius);
      const plan = boutPlan(LAST_STANDING, yard);
      for (let seed = 1; seed <= 10; seed++) {
        const s = drawDusk(new Rng(seed), layout, ground, LAND, plan.dusk);
        expect(s.caps[0]).toEqual({ center: yard.center, radius: 40 });
        expect(s.caps.map((c) => c.radius)).toEqual([40, 26, 14, 5]);
        const at = (t: number) => duskAt(s, LAND + t);
        // The calm: the yard lit, the outside burning 3 percent.
        expect(at(0)).toMatchObject({ phase: 0, burn: 0.03, now: s.caps[0] });
        expect(at(14.9).phase).toBe(0);
        // Phase 3 closes to 26 m from 15 to 30 s and holds to 45, at 7
        // percent.
        expect(at(15)).toMatchObject({ phase: 3, shrinking: true, burn: 0.07 });
        expect(at(30)).toMatchObject({ phase: 3, shrinking: false, burn: 0.07 });
        expect(at(30).now.radius).toBe(26);
        // Phase 4 to 14 m from 45 to 62, holds to 75, at 8 percent.
        expect(at(45)).toMatchObject({ phase: 4, shrinking: true, burn: 0.08 });
        expect(at(62).now.radius).toBe(14);
        expect(at(74.9).phase).toBe(4);
        // Phase 5 to 5 m from 75 to 92, holds to 104.
        expect(at(75)).toMatchObject({ phase: 5, shrinking: true, burn: 0.12 });
        expect(at(91.9).now.radius).toBeGreaterThan(5);
        expect(at(92)).toMatchObject({ phase: 5, shrinking: false, burn: 0.12 });
        expect(at(92).now.radius).toBe(5);
        expect(at(103.9).phase).toBe(5);
      }
    }
  });

  it('puts the light out at 104 s, phase 6, burning harder every 10 s', () => {
    const plan = boutPlan(LAST_STANDING, yardOf(layout, 'lakes', 40));
    expect(plan.dusk.lightOutS).toBe(104);
    const s = drawDusk(new Rng(4), layout, ground, LAND, plan.dusk);
    const dark = duskAt(s, LAND + 104);
    expect(dark.phase).toBe(DARK_PHASE);
    expect(dark.now.radius).toBe(0);
    expect(dark.phaseEndsAt).toBe(LAND + 104);
    expect(dark.burn).toBeCloseTo(DARK_BURN, 9);
    expect(duskAt(s, LAND + 114).burn).toBeCloseTo(2 * DARK_BURN, 9);

    // On the bout's own clock: every phase told on its tick.
    const { sim, unitIds } = buildBout({ kind: LAST_STANDING, region: 'lakes', seed: 4 });
    idle(sim, unitIds);
    land(sim);
    const told: { phase: number; at: number }[] = [];
    while (sim.time < LAND + 107) {
      const at = sim.time - LAND;
      // Kept alive: the light's times are the test, not the falls.
      for (const u of champions(sim)) u.hp = u.maxHp;
      for (const e of sim.tick()) if (e.type === 'royale_dusk') told.push({ phase: e.phase, at });
    }
    expect(told.map((t) => t.phase)).toEqual([3, 4, 5, DARK_PHASE]);
    // On the first tick at or past each time (the clock adds DT a tick).
    told.forEach((t, i) => {
      const want = [15, 45, 75, 104][i]!;
      expect(t.at).toBeGreaterThan(want - 1e-6);
      expect(t.at).toBeLessThan(want + DT + 1e-6);
    });
  });
});

describe('a seat of Last One Standing', () => {
  it("lands at 1.8 times the planet's health, full", () => {
    expect(LAST_STANDING.health).toBe(1.8);
    const { health: _health, ...plain } = LAST_STANDING;
    const seats = (kind: BoutKind) => {
      const { sim, unitIds } = buildBout({ kind, region: 'ruins', seed: 5 });
      return unitIds.map((id) => sim.units.get(id)!);
    };
    const planetHealth = seats(plain);
    seats(LAST_STANDING).forEach((u, i) => {
      expect(u.maxHp / planetHealth[i]!.maxHp).toBeCloseTo(1.8, 9);
      expect(u.hp).toBe(u.maxHp);
    });
  });
});

describe('the outside of the yard', () => {
  it('burns a champion left outside it 3 percent a second from the first tick', () => {
    const { sim, unitIds } = buildBout({ kind: LAST_STANDING, region: 'cliffs', seed: 6 });
    idle(sim, unitIds);
    land(sim);
    const yard = sim.royaleMode!.schedule.caps[0]!;
    const [out, inside] = [sim.units.get(unitIds[0]!)!, sim.units.get(unitIds[1]!)!];
    out.pos = farOut(sim);
    out.path = [];
    expect(insideCap(yard, out.pos as Vec3)).toBe(false);
    expect(insideCap(yard, inside.pos as Vec3)).toBe(true);
    // The burn the world deals it, a tick at a time.
    const burnOf = (events: readonly SimEvent[]) =>
      events
        .filter((e) => e.type === 'damage' && e.targetId === out.id && e.sourceId === 0)
        .reduce((sum, e) => sum + (e.type === 'damage' ? e.amount : 0), 0);
    const full = { out: out.hp, inside: inside.hp };
    let burned = burnOf(sim.tick());
    expect(burned).toBeCloseTo(out.maxHp * 0.03 * DT, 6);
    expect(full.out - out.hp).toBeCloseTo(out.maxHp * 0.03 * DT, 6);
    // A whole second of it (the champion's own regeneration aside).
    for (let i = 1; i < Math.round(1 / DT); i++) burned += burnOf(sim.tick());
    expect(burned).toBeCloseTo(out.maxHp * 0.03, 6);
    expect(inside.hp).toBe(full.inside);
  });

  it('burns a Korrath left outside it past his Shieldskin, down to his fall', () => {
    // Korrath's passive shields him after 4 s with no damage taken, and the
    // burn leaves that clock alone: absorbed, his shield came back every
    // tick and the burn never reached his health.
    const picks = boutPicks(1);
    picks[0] = { ...picks[0]!, championId: 'korrath' };
    const { sim, unitIds } = buildBout({ kind: LAST_STANDING, region: 'cliffs', seed: 6, picks });
    idle(sim, unitIds);
    land(sim);
    const korrath = sim.units.get(unitIds[0]!)!;
    expect(korrath.championId).toBe('korrath');
    korrath.pos = farOut(sim);
    korrath.path = [];
    const full = korrath.hp;
    // Five calm seconds: his shield is up, and the burn goes past it.
    for (let i = 0; i < Math.round(5 / DT); i++) sim.tick();
    expect(korrath.statuses.some((s) => s.kind === 'shield')).toBe(true);
    expect(full - korrath.hp).toBeGreaterThan(korrath.maxHp * 0.03 * 4);
    // Left there, he falls to it as anyone would, inside the bout's first
    // minute.
    while (!korrath.dead && sim.time < LAND + 60) sim.tick();
    expect(korrath.dead).toBe(true);
  });
});

describe('a round of Last One Standing', () => {
  for (const seed of [1, 2, 3]) {
    it(`ends by its rule by 115 s with eight house bots on seed ${seed}`, () => {
      const { sim, unitIds } = buildBout(firstRound(LAST_STANDING, seed));
      land(sim);
      const outs = new Map<number, number>();
      const b = sim.royale!.bout!;
      while (!b.ranking && sim.time < LAND + 200) {
        for (const e of sim.tick()) if (e.type === 'royale_out') outs.set(e.unitId, e.place);
      }
      // Decided by its rule, not its clock: one champion standing at most.
      expect(sim.time - LAND).toBeGreaterThan(40);
      expect(sim.time - LAND).toBeLessThanOrEqual(115);
      const standing = champions(sim).filter((u) => !u.dead);
      expect(standing.length).toBeLessThanOrEqual(1);
      playOut(sim);
      // Every seat ranked once, the winner first, every fallen seat at the
      // place One life told it.
      const r = boutResult(sim.royaleMode!, sim);
      expect([...r.ranking].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
      expect(sim.royale!.winnerId).toBe(unitIds[r.ranking[0]!]);
      for (const u of standing) expect(u.id).toBe(sim.royale!.winnerId);
      for (const [id, place] of outs)
        expect(r.ranking.indexOf(unitIds.indexOf(id)) + 1).toBe(place);
      expect(outs.size).toBeGreaterThanOrEqual(BOUT_SEATS - 1);
    });
  }

  it('places by the order of the falls, a same-tick pair by the health before', () => {
    const { sim, unitIds } = buildBout(firstRound(LAST_STANDING, 1));
    land(sim);
    // Seats 2 and 5 left outside the light with almost nothing: the burn
    // takes both on the next tick, seat 5 with more health before it.
    const [two, five] = [sim.units.get(unitIds[2]!)!, sim.units.get(unitIds[5]!)!];
    idle(sim, [two.id, five.id]);
    for (const u of [two, five]) {
      u.pos = farOut(sim);
      u.path = [];
    }
    two.hp = 0.2;
    five.hp = 0.4;
    const fell: SimEvent[] = sim.tick().filter((e) => e.type === 'death');
    expect(fell.map((e) => (e.type === 'death' ? e.unitId : 0)).sort()).toEqual(
      [two.id, five.id].sort(),
    );
    const b = sim.royale!.bout!;
    expect(b.counts[2]).toBe(0);
    expect(b.counts[5]).toBe(1);
    expect(b.fellHp[2]).toBeCloseTo(0.2, 9);
    expect(b.fellHp[5]).toBeCloseTo(0.4, 9);
    // The rest by the bots, every fall noted in its order, best first:
    // so far seat 5, then seat 2.
    const order: number[] = [5, 2];
    while (!b.ranking && sim.time < LAND + 200) {
      const tick = sim.tick().filter((e) => e.type === 'death');
      const seats = tick
        .map((e) => (e.type === 'death' ? unitIds.indexOf(e.unitId) : -1))
        .filter((s) => s >= 0)
        .sort((x, y) => b.fellHp[x]! - b.fellHp[y]! || y - x);
      // Worst first on a tick; the list is best first.
      for (const s of seats) order.unshift(s);
    }
    const r = boutResult(sim.royaleMode!, sim);
    const winner = r.ranking[0]!;
    const fallen = order.filter((s) => s !== winner);
    expect(r.ranking).toEqual([winner, ...fallen]);
    expect(r.ranking.slice(-2)).toEqual([5, 2]);
  });

  it('ends at its clock as a backstop, those standing ranked by health', () => {
    const { sim, unitIds } = buildBout({ kind: LAST_STANDING, region: 'ruins', seed: 8 });
    idle(sim, unitIds);
    land(sim);
    // Seat 6 falls on the tenth tick, seat 1 on the twentieth, each left
    // outside the light with almost nothing; the six left are kept standing.
    const falls = new Map([
      [10, sim.units.get(unitIds[6]!)!],
      [20, sim.units.get(unitIds[1]!)!],
    ]);
    for (let ticks = 1; !sim.royale!.bout!.ranking && sim.time < LAND + 200; ticks++) {
      for (const u of champions(sim)) if (!u.dead) u.hp = u.maxHp;
      const u = falls.get(ticks);
      if (u) {
        u.hp = 0.01;
        u.pos = farOut(sim);
        u.path = [];
      }
      sim.tick();
    }
    expect(sim.time - LAND).toBeCloseTo(LAST_STANDING.playS + DT, 6);
    const r = boutResult(sim.royaleMode!, sim);
    const standing = r.ranking.slice(0, 6);
    const health = (seat: number) => sim.units.get(unitIds[seat]!)!.hp;
    expect(standing).toEqual([0, 2, 3, 4, 5, 7].sort((a, c) => health(c) - health(a) || a - c));
    expect(r.ranking.slice(6)).toEqual([1, 6]);
  });

  it('replays the round it recorded, from the registry', () => {
    const args = firstRound(LAST_STANDING, 3);
    const record = boutReplay(args);
    expect(BOUT_KINDS).toContain(LAST_STANDING);
    expect(royaleReplayPlayable(record)).toBe(true);
    const live = buildBout(args);
    const again = loadRoyaleReplay(planet, record)!;
    const a = playOut(live.sim);
    const b = playOut(again.sim);
    expect(live.sim.royale!.stage).toBe('over');
    expect(b.checks).toEqual(a.checks);
    const summary = (sim: Sim) => {
      const r = boutResult(sim.royaleMode!, sim);
      return {
        checksum: sim.checksum(),
        ticks: sim.tickCount,
        counts: r.counts,
        ranking: r.ranking,
      };
    };
    expect(summary(again.sim)).toEqual(summary(live.sim));
  });
});
