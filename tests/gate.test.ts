// Vorrund's gate (docs/design/vorrund.md, ADR 0039), through the Sim: who
// it stops and who it lets by, what a shot does to it, how it comes back to
// hand, that it can never close a passage, and the four keys on it. On the
// plane and on the planet's sphere.

import { describe, expect, it } from 'vitest';
import { dealDamage } from '../src/sim/combat/damage';
import { applyEffects } from '../src/sim/combat/effects';
import { CHAMPIONS, UNRELEASED_CHAMPIONS } from '../src/sim/content/champions';
import { GATE } from '../src/sim/content/gate';
import { plantedGate, plantGate } from '../src/sim/gate';
import { delta, dist, dot, heading, offset, turnLeft } from '../src/sim/geo';
import { Sim } from '../src/sim/sim';
import type { CombatCtx } from '../src/sim/sim_context';
import type { AbilityKey, TeamId, Vec2 } from '../src/sim/types';
import { createMinion, type Unit } from '../src/sim/unit';
import { HOME, offGround, planetSim } from './sphere_world';

const C: Vec2 = { x: 75, z: 75 };
const at = (dx: number, dz: number): Vec2 => ({ x: C.x + dx, z: C.z + dz });
const ctxOf = (sim: Sim): CombatCtx => (sim as unknown as { ctx(): CombatCtx }).ctx();

function seconds(sim: Sim, s: number): void {
  for (let i = 0; i < Math.round(s * 20); i++) sim.tick();
}

function arena(level = 6): { sim: Sim; v: Unit } {
  const sim = new Sim(7);
  const v = sim.addChampion(0 as TeamId, C, 'vorrund');
  ready(sim, v, level);
  return { sim, v };
}

function ready(sim: Sim, u: Unit, level = 6): void {
  sim.setLevel(u.id, level);
  u.abilityRanks = { Q: 1, W: 1, E: 1, R: 1 };
  u.mana = u.maxMana;
}

function foe(sim: Sim, pos: Vec2, id = 'korrath'): Unit {
  const f = sim.addChampion(1 as TeamId, pos, id);
  ready(sim, f);
  return f;
}

// Presses a key and lets its windup run out.
function press(sim: Sim, u: Unit, key: AbilityKey, aim: Vec2): boolean {
  u.decisionTokens = 2;
  const ok = sim.castAbility(u.id, key, aim);
  seconds(sim, 0.5);
  return ok;
}

// The gate planted 3 m east, across the way.
function planted(level = 6): { sim: Sim; v: Unit; g: Unit } {
  const { sim, v } = arena(level);
  expect(press(sim, v, 'W', at(3, 0))).toBe(true);
  const g = plantedGate(ctxOf(sim), v)!;
  expect(g).not.toBeNull();
  return { sim, v, g };
}

describe('nothing gets past the door by another way', () => {
  it('stops a push and a pull of any length at its face, and lets a blink over', () => {
    for (const spec of [
      { kind: 'knockback', distance: 5 },
      { kind: 'pull', distance: 6 },
    ] as const) {
      const { sim, g } = planted();
      const f = foe(sim, at(4.2, 0));
      const ally = sim.addChampion(0 as TeamId, at(spec.kind === 'pull' ? -3 : 7, 0), 'korrath');
      applyEffects(ctxOf(sim), ally.id, { ad: 0, ap: 0, rank: 1 } as never, f, [spec]);
      expect(f.pos.x).toBeGreaterThan(g.pos.x);
      sim.tick();
      expect(f.pos.x).toBeGreaterThan(g.pos.x);
    }
    const { sim } = planted();
    const f = foe(sim, at(5, 0));
    f.pos = at(0.5, 0);
    sim.tick();
    expect(f.pos.x).toBeLessThan(C.x + 1);
  });

  it('drops the foe he carries at his own gate', () => {
    const { sim, v } = arena();
    const f = foe(sim, at(2, 0));
    v.decisionTokens = 3;
    expect(sim.castAbility(v.id, 'E', at(7, 0))).toBe(true);
    for (let i = 0; i < 12 && dist(f.pos, at(2, 0)) < 0.3; i++) sim.tick();
    v.decisionTokens = 3;
    plantGate(ctxOf(sim), v, at(5.6, 0));
    const g = plantedGate(ctxOf(sim), v)!;
    for (let i = 0; i < 40; i++) {
      sim.tick();
      expect(f.pos.x).toBeLessThan(g.pos.x);
    }
  });

  it('takes the shot meant for somebody pressed against its other side', () => {
    for (const behind of [0.5, 0.9]) {
      const { sim, v, g } = planted();
      v.pos = at(3 - behind, 0);
      const f = foe(sim, at(7, 0), 'sylra');
      const hp = v.hp;
      expect(press(sim, f, 'Q', at(0, 0))).toBe(true);
      const bolt = g.hp;
      expect(bolt).toBeLessThan(g.maxHp);
      sim.orderAttack(f.id, v.id);
      seconds(sim, 1.5);
      expect(g.hp).toBeLessThan(bolt);
      expect(v.hp).toBeGreaterThanOrEqual(hp);
    }
  });

  it('slides a foe along it where a wall gives less than its width', () => {
    const { sim } = planted();
    const real = sim.ground.isWalkableAt.bind(sim.ground);
    sim.ground.isWalkableAt = (p) => (p.x > C.x + 3.45 && p.x < C.x + 4.5 ? false : real(p));
    const f = foe(sim, at(3.3, 0));
    f.path = [at(3.3, 4)];
    seconds(sim, 2);
    expect(f.pos.z).toBeGreaterThan(C.z + 1.5);
  });

  it('is not planted again the moment it breaks, nor while it stands open in hand', () => {
    const { sim, v, g } = planted();
    ctxOf(sim).dead.add(g.id);
    g.dead = true;
    v.cooldowns.W = 0;
    v.decisionTokens = 2;
    expect(sim.castAbility(v.id, 'W', at(3, 0))).toBe(false);
    const b = arena();
    b.v.decisionTokens = 2;
    expect(b.sim.castAbility(b.v.id, 'R', at(4, 0))).toBe(true);
    for (let i = 0; i < 20 && !b.v.gate!.open; i++) b.sim.tick();
    expect(b.v.gate!.open).not.toBeNull();
    b.v.decisionTokens = 2;
    expect(b.sim.castAbility(b.v.id, 'W', at(3, 0))).toBe(false);
  });
});

describe('the release switch', () => {
  it('keeps him off every list a host deals from', () => {
    expect(CHAMPIONS.vorrund).toBeUndefined();
    expect(UNRELEASED_CHAMPIONS.vorrund?.released).toBe(false);
  });
});

describe('planting', () => {
  it('stands where it was aimed, with the health of his level', () => {
    const { g } = planted(1);
    expect(dist(g.pos, at(3, 0))).toBeLessThan(0.01);
    expect(g.maxHp).toBe(GATE.hp[0]);
    expect(planted(18).g.maxHp).toBe(GATE.hp[1]);
  });

  it('stands for good until something is done to it', () => {
    const { sim, v } = planted();
    seconds(sim, 60);
    expect(plantedGate(ctxOf(sim), v)).not.toBeNull();
  });

  it('is refused, unpaid, where neither end has a way round', () => {
    const { sim, v } = arena();
    // A corridor 4 m wide, along x.
    for (let x = 70; x <= 86; x++) {
      for (const z of [72.5, 77.5]) ctxOf(sim).ground.blockCircle({ x: x + 0.5, z }, 0.7);
    }
    const mana = v.mana;
    expect(press(sim, v, 'W', at(4, 0))).toBe(false);
    expect(v.mana).toBeGreaterThanOrEqual(mana);
    expect(plantedGate(ctxOf(sim), v)).toBeNull();
  });

  it('puts one door on the map, never two', () => {
    const { sim, v } = planted();
    expect(plantGate(ctxOf(sim), v, at(-3, 0))).toBe(false);
    expect([...sim.units.values()].filter((u) => u.kind === 'gate')).toHaveLength(1);
  });
});

describe('who passes', () => {
  it('turns a foe round the end, never through', () => {
    const { sim } = planted();
    const f = foe(sim, at(7, 0.4));
    sim.orderMove(f.id, C.x - 4, C.z + 0.4);
    let walked = 0;
    let across = false;
    for (let i = 0; i < 200 && dist(f.pos, at(-4, 0.4)) > 0.2; i++) {
      const was = { ...f.pos };
      sim.tick();
      walked += dist(was, f.pos);
      if (was.x > C.x + 3 !== f.pos.x > C.x + 3 && Math.abs(f.pos.z - C.z) < GATE.half) {
        across = true;
      }
    }
    expect(across).toBe(false);
    expect(dist(f.pos, at(-4, 0.4))).toBeLessThan(0.3);
    // Round it, and no farther than round it.
    expect(walked).toBeGreaterThan(11.3);
    expect(walked).toBeLessThan(15);
  });

  it('takes the one open end when the other is against a wall', () => {
    const { sim, v } = arena();
    for (let x = 72; x <= 84; x++) {
      ctxOf(sim).ground.blockCircle({ x: x + 0.5, z: 77.5 }, 0.7);
    }
    expect(press(sim, v, 'W', at(3, 0))).toBe(true);
    const f = foe(sim, at(7, 1));
    sim.orderMove(f.id, C.x - 3, C.z + 1);
    seconds(sim, 6);
    expect(dist(f.pos, at(-3, 1))).toBeLessThan(0.3);
  });

  it('lets a body with no order of its own round when it is of the other side, and one of its own through', () => {
    const { sim } = planted();
    const ctx = ctxOf(sim);
    const walk = (team: number): Unit => {
      const m = createMinion(ctx.allocId(), team as TeamId, 'melee', 'mid', at(6, 0.3));
      m.lane = null;
      sim.units.set(m.id, m);
      return m;
    };
    const theirs = walk(1);
    const ours = walk(0);
    // Straight at the far side, whatever the lanes would have them do.
    let across: number | null = null;
    for (let i = 0; i < 60; i++) {
      for (const m of [theirs, ours]) {
        m.kind = 'camp';
        m.path = [at(-4, 0.3)];
      }
      sim.tick();
      if (across === null && theirs.pos.x < C.x + 3) across = Math.abs(theirs.pos.z - C.z);
    }
    expect(across).toBeGreaterThan(GATE.half);
    expect(ours.pos.x).toBeLessThan(C.x + 1);
  });

  it('hastens a friend who walks through it', () => {
    const { sim } = planted();
    const pal = sim.addChampion(0 as TeamId, at(5, 0), 'torv');
    sim.orderMove(pal.id, C.x - 5, C.z);
    seconds(sim, 1);
    expect(pal.pos.x).toBeLessThan(C.x + 3);
    expect(pal.statuses.some((s) => s.kind === 'buff' && s.msPct === GATE.through.msPct)).toBe(
      true,
    );
  });

  it('stops a dash and lets a blink by', () => {
    const { sim } = planted();
    const d = foe(sim, at(6, 0), 'fenn');
    d.activeDash = {
      from: { ...d.pos },
      dir: { x: -1, z: 0 },
      speed: 16,
      remaining: 8,
      traveled: 0,
      landRadius: 0,
      onLand: [],
      selfEffects: [],
      passThrough: [],
      hitIds: new Set(),
      power: { ad: 0, ap: 0 },
      vfx: null,
    };
    seconds(sim, 0.6);
    expect(d.pos.x).toBeGreaterThan(C.x + 3);
    expect(d.activeDash).toBeNull();
    d.sigils = ['riftstep', 'mend'];
    d.sigilCooldowns = [0, 0];
    d.decisionTokens = 2;
    expect(sim.castSigil(d.id, 0, at(0.5, 0))).toBe(true);
    seconds(sim, 0.2);
    expect(d.pos.x).toBeLessThan(C.x + 3);
  });

  it('stands a foe ordered onto it at its face, still', () => {
    const { sim } = planted();
    const f = foe(sim, at(7, 0));
    sim.orderMove(f.id, C.x + 3, C.z);
    seconds(sim, 3);
    const was = { ...f.pos };
    seconds(sim, 1);
    expect(dist(was, f.pos)).toBeLessThan(0.01);
    expect(f.pos.x).toBeGreaterThan(C.x + 3);
  });
});

describe('shots', () => {
  it("stops a foe's bolt, and is hurt by it", () => {
    const { sim, v, g } = planted();
    const f = foe(sim, at(7, 0), 'sylra');
    const hp = v.hp;
    expect(press(sim, f, 'Q', C)).toBe(true);
    seconds(sim, 1);
    expect(v.hp).toBeGreaterThanOrEqual(hp);
    expect(g.hp).toBeLessThan(g.maxHp);
  });

  it("stops a foe's ranged attack on whoever stands behind it", () => {
    const { sim, v, g } = planted();
    const f = foe(sim, at(5.5, 0), 'sylra');
    const hp = v.hp;
    sim.orderAttack(f.id, v.id);
    seconds(sim, 1.5);
    expect(v.hp).toBeGreaterThanOrEqual(hp);
    expect(g.hp).toBeLessThan(g.maxHp);
  });

  it("lets a friend's through", () => {
    const { sim, g } = planted();
    const f = foe(sim, at(6, 0));
    const pal = sim.addChampion(0 as TeamId, at(0, 0.5), 'sylra');
    ready(sim, pal);
    expect(press(sim, pal, 'Q', at(6, 0))).toBe(true);
    seconds(sim, 1);
    expect(f.hp).toBeLessThan(f.maxHp);
    expect(g.hp).toBe(g.maxHp);
  });

  it('is struck by a foe who is told to, and only blows hold on it', () => {
    const { sim, g } = planted();
    const f = foe(sim, at(6, 0));
    sim.orderAttack(f.id, g.id);
    seconds(sim, 3);
    expect(g.hp).toBeLessThan(g.maxHp);
    expect(press(sim, f, 'Q', g.pos)).toBe(true);
    expect(g.statuses).toHaveLength(0);
  });
});

describe('back into hand', () => {
  it('is lifted from beside it and ready again soon', () => {
    const { sim, v } = planted();
    seconds(sim, 1.5);
    const mana = v.mana;
    expect(press(sim, v, 'W', C)).toBe(true);
    expect(plantedGate(ctxOf(sim), v)).toBeNull();
    expect(v.mana).toBeGreaterThanOrEqual(mana);
    expect(v.cooldowns.W! - sim.time).toBeLessThan(GATE.liftedS);
  });

  it('is called back from afar at the price of a broken one', () => {
    const { sim, v } = planted();
    seconds(sim, 1.5);
    v.pos = at(-9, 0);
    expect(press(sim, v, 'W', C)).toBe(true);
    expect(v.cooldowns.W! - sim.time).toBeGreaterThan(GATE.brokenS - 1);
  });

  it('broken, pays who broke it and is away the long wait', () => {
    const { sim, v, g } = planted();
    const f = foe(sim, at(7, 0));
    const gold = f.gold;
    dealDamage(ctxOf(sim), f.id, g, 99999, 'true');
    seconds(sim, 0.1);
    expect(sim.units.has(g.id)).toBe(false);
    expect(f.gold - gold).toBeGreaterThanOrEqual(GATE.bounty);
    expect(v.gate!.plantedId).toBeNull();
    expect(v.cooldowns.W! - sim.time).toBeGreaterThan(GATE.brokenS - 1);
    // And the ground it stood on was never anybody's wall.
    expect(ctxOf(sim).ground.isWalkableAt(at(3, 0))).toBe(true);
  });

  it('falls with him', () => {
    const { sim, v, g } = planted();
    dealDamage(ctxOf(sim), foe(sim, at(-6, 0)).id, v, 99999, 'true');
    seconds(sim, 0.2);
    expect(sim.units.has(g.id)).toBe(false);
  });
});

describe('Barred', () => {
  it('takes less from the front with the gate in hand, and only then', () => {
    const { sim, v } = arena();
    const f = foe(sim, at(6, 0));
    v.gate!.heading = { x: 1, z: 0 };
    const taken = (from: Vec2): number => {
      f.pos = from;
      v.hp = v.maxHp;
      dealDamage(ctxOf(sim), f.id, v, 100, 'true');
      return v.maxHp - v.hp;
    };
    expect(taken(at(6, 0))).toBeCloseTo(88);
    expect(taken(at(-6, 0))).toBeCloseTo(100);
    plantGate(ctxOf(sim), v, at(0, 5));
    expect(taken(at(6, 0))).toBeCloseTo(100);
  });
});

describe('Battering Walk', () => {
  it('carries the first champion met and stuns it on the wall behind', () => {
    const { sim, v } = arena();
    for (let z = 70; z <= 80; z++) {
      ctxOf(sim).ground.blockCircle({ x: C.x + 6.5, z: z + 0.5 }, 0.7);
    }
    const f = foe(sim, at(2.5, 0));
    expect(press(sim, v, 'E', at(5, 0))).toBe(true);
    seconds(sim, 0.4);
    expect(f.pos.x).toBeGreaterThan(C.x + 3.5);
    expect(f.statuses.some((s) => s.kind === 'stun')).toBe(true);
  });

  it('is a charge to the gate while it stands', () => {
    const { sim, v, g } = planted();
    v.pos = at(-6, 0);
    expect(press(sim, v, 'E', at(-20, 0))).toBe(true);
    seconds(sim, 0.6);
    expect(dist(v.pos, g.pos)).toBeLessThan(0.6);
  });
});

describe('Open House', () => {
  it('draws who stands before it, then stuns who did not get out', () => {
    const { sim, v } = arena();
    const front = foe(sim, at(4.5, 0));
    const behind = foe(sim, at(-4, 0));
    expect(press(sim, v, 'R', at(5, 0))).toBe(true);
    seconds(sim, 1.5);
    expect(dist(front.pos, v.pos)).toBeLessThan(3);
    expect(front.statuses.some((s) => s.kind === 'stun')).toBe(true);
    expect(dist(behind.pos, at(-4, 0))).toBeLessThan(0.1);
    expect(behind.hp).toBe(behind.maxHp);
  });

  it('opens on the planted gate, on the side aimed at', () => {
    const { sim, v, g } = planted();
    const f = foe(sim, at(8, 0));
    expect(press(sim, v, 'R', at(6, 0))).toBe(true);
    // Not taken back while it stands open.
    seconds(sim, 0.5);
    expect(press(sim, v, 'W', C)).toBe(false);
    seconds(sim, 0.6);
    expect(dist(f.pos, g.pos)).toBeLessThan(3.5);
    expect(f.pos.x).toBeGreaterThan(g.pos.x);
  });
});

describe('the replay and the planet', () => {
  it('restores a planted, open gate and steps to the same world', () => {
    const { sim, v } = planted();
    foe(sim, at(8, 0));
    press(sim, v, 'R', at(6, 0));
    const snap = sim.snapshot();
    const seen = (): string =>
      JSON.stringify([...sim.units.values()].map((u) => [u.id, u.pos, u.hp, u.cooldowns]));
    seconds(sim, 3);
    const once = seen();
    sim.restore(snap);
    seconds(sim, 3);
    expect(seen()).toBe(once);
  });

  it('turns a foe round it and stops its shots on the sphere, whatever way it is set', () => {
    for (const turn of [0, 0.7, 2.1, 4]) {
      const sim = planetSim();
      const v = sim.addChampion(0 as TeamId, HOME, 'vorrund');
      ready(sim, v);
      const way = heading(HOME, turn);
      expect(press(sim, v, 'W', offset(HOME, way, 3))).toBe(true);
      const g = plantedGate(ctxOf(sim), v)!;
      const f = foe(sim, offset(HOME, way, 7), 'sylra');
      expect(press(sim, f, 'Q', HOME)).toBe(true);
      seconds(sim, 1);
      expect(g.hp).toBeLessThan(g.maxHp);
      const goal = offset(HOME, way, -4);
      sim.orderMove(f.id, goal.x, goal.z, goal.y);
      const left = turnLeft(g.leaf!.dir, g.pos);
      const out = (): number => dot(delta(g.pos, f.pos), g.leaf!.dir);
      let crossedAt: number | null = null;
      for (let i = 0; i < 160; i++) {
        const side = out() > 0;
        sim.tick();
        if (crossedAt === null && out() > 0 !== side) {
          crossedAt = Math.abs(dot(delta(g.pos, f.pos), left));
        }
        expect(offGround(f.pos)).toBeNull();
      }
      expect(crossedAt).toBeGreaterThan(GATE.half);
      expect(dist(f.pos, goal)).toBeLessThan(0.3);
    }
  });
});
