// How any bot plays a gate and meets one (docs/design/vorrund.md, "Bots"):
// when its bearer plants, lifts, opens and walks, on the plane and on the
// sphere, and that a bolt which would die on an enemy's gate is held.

import { describe, expect, it } from 'vitest';
import { LANER } from '../src/sim/content/bots/laner';
import { heading, offset } from '../src/sim/geo';
import { buildObservation } from '../src/sim/observe';
import { bearsGate, gateBack, gateCast, gatedOff } from '../src/sim/playbook/gate_play';
import type { ObsSelf, ObsUnit } from '../src/sim/policy';
import { Sim } from '../src/sim/sim';
import type { TeamId, Vec2 } from '../src/sim/types';
import { HOME } from './sphere_world';

const FLAT: Vec2 = { x: 75, z: 75 };

function self(at: Vec2, over: Partial<ObsSelf> = {}): ObsSelf {
  return {
    id: 1,
    ...at,
    championId: 'vorrund',
    hpFrac: 1,
    recalling: false,
    abilityReady: { Q: true, W: true, E: true, R: true },
    abilityRanks: { Q: 1, W: 1, E: 1, R: 1 },
    ...over,
  } as unknown as ObsSelf;
}

const unit = (id: number, at: Vec2, over: Partial<ObsUnit> = {}): ObsUnit =>
  ({
    id,
    kind: 'champion',
    championId: 'sylra',
    friendly: false,
    hpFrac: 1,
    radius: 0.6,
    ...at,
    ...over,
  }) as unknown as ObsUnit;

const gate = (at: Vec2, facing: Vec2, friendly = true): ObsUnit =>
  unit(9, at, { kind: 'gate', championId: undefined, friendly, ownerId: friendly ? 1 : 2, facing });

for (const [ground, me] of [
  ['plane', FLAT],
  ['sphere', HOME],
] as const) {
  const way = heading(me, 0.6);
  const to = (m: number): Vec2 => offset(me, way, m);
  const only = (...keys: string[]) =>
    Object.fromEntries(['Q', 'W', 'E', 'R'].map((k) => [k, keys.includes(k)])) as never;

  describe(`the bearer on the ${ground}`, () => {
    it('plants between itself and a shooter once hurt, not against a brawler', () => {
      const hurt = self(me, { hpFrac: 0.6 });
      expect(gateCast(me, hurt, [unit(2, to(7))])?.key).toBe('W');
      expect(gateCast(me, self(me), [unit(2, to(7))])?.key).not.toBe('W');
      expect(gateCast(me, self(me), [unit(2, to(7)), unit(3, to(8))])?.key).toBe('W');
      const brawler = unit(2, to(7), { championId: 'dain' });
      expect(gateCast(me, hurt, [brawler])?.key).not.toBe('W');
    });

    it('takes it back once nobody is near, and keeps it while somebody is', () => {
      const s = self(me, { abilityReady: only('W') });
      expect(gateCast(me, s, [gate(to(2), way)])?.key).toBe('W');
      expect(gateCast(me, s, [gate(to(2), way), unit(2, to(9))])).toBeNull();
    });

    it('opens it on two, or on one it can finish', () => {
      const s = self(me, { abilityReady: only('R') });
      expect(gateCast(me, s, [unit(2, to(4))])).toBeNull();
      expect(gateCast(me, s, [unit(2, to(4), { hpFrac: 0.3 })])?.key).toBe('R');
      expect(gateCast(me, s, [unit(2, to(4)), unit(3, to(5))])?.key).toBe('R');
      // One before it and one behind are not two.
      expect(gateCast(me, s, [unit(2, to(4)), unit(3, to(-5))])).toBeNull();
    });

    it('walks at a foe a few steps off, and charges home when it is hurt', () => {
      const s = self(me, { abilityReady: only('E') });
      expect(gateCast(me, s, [unit(2, to(4))])?.key).toBe('E');
      const low = self(me, { abilityReady: only('E'), hpFrac: 0.2 });
      expect(gateCast(me, low, [unit(2, to(4))])).toBeNull();
      expect(gateCast(me, low, [unit(2, to(3)), gate(to(-6), way)])?.key).toBe('E');
    });
  });

  it(`reads an enemy's gate between it and its target on the ${ground}`, () => {
    const obs = (g: ObsUnit) => ({ self: self(me), units: [g] }) as never;
    expect(gatedOff(obs(gate(to(3), way, false)), unit(2, to(6)))).toBe(true);
    expect(gatedOff(obs(gate(to(3), way, true)), unit(2, to(6)))).toBe(false);
    expect(gatedOff(obs(gate(to(8), way, false)), unit(2, to(6)))).toBe(false);
  });
}

describe('through the sim', () => {
  it('shows a gate, its bearer and its way in the observation', () => {
    const sim = new Sim(5);
    const v = sim.addChampion(0 as TeamId, FLAT, 'vorrund');
    v.abilityRanks.W = 1;
    expect(sim.castAbility(v.id, 'W', { x: 78, z: 75 })).toBe(true);
    for (let i = 0; i < 40; i++) sim.tick();
    v.mana = 0;
    const obs = buildObservation(sim, v.id)!;
    const row = obs.units.find((u) => u.kind === 'gate');
    expect(row).toMatchObject({ ownerId: v.id, friendly: true, facing: { x: 1, z: 0 } });
    // It comes back to hand for no mana.
    expect(obs.self.abilityReady.W).toBe(true);
    expect(bearsGate('vorrund')).toBe(true);
    expect(bearsGate('korrath')).toBe(false);
  });

  it('plants, takes back and fights a shooter in a match of its own', () => {
    const sim = new Sim(11);
    const v = sim.addChampion(0 as TeamId, FLAT, 'vorrund');
    const foe = sim.addChampion(1 as TeamId, { x: 83, z: 75 }, 'vesk');
    for (const u of [v, foe]) {
      sim.setLevel(u.id, 6);
      u.abilityRanks = { Q: 2, W: 1, E: 2, R: 1 };
      sim.attachPlaybook(u.id, LANER.playbook!);
    }
    v.hp = v.maxHp * 0.75;
    let planted = false;
    let lifted = false;
    for (let i = 0; i < 1200; i++) {
      const taken = sim
        .tick()
        .some((e) => e.type === 'cast' && e.unitId === v.id && e.key === 'W' && e.recast);
      const stands = [...sim.units.values()].some((u) => u.kind === 'gate');
      if (taken) lifted = true;
      planted ||= stands;
    }
    expect(planted).toBe(true);
    expect(lifted).toBe(true);
    expect(foe.hp < foe.maxHp || foe.deaths > 0).toBe(true);
  });

  it('takes it back with nobody near, and walks its door onto no tower', () => {
    const sim = new Sim(5);
    const me = sim.addChampion(0 as TeamId, FLAT, 'vorrund');
    sim.setLevel(me.id, 6);
    me.abilityRanks = { Q: 0, W: 1, E: 1, R: 0 };
    me.decisionTokens = 2;
    expect(sim.castAbility(me.id, 'W', { x: 78, z: 75 })).toBe(true);
    for (let i = 0; i < 120; i++) sim.tick();
    const obs = buildObservation(sim, me.id)!;
    expect(gateBack(obs.self, obs.self, obs.units)?.key).toBe('W');
    sim.addChampion(1 as TeamId, { x: 80, z: 75 }, 'vesk');
    sim.tick();
    const seen = buildObservation(sim, me.id)!;
    expect(gateBack(seen.self, seen.self, seen.units)).toBeNull();
    const bare = seen.units.filter((u) => u.kind !== 'gate');
    const self = { ...seen.self, abilityReady: { Q: false, W: false, E: true, R: false } };
    expect(gateCast(self, self, bare)?.key).toBe('E');
    expect(gateCast(self, self, bare, () => true)).toBeNull();
  });
});
