// The Boughs that bend the planet's rules (docs/design/planet-boughs.md):
// Quakestep on a launch pad's landing, Dusksap under the Dusk's burn,
// Giantfell on the big creatures and the Warden; when each is drawn, and
// what the house bot takes.

import { describe, expect, it } from 'vitest';
import { addStatus, isAirborne } from '../src/sim/combat/status';
import {
  DUSKSAP_BURN,
  duskBurnOf,
  GIANTFELL_BONUS,
  GRAFTS,
  type GraftOfferCtx,
  QUAKESTEP_AIRBORNE_S,
  QUAKESTEP_REACH_M,
  QUAKESTEP_SHARE,
  quakestepLanding,
} from '../src/sim/content/grafts';
import type { Vec3 } from '../src/sim/geo';
import { applyItemDamageModifiers } from '../src/sim/passives';
import type { Observation } from '../src/sim/policy';
import { Rng } from '../src/sim/rng';
import { graftPick } from '../src/sim/royale/bot/graft_pick';
import { duskAt, insideCap } from '../src/sim/royale/dusk';
import { drawCards, offerCtx } from '../src/sim/royale/grafts';
import { along, randomHeading } from '../src/sim/royale/layout';
import { PAD_FLIGHT_S } from '../src/sim/royale/types';
import { Sim, type SimEvent } from '../src/sim/sim';
import type { CombatCtx } from '../src/sim/sim_context';
import { DT } from '../src/sim/types';
import type { Unit } from '../src/sim/unit';
import { impactShake, PAD_SLAM_SHAKE_SHARE, padSlamShake } from '../src/ui/royale_moments';
import { landed } from './royale_contract_fixture';

const CTX: GraftOfferCtx = { variant: 'respawn', phase: 0, alive: 50 };
const NEW = ['quakestep', 'dusksap', 'giantfell'];

function ctxOf(sim: Sim): CombatCtx {
  return (sim as unknown as { ctx(): CombatCtx }).ctx();
}

function duo() {
  const sim = new Sim(5);
  const u = sim.addChampion(0, { x: 75, z: 75 }, 'dain');
  const v = sim.addChampion(1, { x: 77, z: 75 }, 'vesk');
  return { sim, u, v, ctx: ctxOf(sim) };
}

function run(sim: Sim, seconds: number): SimEvent[] {
  const out: SimEvent[] = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) out.push(...sim.tick());
  return out;
}

describe('the three Boughs as cards', () => {
  it('are Boughs with a short line, one for each role', () => {
    for (const id of NEW) {
      expect(GRAFTS[id]!.grade).toBe('bough');
      expect(GRAFTS[id]!.text.length).toBeLessThanOrEqual(46);
    }
    expect(NEW.map((id) => GRAFTS[id]!.roles[0])).toEqual(['shell', 'magic', 'damage']);
  });

  it('draws Quakestep only where pads stand and Giantfell only where a creature rises', () => {
    const rng = new Rng(9);
    const seen = new Set<string>();
    for (let i = 0; i < 400; i++) {
      for (const id of drawCards(rng, 'dain', 'bough', [], [], CTX)) seen.add(id);
      const bare = drawCards(rng, 'dain', 'bough', [], [], { ...CTX, pads: false, risings: false });
      expect(bare).not.toContain('quakestep');
      expect(bare).not.toContain('giantfell');
    }
    for (const id of NEW) expect(seen.has(id)).toBe(true);
  });

  it('are drawn by what the match stands: pads and Risings in Respawn, none without', () => {
    const { sim } = landed('respawn');
    const mode = sim.royaleMode!;
    expect(offerCtx(mode, sim)).toMatchObject({ pads: true, risings: true });
    mode.state.pads = [];
    (mode as unknown as { risingAt(): number }).risingAt = () => Number.POSITIVE_INFINITY;
    const bare = offerCtx(mode, sim);
    expect(bare).toMatchObject({ pads: false, risings: false });
    const rng = new Rng(4);
    for (let i = 0; i < 200; i++) {
      const cards = drawCards(rng, 'dain', 'bough', [], [], bare);
      expect(cards).not.toContain('quakestep');
      expect(cards).not.toContain('giantfell');
    }
  });
});

describe('Quakestep', () => {
  it('strikes and throws up every enemy champion in reach, nobody without the Graft', () => {
    const { sim, u, v, ctx } = duo();
    expect(quakestepLanding(ctx, u)).toBeNull();
    expect(isAirborne(v, sim.time)).toBe(false);
    u.grafts = ['quakestep'];
    const hp = v.hp;
    expect(quakestepLanding(ctx, u)).toEqual([v.id]);
    expect(v.hp).toBeLessThan(hp);
    expect(hp - v.hp).toBeLessThanOrEqual(u.maxHp * QUAKESTEP_SHARE + 1e-9);
    expect(isAirborne(v, sim.time + QUAKESTEP_AIRBORNE_S - DT)).toBe(true);
    expect(isAirborne(v, sim.time + QUAKESTEP_AIRBORNE_S + DT)).toBe(false);
  });

  it('spares an untargetable enemy and one past its reach', () => {
    const { sim, u, v, ctx } = duo();
    u.grafts = ['quakestep'];
    addStatus(v, { kind: 'untargetable', until: sim.time + 1 });
    expect(quakestepLanding(ctx, u)).toEqual([]);
    const { u: a, v: b, ctx: c } = duo();
    a.grafts = ['quakestep'];
    b.pos = { x: a.pos.x + QUAKESTEP_REACH_M + 0.1, z: a.pos.z };
    expect(quakestepLanding(c, a)).toEqual([]);
  });

  it("lands from a launch pad on whoever waits at the pad's point, told as a pad slam", () => {
    const { sim, unitIds } = landed('respawn');
    const u = sim.units.get(unitIds[0]!)!;
    const foe = sim.units.get(unitIds[1]!)!;
    const other = sim.units.get(unitIds[2]!)!;
    const pad = sim.royale!.pads[0]!;
    const R = sim.royaleMode!.layout.radius;
    u.grafts = ['quakestep'];
    u.pos = { ...pad.at };
    u.path = [];
    foe.pos = along(pad.to, randomHeading(new Rng(2), pad.to), 1.5, R);
    foe.path = [];
    other.pos = along(pad.to, randomHeading(new Rng(3), pad.to), 30, R);
    other.path = [];
    const hp = foe.hp;
    const events = run(sim, PAD_FLIGHT_S + 0.3);
    const slams = events.filter((e) => e.type === 'royale_pad_slam');
    expect(slams).toEqual([
      { type: 'royale_pad_slam', unitId: u.id, at: expect.anything(), hit: [foe.id] },
    ]);
    expect(foe.hp).toBeLessThan(hp);
    const at = (slams[0] as { at: Vec3 }).at;
    expect(at.x).toBeCloseTo(pad.to.x, 6);
    expect(at.z).toBeCloseTo(pad.to.z, 6);
  });

  it('strikes nobody when the lander falls on its landing tick', () => {
    const { sim, unitIds } = landed('respawn');
    const mode = sim.royaleMode!;
    const u = sim.units.get(unitIds[0]!)!;
    const foe = sim.units.get(unitIds[1]!)!;
    const pad = sim.royale!.pads[0]!;
    const R = mode.layout.radius;
    u.grafts = ['quakestep'];
    u.pos = { ...pad.at };
    u.path = [];
    run(sim, 0.2);
    expect(mode.isFlying(u.id)).toBe(true);
    foe.pos = along(pad.to, randomHeading(new Rng(2), pad.to), 1.5, R);
    foe.path = [];
    while (mode.isFlying(u.id)) {
      const ctx = ctxOf(sim);
      const f = (mode as unknown as { flights: Map<number, { endAt: number }> }).flights.get(u.id)!;
      if (ctx.time + 1e-9 >= f.endAt) {
        ctx.dead.add(u.id);
        const hp = foe.hp;
        mode.stepPads(sim, ctx);
        expect(foe.hp).toBe(hp);
        expect(isAirborne(foe, ctx.time)).toBe(false);
        return;
      }
      sim.tick();
    }
    throw new Error('the flight never reached its last tick');
  });

  it('strikes from where each flier stands this tick when two land at once', () => {
    const { sim, unitIds } = landed('respawn');
    const pad = sim.royale!.pads[0]!;
    const a = sim.units.get(unitIds[0]!)!;
    const b = sim.units.get(unitIds[1]!)!;
    a.grafts = ['quakestep'];
    for (const u of [a, b]) {
      u.pos = { ...pad.at };
      u.path = [];
    }
    const events = run(sim, PAD_FLIGHT_S + 0.3);
    // Both rode the same pad and landed on the same point on the same
    // tick: the Quakestep holder strikes the other wherever the map listed
    // their flights.
    expect(events.filter((e) => e.type === 'royale_pad')).toHaveLength(2);
    const slams = events.filter((e) => e.type === 'royale_pad_slam') as { hit: number[] }[];
    expect(slams).toHaveLength(1);
    expect(slams[0]!.hit).toEqual([b.id]);
  });

  it('lands quietly without the Graft', () => {
    const { sim, unitIds } = landed('respawn');
    const u = sim.units.get(unitIds[0]!)!;
    const pad = sim.royale!.pads[0]!;
    u.pos = { ...pad.at };
    u.path = [];
    const events = run(sim, PAD_FLIGHT_S + 0.3);
    expect(events.filter((e) => e.type === 'royale_pad')).toHaveLength(1);
    expect(events.filter((e) => e.type === 'royale_pad_slam')).toEqual([]);
  });
});

describe('Dusksap', () => {
  it('halves the Dusk burn of its holder alone', () => {
    expect(duskBurnOf({ grafts: [] })).toBe(1);
    expect(duskBurnOf({ grafts: ['dusksap'] })).toBe(DUSKSAP_BURN);
    const { sim, unitIds } = landed('respawn');
    const mode = sim.royaleMode!;
    const antipode = (c: Vec3): Vec3 => ({ x: -c.x, y: -c.y, z: -c.z });
    let t = sim.time;
    for (; t < 900; t += 1) {
      const d = duskAt(mode.schedule, t);
      if (d.burn > 0 && !insideCap(d.now, antipode(d.now.center))) break;
    }
    const away = antipode(duskAt(mode.schedule, t).now.center);
    expect(insideCap(duskAt(mode.schedule, t).now, away)).toBe(false);
    const a = sim.units.get(unitIds[0]!)!;
    const b = sim.units.get(unitIds[1]!)!;
    for (const u of [a, b] as Unit[]) {
      u.pos = { ...away };
      u.statuses = [];
      u.hp = u.maxHp;
    }
    b.grafts = ['dusksap'];
    mode.stepDusk({ ...ctxOf(sim), time: t }, sim);
    const lostA = (a.maxHp - a.hp) / a.maxHp;
    const lostB = (b.maxHp - b.hp) / b.maxHp;
    expect(lostA).toBeGreaterThan(0);
    expect(lostB).toBeCloseTo(lostA * DUSKSAP_BURN, 9);
  });
});

describe('Giantfell', () => {
  it('adds a quarter on a big creature and the Warden, nothing on a champion or a camp', () => {
    const { u, v, ctx } = duo();
    u.grafts = ['giantfell'];
    expect(applyItemDamageModifiers(ctx, u, v, 100, 'physical', 'attack')).toBe(100);
    for (const kind of ['creature', 'warden'] as const) {
      const big = { ...v, kind } as Unit;
      expect(applyItemDamageModifiers(ctx, u, big, 100, 'physical', 'attack')).toBeCloseTo(
        100 * (1 + GIANTFELL_BONUS),
        9,
      );
    }
    const camp = { ...v, kind: 'camp' } as Unit;
    expect(applyItemDamageModifiers(ctx, u, camp, 100, 'magic', 'ability')).toBe(100);
  });
});

describe('the bot', () => {
  function obsWith(championId: string): Observation {
    return {
      self: { championId, hp: 100, maxHp: 100 },
      royale: { offer: { grade: 'bough', cards: NEW, offeredAt: 20 } },
    } as unknown as Observation;
  }

  it('takes the new Bough of its role', () => {
    expect(graftPick(obsWith('dain'))).toEqual({ kind: 'graft', pick: 0 });
    expect(graftPick(obsWith('vesk'))).toEqual({ kind: 'graft', pick: 2 });
  });
});

describe('the landing as seen', () => {
  it('shakes the camera by half a seed at the same distance', () => {
    for (const d of [0, 3, 10, 30, 60]) {
      expect(padSlamShake(d)).toBeCloseTo(impactShake(d) * PAD_SLAM_SHAKE_SHARE, 9);
    }
    expect(padSlamShake(0)).toBeGreaterThan(0);
  });
});
