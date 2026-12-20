// Respawn's Fevertide (CONTEXT.md; src/sim/royale/fevertide.ts): once a
// match, called ahead, every spell cast while it runs comes back in half
// its time, for people and bots alike; One life, the Thornfray and a match
// built with its switch off have none of it.

import { describe, expect, it } from 'vitest';
import { royaleSimOf } from '../server/royale_build';
import { buildRoyaleSnapshot } from '../server/royale_snapshot';
import { buildRoyaleSim } from '../src/net/replay';
import { SAPCHASE } from '../src/sim/content/bouts/sapchase';
import {
  FEVERTIDE_AT_S,
  FEVERTIDE_CALL_S,
  FEVERTIDE_COOLDOWN_SCALE,
  FEVERTIDE_LASTS_S,
  FEVERTIDE_MANA_BACK,
  FEVERTIDE_RELEASED,
} from '../src/sim/content/royale_events';
import { boutSeed, drawBouts } from '../src/sim/royale/bouts/ledger';
import {
  fevertideOn,
  fevertideStep,
  fevertideTimes,
  stepFevertide,
} from '../src/sim/royale/fevertide';
import type { RoyaleMode } from '../src/sim/royale/mode';
import type { RoyaleVariant } from '../src/sim/royale/types';
import { DROP_S } from '../src/sim/royale/types';
import type { Sim, SimEvent } from '../src/sim/sim';
import { DT } from '../src/sim/types';
import { landed, picks } from './royale_contract_fixture';
import { loadPlanet } from './royale_planet';
import { buildBout } from './thornfray_fixture';

// A landed match whose Fevertide is `left` seconds from its call, its
// switch set as asked (the landing moved back; the Dusk and the Seedfalls
// read it too, which these checks do not look at).
function nearCall(variant: RoyaleVariant, on: boolean, left: number) {
  const built = landed(variant);
  const mode = built.sim.royaleMode!;
  (mode as { fevertide: boolean }).fevertide = on;
  const r = built.sim.royale!;
  r.dropEndsAt = built.sim.time + left - (FEVERTIDE_AT_S - FEVERTIDE_CALL_S);
  return { ...built, mode };
}

function told(events: readonly SimEvent[]) {
  return events.filter((e) => e.type === 'royale_fevertide');
}

// Ticks until `until` (sim time), every event kept.
function runTo(sim: Sim, until: number): SimEvent[] {
  const out: SimEvent[] = [];
  while (sim.time < until - 1e-9) out.push(...sim.tick());
  return out;
}

function casts(events: readonly SimEvent[]): number {
  return events.filter((e) => e.type === 'cast').length;
}

describe('the Fevertide clock', () => {
  const clock = { variant: 'respawn' as const, stage: 'play' as const, dropEndsAt: 10 };

  it('is called ahead and runs its length once a match', () => {
    expect(FEVERTIDE_AT_S).toBe(150);
    expect(FEVERTIDE_CALL_S).toBe(20);
    expect(FEVERTIDE_LASTS_S).toBe(30);
    expect(FEVERTIDE_COOLDOWN_SCALE).toBe(0.5);
    expect(fevertideTimes(10)).toEqual({ calledAt: 140, from: 160, to: 190 });
    expect(fevertideOn(clock, 160 - DT)).toBe(false);
    expect(fevertideOn(clock, 160)).toBe(true);
    expect(fevertideOn(clock, 190 - DT)).toBe(true);
    expect(fevertideOn(clock, 190)).toBe(false);
  });

  it('tells each step on one tick only', () => {
    const steps: string[] = [];
    for (let t = 0; t < 300; t = Math.round((t + DT) * 1000) / 1000) {
      const s = fevertideStep(clock, t);
      if (s) steps.push(`${s}@${t}`);
    }
    expect(steps).toEqual(['called@140', 'begins@160', 'ends@190']);
  });

  it('is off in One life, in the drop and once the match is over', () => {
    expect(fevertideOn({ ...clock, variant: 'one_life' }, 170)).toBe(false);
    expect(fevertideOn({ ...clock, stage: 'drop' }, 170)).toBe(false);
    expect(fevertideOn({ ...clock, stage: 'over' }, 170)).toBe(false);
    expect(fevertideStep({ ...clock, variant: 'one_life' }, 140)).toBeNull();
  });
});

describe('the Fevertide in a match', () => {
  it('is released in Respawn, and a Thornfray bout has none of it', () => {
    expect(FEVERTIDE_RELEASED).toBe(true);
    expect(landed('respawn').sim.royaleMode!.fevertide).toBe(true);
    const region = drawBouts(1, [SAPCHASE])[0]!.region;
    const bout = buildBout({
      kind: SAPCHASE,
      matchSeed: 1,
      seed: boutSeed(1, 0),
      index: 0,
      region,
    });
    expect(bout.sim.royaleMode!.fevertide).toBe(false);
  });

  it("flags the real match's snapshots for the pill, and a match built without it not", () => {
    const flag = (on: boolean) => {
      const { sim } = nearCall('respawn', on, 1);
      const u = [...sim.units.values()].find((x) => x.kind === 'champion')!;
      const viewer = {
        unitId: u.id,
        team: u.team,
        known: new Set<number>(),
        seat: { ack: 0, ackAt: 0 },
      };
      const ctx = { seat: () => undefined, seats: 4, people: 4, caches: false };
      const msg = buildRoyaleSnapshot(royaleSimOf(sim), viewer, [], ctx);
      return msg.t === 'snap' ? msg.royale?.fv : 'none';
    };
    expect(flag(true)).toBe(1);
    expect(flag(false)).toBeUndefined();
  });

  it('tells every champion when it ends from its call to its end, and nothing before or after', () => {
    const { sim, mode } = nearCall('respawn', true, 1);
    const u = [...sim.units.values()].find((x) => x.kind === 'champion')!;
    const seen = () => mode.observe(sim, u).fevertide;
    const { calledAt, from, to } = fevertideTimes(sim.royale!.dropEndsAt);
    expect(seen()).toBeUndefined();
    runTo(sim, calledAt + 0.5);
    expect(seen()).toBe(to);
    runTo(sim, from + 1);
    expect(seen()).toBe(to);
    runTo(sim, to + 1);
    expect(seen()).toBeUndefined();
  });

  it('is called, begins and ends once, then stays quiet', () => {
    const { sim } = nearCall('respawn', true, 1);
    const r = sim.royale!;
    const events = runTo(sim, r.dropEndsAt + FEVERTIDE_AT_S + FEVERTIDE_LASTS_S + 2);
    const to = fevertideTimes(r.dropEndsAt).to;
    expect(told(events)).toEqual([
      { type: 'royale_fevertide', step: 'called', endsAt: to },
      { type: 'royale_fevertide', step: 'begins', endsAt: to },
      { type: 'royale_fevertide', step: 'ends', endsAt: to },
    ]);
  });

  it('halves the cooldown a cast sets and gives half its mana back, only while it runs', () => {
    const { sim, mode } = nearCall('respawn', true, 1);
    const r = sim.royale!;
    const u = [...sim.units.values()].find((x) => x.kind === 'champion')!;
    const cost = u.champion!.abilities.Q.manaCost;
    expect(cost).toBeGreaterThan(0);
    const castAt = (time: number) => {
      runTo(sim, time);
      u.cooldowns.Q = sim.time + 8;
      u.mana = 0;
      sim.pushEvent({ type: 'cast', unitId: u.id, key: 'Q' });
      stepFevertide(mode as RoyaleMode, sim);
      return { cd: u.cooldowns.Q! - sim.time, mana: u.mana };
    };
    const { from, to } = fevertideTimes(r.dropEndsAt);
    const before = castAt(from - 1);
    expect(before.cd).toBeCloseTo(8, 9);
    expect(before.mana).toBe(0);
    const during = castAt(from + 1);
    expect(during.cd).toBeCloseTo(8 * FEVERTIDE_COOLDOWN_SCALE, 9);
    expect(during.mana).toBeCloseTo(cost * FEVERTIDE_MANA_BACK, 9);
    const after = castAt(to + 1);
    expect(after.cd).toBeCloseTo(8, 9);
    expect(after.mana).toBe(0);
    // Never past the champion's mana.
    runTo(sim, from + 2);
    u.mana = u.maxMana;
    sim.pushEvent({ type: 'cast', unitId: u.id, key: 'Q' });
    stepFevertide(mode as RoyaleMode, sim);
    expect(u.mana).toBe(u.maxMana);
  });

  it('has the house bots cast more while it runs, by the same rule', () => {
    // Eight house bots, seeds 1 to 6 with the switch off and on: the same
    // match to the call, then a third more spells while it runs (150
    // against 202 when measured before the bots walked to it; a single
    // seed's fights can go either way).
    const window = (on: boolean, seed: number) => {
      const bots = picks(8).map((p) => ({ ...p, bot: 'royale' }));
      const { sim } = buildRoyaleSim(loadPlanet(), seed, bots, 'respawn');
      (sim.royaleMode as { fevertide: boolean }).fevertide = on;
      runTo(sim, DROP_S + 1);
      // The same match to the call, where the bots start walking to it.
      const { calledAt, from, to } = fevertideTimes(sim.royale!.dropEndsAt);
      runTo(sim, calledAt - DT);
      const before = sim.checksum();
      runTo(sim, from);
      return { before, casts: casts(runTo(sim, to)) };
    };
    let off = 0;
    let on = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const a = window(false, seed);
      const b = window(true, seed);
      expect(b.before).toBe(a.before);
      off += a.casts;
      on += b.casts;
    }
    expect(off).toBeGreaterThan(0);
    expect(on).toBeGreaterThan(off * 1.2);
  }, 120_000);

  it('gives nothing to a recast, which paid nothing', () => {
    const { sim, mode } = nearCall('respawn', true, 1);
    const u = [...sim.units.values()].find((x) => x.kind === 'champion')!;
    runTo(sim, fevertideTimes(sim.royale!.dropEndsAt).from + 1);
    u.cooldowns.Q = sim.time + 8;
    u.mana = 0;
    sim.pushEvent({ type: 'cast', unitId: u.id, key: 'Q', recast: true });
    stepFevertide(mode as RoyaleMode, sim);
    expect(u.cooldowns.Q! - sim.time).toBeCloseTo(8, 9);
    expect(u.mana).toBe(0);
  });

  it('tells nothing and halves nothing with its switch off', () => {
    const { sim, mode } = nearCall('respawn', false, 1);
    const r = sim.royale!;
    const events = runTo(sim, fevertideTimes(r.dropEndsAt).from + 1);
    expect(told(events)).toEqual([]);
    const u = [...sim.units.values()].find((x) => x.kind === 'champion')!;
    u.cooldowns.Q = sim.time + 8;
    sim.pushEvent({ type: 'cast', unitId: u.id, key: 'Q' });
    stepFevertide(mode as RoyaleMode, sim);
    expect(u.cooldowns.Q! - sim.time).toBeCloseTo(8, 9);
  });

  it('spares One life, switch or not', () => {
    const { sim } = nearCall('one_life', true, 1);
    const r = sim.royale!;
    const events = runTo(sim, r.dropEndsAt + FEVERTIDE_AT_S + 5);
    expect(told(events)).toEqual([]);
  });
});
