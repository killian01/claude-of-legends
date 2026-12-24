// The Tower aim (CONTEXT.md; src/sim/tower_aim.ts): a tower that turns on a
// champion holds its first shot for AIM_S and says so; the dive is answered
// at once; stepping in and out buys one warning only; a person and a bot
// are warned alike, and the warning reaches the client.

import { describe, expect, it } from 'vitest';
import { Match } from '../server/match';
import { starOrchard } from '../server/star_orchard';
import { aimsFrom } from '../src/game/attack_notes';
import { orchardSim } from '../src/net/replay';
import { aimLevel, aimPulse } from '../src/render/tower_reach';
import { attackWindupSeconds } from '../src/sim/combat/auto_attack';
import type { Sim, SimEvent } from '../src/sim/sim';
import { AIM_MEMORY_S, AIM_S } from '../src/sim/tower_aim';
import type { Unit } from '../src/sim/unit';

const orchard = starOrchard();

// A champion of team 0 four units from the enemy's outer mid tower, in its
// reach, holding still.
function scene(): { sim: Sim; tower: Unit; me: Unit; home: { x: number; z: number } } {
  const sim = orchardSim(orchard, 5);
  const me = sim.addChampion(0, undefined, 'fenn');
  const home = { ...me.pos };
  const at = orchard.map.towers.find((t) => t.team === 1 && t.lane === 'mid' && t.tier === 1)!;
  const tower = [...sim.units.values()].find(
    (u) => u.kind === 'tower' && Math.hypot(u.pos.x - at.x, u.pos.z - at.z) < 0.1,
  )!;
  me.maxHp = 1e6;
  me.hp = 1e6;
  sim.orderStop(me.id);
  return { sim, tower, me, home };
}

const near = (tower: Unit) => ({ x: tower.pos.x - 3, z: tower.pos.z - 3 });

// Steps until the tower's swing at `target`, or `max` seconds; every event.
function untilShot(sim: Sim, tower: Unit, target: Unit, max = 5): { at: number; seen: SimEvent[] } {
  const seen: SimEvent[] = [];
  const from = sim.time;
  while (sim.time - from < max) {
    const events = sim.tick();
    seen.push(...events);
    if (
      events.some((e) => e.type === 'attack' && e.unitId === tower.id && e.targetId === target.id)
    )
      return { at: sim.time - from, seen };
  }
  return { at: Number.POSITIVE_INFINITY, seen };
}

describe('the Tower aim', () => {
  it('holds the first shot at a champion for the aim, and tells it once', () => {
    const { sim, tower, me } = scene();
    me.pos = near(tower);
    const { at, seen } = untilShot(sim, tower, me);
    expect(at).toBeGreaterThanOrEqual(AIM_S - 0.051);
    expect(at).toBeLessThan(AIM_S + 0.2);
    expect(aimsFrom(seen)).toEqual([{ unitId: tower.id, targetId: me.id }]);
    // The next shots keep the tower's own cadence, with no second warning.
    const next = untilShot(sim, tower, me);
    expect(next.at).toBeCloseTo(1 / tower.stats.attackSpeed, 0);
    expect(aimsFrom(next.seen)).toEqual([]);
  });

  it('warns a bot as it warns a person', () => {
    const { sim, tower, me } = scene();
    sim.attachPolicy(me.id, () => ({ kind: 'stop' }));
    me.pos = near(tower);
    expect(untilShot(sim, tower, me).at).toBeGreaterThanOrEqual(AIM_S - 0.051);
  });

  it('lets a level 1 champion that turns back within a second walk out alive', () => {
    const { sim, tower, me, home } = scene();
    me.maxHp = 560;
    me.hp = 560;
    sim.orderMove(me.id, tower.pos.x, tower.pos.z);
    let told = -1;
    while (sim.time < 60 && told < 0) {
      if (aimsFrom(sim.tick()).some((a) => a.targetId === me.id)) told = sim.time;
    }
    expect(told).toBeGreaterThan(0);
    while (sim.time < told + 0.9) sim.tick();
    sim.orderMove(me.id, home.x, home.z);
    while (sim.time < told + 5) sim.tick();
    expect(me.dead).toBe(false);
    expect(me.hp / me.maxHp).toBeGreaterThan(0.6);
  });

  it('is not given again to a champion that steps out and straight back in', () => {
    const { sim, tower, me, home } = scene();
    me.pos = near(tower);
    while (sim.time < 1) sim.tick();
    me.pos = { ...home };
    while (sim.time < 2) sim.tick();
    expect(tower.attackTargetId).not.toBe(me.id);
    me.pos = near(tower);
    expect(untilShot(sim, tower, me).at).toBeLessThan(0.2);
    // Away for longer than the tower remembers, it is warned afresh.
    me.pos = { ...home };
    const left = sim.time;
    while (sim.time < left + AIM_MEMORY_S + 1) sim.tick();
    // Past the first wave's arrival a minion could take the tower's eye.
    for (const u of sim.units.values()) if (u.kind === 'minion') u.dead = true;
    me.pos = near(tower);
    expect(untilShot(sim, tower, me).at).toBeGreaterThanOrEqual(AIM_S - 0.051);
  });

  it('gives no warning to a champion that strikes another under the tower', () => {
    const { sim, tower, me } = scene();
    const foe = sim.addChampion(1, undefined, 'dain');
    foe.maxHp = 1e6;
    foe.hp = 1e6;
    sim.orderStop(foe.id);
    me.pos = near(tower);
    foe.pos = { x: me.pos.x + 1, z: me.pos.z };
    sim.orderAttack(me.id, foe.id);
    let hitAt = -1;
    while (sim.time < 3 && hitAt < 0) {
      sim.tick();
      if (foe.hp < foe.maxHp) hitAt = sim.time;
    }
    expect(hitAt).toBeGreaterThan(0);
    expect(hitAt).toBeLessThan(AIM_S);
    expect(untilShot(sim, tower, me).at).toBeLessThan(0.2);
  });

  it('never holds a shot at a minion', () => {
    const { sim, tower } = scene();
    const waves = () => [...sim.units.values()].filter((u) => u.kind === 'minion' && u.team === 0);
    while (sim.time < 60 && waves().length === 0) sim.tick();
    const minion = waves()[0]!;
    minion.pos = near(tower);
    const { at, seen } = untilShot(sim, tower, minion);
    expect(at).toBeLessThan(0.2);
    expect(aimsFrom(seen)).toEqual([]);
  });

  it('reaches the client of whoever sees the tower', () => {
    const match = new Match(11, [
      { clientId: 1, name: 'alice', team: 0, championId: 'korrath', sigils: ['riftstep', 'mend'] },
      { clientId: 2, name: 'bob', team: 1, championId: 'fenn', sigils: ['zephyr', 'sear'] },
    ]);
    const me = match.sim.units.get(match.players.get(1)!.unitId)!;
    const tower = [...match.sim.units.values()].find((u) => u.kind === 'tower' && u.team === 1)!;
    me.pos = { x: tower.pos.x + 4, z: tower.pos.z };
    let told: ReturnType<typeof aimsFrom> = [];
    for (let i = 0; i < 10 && told.length === 0; i++) {
      match.tick();
      const snap = match.buildSnapshotFor(1);
      if (snap?.t === 'snap') told = aimsFrom(snap.events);
    }
    expect(told).toEqual([{ unitId: tower.id, targetId: me.id }]);
  });
});

describe('the warning on the ground', () => {
  it('runs for the aim while the champion stands in the reach, and no longer', () => {
    expect(aimLevel(null, 1)).toBe(0);
    expect(aimLevel(0, 1)).toBeGreaterThan(0);
    expect(aimLevel(AIM_S * 500, 1)).toBeCloseTo(0.5);
    expect(aimLevel(AIM_S * 1000, 1)).toBe(0);
    // It stepped out in time.
    expect(aimLevel(AIM_S * 500, 0.9)).toBe(0);
    // The swing still ahead of the aim's end stays inside its last beat.
    expect(attackWindupSeconds(0.83, false)).toBeLessThan(AIM_S / 3);
  });

  it('beats between its floor and full', () => {
    expect(aimPulse(0)).toBe(0);
    for (let i = 1; i <= 100; i++) {
      expect(aimPulse(i / 100)).toBeGreaterThanOrEqual(0.349);
      expect(aimPulse(i / 100)).toBeLessThanOrEqual(1);
    }
  });
});
