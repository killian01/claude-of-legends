// The Stillward (docs/design/stillward.md): the dome that stops shots, on the
// Star Orchard's plane and on the planet's sphere, what passes it, the bots
// that raise it and hold their bolts against one, the wire, and who carries it.

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Env } from '../headless/env';
import { fillWithBots } from '../server/bot_fill';
import { ccChips } from '../server/snapshot';
import { metEdge, riseOf, StillwardDomes } from '../src/render/stillward_dome';
import type { VfxSystem } from '../src/render/vfx/system';
import { houseSigils } from '../src/sim/content/bots/house_sigils';
import { CHAMPION_LIST } from '../src/sim/content/champions';
import { SIGIL_LIST, SIGILS, STILLWARD } from '../src/sim/content/sigils';
import { STILLWARD_RADIUS, STILLWARD_SECONDS } from '../src/sim/content/stillward';
import { EFFECT_BOUNDS } from '../src/sim/forge/bounds';
import { dirTo } from '../src/sim/geo';
import { buildObservation } from '../src/sim/observe';
import { buildSlotContext, pickCast } from '../src/sim/playbook/micro';
import { flies, raiseStillward, sheltered, worthStillward } from '../src/sim/playbook/stillward';
import type { Observation, ObsProjectile } from '../src/sim/policy';
import type { Projectile } from '../src/sim/projectiles';
import { Rng } from '../src/sim/rng';
import { Sim } from '../src/sim/sim';
import type { CombatCtx } from '../src/sim/sim_context';
import { hasStillward, stopsAt } from '../src/sim/stillward';
import type { Vec2 } from '../src/sim/types';
import type { Unit } from '../src/sim/unit';
import { statusWord } from '../src/ui/chip_text';
import { describeSigil } from '../src/ui/describe';

const raise = (sim: Sim, u: Unit): void => {
  u.statuses.push({ kind: 'stillward', until: sim.time + STILLWARD_SECONDS });
};

function shoot(sim: Sim, from: Unit, to: Vec2, over: Partial<Projectile> = {}): number {
  const dx = to.x - from.pos.x;
  const dz = to.z - from.pos.z;
  const d = Math.hypot(dx, dz);
  const id = 900_000 + sim.projectiles.size;
  sim.projectiles.set(id, {
    id,
    sourceId: from.id,
    by: from.kind,
    team: from.team,
    pos: { x: from.pos.x, z: from.pos.z },
    dir: { x: dx / d, z: dz / d },
    speed: 20,
    radius: 0.4,
    maxRange: 20,
    traveled: 0,
    homingTargetId: null,
    pierce: false,
    hitIds: new Set(),
    power: { ad: 0, ap: 0 },
    onHit: [{ kind: 'damage', base: 50, dtype: 'true' }],
    allyEffects: [],
    chain: null,
    leaveWall: null,
    aftershock: null,
    splashOnHit: null,
    vfx: null,
    ...over,
  });
  return id;
}

// A holder and an enemy `gap` meters east of it, neither acting by itself.
function pair(gap: number): { sim: Sim; a: Unit; b: Unit } {
  const sim = new Sim(5);
  const a = sim.addChampion(0, { x: 75, z: 75 });
  const b = sim.addChampion(1, { x: 75 + gap, z: 75 });
  a.holding = true;
  b.holding = true;
  return { sim, a, b };
}
const run = (sim: Sim, ticks: number): void => {
  for (let i = 0; i < ticks; i++) sim.tick();
};

describe('the Stillward stops shots', () => {
  it('from outside: a line and a homing one, for whoever is inside', () => {
    for (const homing of [false, true]) {
      const { sim, a, b } = pair(8);
      const friend = sim.addChampion(0, { x: 74, z: 76 });
      friend.holding = true;
      raise(sim, a);
      for (const target of [a, friend]) {
        const before = target.hp;
        const id = shoot(sim, b, target.pos, homing ? { homingTargetId: target.id } : {});
        run(sim, 14);
        expect(sim.projectiles.has(id)).toBe(false);
        expect(target.hp).toBeGreaterThanOrEqual(before);
      }
    }
  });

  it('but nothing without it, and nothing once its time is over', () => {
    const { sim, a, b } = pair(8);
    shoot(sim, b, a.pos);
    run(sim, 14);
    expect(a.hp).toBeLessThan(a.maxHp - 40);
    raise(sim, a);
    run(sim, STILLWARD_SECONDS * 20 + 1);
    expect(hasStillward(a, sim.time)).toBe(false);
    const before = a.hp;
    shoot(sim, b, a.pos);
    run(sim, 14);
    expect(a.hp).toBeLessThan(before - 40);
  });

  it('a minion sent, though the minion died before it landed', () => {
    for (const homing of [false, true]) {
      const { sim, a, b } = pair(8);
      raise(sim, a);
      const minion = sim.addChampion(1, { x: 83, z: 75 });
      Object.assign(minion, { kind: 'minion', holding: true });
      shoot(sim, minion, a.pos, homing ? { homingTargetId: a.id } : {});
      sim.units.delete(minion.id);
      b.pos.x += 20;
      run(sim, 14);
      expect(a.hp).toBe(a.maxHp);
    }
  });

  it('not from a shooter who stepped in', () => {
    const { sim, a, b } = pair(STILLWARD_RADIUS - 0.3);
    raise(sim, a);
    shoot(sim, b, a.pos);
    run(sim, 6);
    expect(a.hp).toBeLessThan(a.maxHp - 40);
  });

  it('nor its own side, nor a shooter that is no champion or minion', () => {
    const { sim, a, b } = pair(8);
    const friend = sim.addChampion(0, { x: 67, z: 75 });
    friend.holding = true;
    raise(sim, a);
    shoot(sim, friend, b.pos);
    run(sim, 20);
    expect(b.hp).toBeLessThan(b.maxHp - 40);
    const tower = [...sim.units.values()].find((u) => u.kind === 'tower' && u.team === 1)!;
    shoot(sim, b, a.pos, { sourceId: tower.id, by: 'tower' });
    run(sim, 14);
    expect(a.hp).toBeLessThan(a.maxHp - 40);
  });

  it('nor a shot from inside whose shooter then stepped out, nor one already past the edge', () => {
    const { sim, a, b } = pair(STILLWARD_RADIUS - 0.3);
    raise(sim, a);
    shoot(sim, b, a.pos, { speed: 8 });
    run(sim, 1);
    b.pos.x += 3;
    run(sim, 8);
    expect(a.hp).toBeLessThan(a.maxHp - 40);

    const late = pair(8);
    shoot(late.sim, late.b, late.a.pos, { speed: 8 });
    run(late.sim, 14);
    raise(late.sim, late.a);
    run(late.sim, 6);
    expect(late.a.hp).toBeLessThan(late.a.maxHp - 40);
  });

  it('strikes who stands in front of the dome, and nobody under it', () => {
    const { sim, a, b } = pair(9);
    const front = sim.addChampion(0, { x: 75 + STILLWARD_RADIUS + 0.4, z: 75 });
    const under = sim.addChampion(0, { x: 75 + STILLWARD_RADIUS - 0.2, z: 75.6 });
    for (const u of [front, under]) u.holding = true;
    raise(sim, a);
    shoot(sim, b, a.pos, { pierce: true, speed: 30, radius: 0.8 });
    run(sim, 10);
    expect(front.hp).toBeLessThan(front.maxHp - 40);
    expect(under.hp).toBe(under.maxHp);
    expect(a.hp).toBe(a.maxHp);
  });

  it('walks with its holder', () => {
    const { sim, a, b } = pair(12);
    raise(sim, a);
    a.pos.x += 4;
    const id = shoot(sim, b, a.pos);
    // 8 m to the holder, 5 to the edge: stopped there and no sooner.
    run(sim, 4);
    expect(sim.projectiles.has(id)).toBe(true);
    run(sim, 2);
    expect(sim.projectiles.has(id)).toBe(false);
  });
});

const shot = (over: Partial<ObsProjectile> = {}): ObsProjectile => ({
  x: 82,
  z: 75,
  dirX: -1,
  dirZ: 0,
  speed: 20,
  radius: 0.4,
  friendly: false,
  homing: false,
  ...over,
});

describe('a bot and the Stillward', () => {
  const seen = (hpFrac: number, projectiles: ObsProjectile[], gap = 8): Observation => {
    const { sim, a } = pair(gap);
    // One tick: the first look around.
    sim.tick();
    const obs = buildObservation(sim, a.id)!;
    return {
      ...obs,
      projectiles,
      self: { ...obs.self, hpFrac, sigils: ['mend', 'stillward'], sigilReady: [false, true] },
    };
  };

  it('raises it for a bolt on its way when hurt, and only then', () => {
    expect(raiseStillward(seen(0.4, [shot()]))).toMatchObject({ kind: 'sigil', slot: 1 });
    expect(raiseStillward(seen(0.9, [shot()]))).toBeNull();
    expect(raiseStillward(seen(0.4, []))).toBeNull();
    expect(raiseStillward(seen(0.4, [shot({ friendly: true })]))).toBeNull();
    expect(raiseStillward(seen(0.4, [shot({ dirX: 1 })]))).toBeNull();
    expect(raiseStillward(seen(0.4, [shot({ z: 80 })]))).toBeNull();
  });

  it('at its last raises it against a ranged attack too', () => {
    const me = pair(8).a.id;
    const homing = shot({ x: 79, homing: true, dirX: 0, targetId: me, by: 'champion' });
    expect(worthStillward(seen(0.5, [homing]))).toBe(false);
    expect(worthStillward(seen(0.2, [homing]))).toBe(true);
    // Not a tower's, which goes through, nor one meant for somebody else.
    expect(worthStillward(seen(0.2, [{ ...homing, by: 'tower' }]))).toBe(false);
    expect(worthStillward(seen(0.2, [{ ...homing, targetId: me + 1 }]))).toBe(false);
  });

  it('holds the bolts of its kit against a dome, and casts them without', () => {
    for (const domed of [false, true]) {
      const sim = new Sim(5);
      const a = sim.addChampion(0, { x: 75, z: 75 });
      const b = sim.addChampion(1, { x: 83, z: 75 }, 'vesk');
      sim.setLevel(b.id, 3);
      sim.levelAbility(b.id, 'Q');
      if (domed) a.statuses.push({ kind: 'stillward', until: 9 });
      sim.tick();
      const obs = buildObservation(sim, b.id)!;
      const foe = obs.units.find((u) => u.id === a.id)!;
      const ctx = buildSlotContext(obs, new Rng(1), undefined, sim.map);
      expect(flies(b.champion!.abilities.Q)).toBe(true);
      const cast = pickCast(ctx, foe);
      expect(cast?.kind === 'cast' && cast.key === 'Q').toBe(!domed);
    }
  });

  it('raises it with an enemy at reach, for what comes from outside', () => {
    expect(worthStillward(seen(0.4, [shot()], STILLWARD_RADIUS - 0.5))).toBe(true);
  });

  it('keeps it when the shot is already past where the edge would stand', () => {
    const late = shot({ x: 75 + STILLWARD_RADIUS - 0.2 });
    expect(worthStillward(seen(0.4, [late]))).toBe(false);
    const me = pair(8).a.id;
    const arrow = shot({ x: 77, homing: true, dirX: 0, targetId: me, by: 'champion' });
    expect(worthStillward(seen(0.2, [arrow]))).toBe(false);
  });

  it('sees an enemy dome, and that its bolts would die on it from outside', () => {
    const { sim, a, b } = pair(8);
    raise(sim, a);
    sim.tick();
    const obs = buildObservation(sim, b.id)!;
    const target = obs.units.find((u) => u.id === a.id)!;
    expect(target.statuses).toContainEqual({ kind: 'stillward', until: STILLWARD_SECONDS });
    expect(sheltered(obs, target)).toBe(true);
    b.pos.x = a.pos.x + 2;
    const inside = buildObservation(sim, b.id)!;
    expect(sheltered(inside, inside.units.find((u) => u.id === a.id)!)).toBe(false);
  });
});

describe('the Stillward around the sim', () => {
  it('stops a shot on the sphere, and not one on its far side', () => {
    const R = 80;
    const on = (angle: number, up = 1): Vec2 => ({
      x: Math.sin(angle) * R * 0.6,
      y: Math.cos(angle) * R * up,
      z: Math.sin(angle) * R * 0.8,
    });
    const { sim, a, b } = pair(8);
    const ctx = { units: new Map([a, b].map((u) => [u.id, u])), dead: new Set(), time: 1 };
    const stop = (angle: number, up = 1): number | null => {
      const pos = on(angle, up);
      const p = { pos, sourceId: b.id, by: b.kind, team: b.team } as Projectile;
      return stopsAt(ctx as unknown as CombatCtx, [a], p, dirTo(pos, on(0, up))!, 1);
    };
    a.pos = on(0);
    b.pos = on(8 / R);
    raise(sim, a);
    expect(stop(5 / R)).toBeNull();
    expect(stop(3.5 / R)).toBeCloseTo(0.5, 1);
    // The same x and z, the whole planet between them.
    expect(stop(3.5 / R, -1)).toBeNull();
    b.pos = on(2 / R);
    expect(stop(3.5 / R)).toBeNull();
  });

  it('is no part of the Forge', () => {
    expect(Object.keys(EFFECT_BOUNDS)).not.toContain('stillward');
  });

  it('is offered with the others', () => {
    expect(SIGIL_LIST).toContain(STILLWARD);
    expect(SIGILS.stillward).toBe(STILLWARD);
  });

  it('is in the hands of the house bots of every 5v5', () => {
    for (let seed = 1; seed <= 12; seed++) {
      for (const p of fillWithBots([], seed)) {
        expect(p.sigils, p.championId).toEqual(houseSigils(p.championId));
        expect(p.sigils.every((id) => SIGILS[id])).toBe(true);
      }
    }
    // The headless match gives them the same.
    const env = new Env({ seed: 3 });
    for (const u of env.sim.units.values()) {
      if (u.kind !== 'champion' || u.id === env.unitIds[0]) continue;
      expect(u.sigils).toEqual(houseSigils(u.championId!));
    }
    expect(houseSigils('dain')).toContain('stillward');
    // One who shoots from afar keeps the escape.
    expect(houseSigils('ashvyn')).toEqual(['riftstep', 'mend']);
    for (const c of CHAMPION_LIST) {
      expect(houseSigils(c.id).includes('stillward'), c.id).toBe(c.role === 'Fighter');
    }
  });

  it('is cast like a sigil, on its caster', () => {
    const { sim, a } = pair(8);
    a.sigils = ['stillward', 'mend'];
    // Aimed anywhere, it stands over whoever pressed it.
    expect(sim.castSigil(a.id, 0, { x: 90, z: 90 })).toBe(true);
    expect(hasStillward(a, sim.time)).toBe(true);
    expect(a.sigilCooldowns[0]).toBeCloseTo(sim.time + STILLWARD.cooldown, 5);
    expect(ccChips(a, sim.time)).toContainEqual({ k: 'stillward' });
    expect(sim.castSigil(a.id, 0, a.pos)).toBe(false);
  });

  it('says what it does', () => {
    const text = describeSigil(STILLWARD).join(' ');
    expect(text).toContain(`${STILLWARD_RADIUS} m`);
    expect(text).toContain('towers still hit');
    expect(statusWord('stillward')).toBe('Stillward');
  });
});

describe('the dome on the screen', () => {
  it('snaps up past its height and settles at it', () => {
    expect(riseOf(0)).toBeCloseTo(0, 5);
    expect(riseOf(130)).toBeGreaterThan(1);
    expect(riseOf(1000)).toBe(1);
  });

  it('tells a shot on its way in from one that ended elsewhere', () => {
    const c = { x: 0, z: 0 };
    const met = metEdge({ x: 5, z: 0 }, { x: 4, z: 0 }, c)!;
    expect(met.x).toBeCloseTo(STILLWARD_RADIUS, 5);
    // Going out, going by, still too far, already inside.
    expect(metEdge({ x: 3, z: 0 }, { x: 4, z: 0 }, c)).toBeNull();
    expect(metEdge({ x: 4, z: -1 }, { x: 4, z: 0 }, c)).toBeNull();
    expect(metEdge({ x: 7, z: 0 }, { x: 6, z: 0 }, c)).toBeNull();
    expect(metEdge({ x: 3, z: 0 }, { x: 2, z: 0 }, c)).toBeNull();
  });

  it('stands while it is held, takes every other side, and goes', () => {
    const played: string[] = [];
    const domes = new StillwardDomes((cast) => played.push(cast));
    const fx = { particles: { spawn: () => undefined } } as unknown as VfxSystem;
    // A foe's, in a battle royale of many sides.
    const holder = { id: 1, at: new THREE.Vector3(10, 0, 10), team: 4, own: false };
    domes.update([holder], 0, fx);
    expect(domes.group.children).toHaveLength(1);
    // The planet's chart moves what stands in the scene: not this group, whose
    // domes already follow their holders.
    expect(domes.group.userData.chartFixed).toBe(true);
    const [from, at] = [
      { x: 14.5, z: 10 },
      { x: 13.5, z: 10 },
    ];
    expect(domes.stop(from, at, 4, 50, fx)).toBe(false);
    expect(domes.stop(from, at, 7, 50, fx)).toBe(true);
    // Out of sight for a moment, then back: the same dome, raised once.
    domes.update([], 500, fx);
    domes.update([holder], 600, fx);
    expect(played).toEqual(['still_raise', 'still_break']);
    domes.update([], 2000, fx);
    domes.update([], 2400, fx);
    expect(domes.group.children).toHaveLength(0);
  });
});
