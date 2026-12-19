import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { spellColorsOf } from '../src/render/ability_vfx';
import { genericWindupTick, SPELL_VFX } from '../src/render/vfx/catalog';
import type { ParticleSpawn } from '../src/render/vfx/particles';
import { projectileTrail } from '../src/render/vfx/projectile_trail';
import { SPRITE } from '../src/render/vfx/sprites';
import { VfxSystem } from '../src/render/vfx/system';
import { SYLRA } from '../src/sim/content/champions/sylra';
import type { IWorld } from '../src/world_api';

const colors = { main: 0x37a7ef, glow: 0xbcfaff };

function flight(steps: number, spell = true, roomForTrails = true) {
  const drops: ParticleSpawn[] = [];
  const cloud = { roomForTrails, spawn: (drop: ParticleSpawn) => drops.push(drop) };
  const from = new THREE.Vector3(0, 5, 0);
  let carry = 0;
  for (let index = 1; index <= steps; index++) {
    const end = (index / steps) * 2.5;
    carry = projectileTrail(cloud, from, end, 5, 0, carry, colors, spell);
    from.x = end;
  }
  return drops.sort((first, second) => first.x - second.x);
}

afterEach(() => vi.unstubAllGlobals());

describe('pooled projectile trails', () => {
  it('keeps even spacing at different frame rates, using the drawn height', () => {
    const slow = flight(1);
    const fast = flight(20);
    expect(slow).toHaveLength(7);
    expect(fast).toHaveLength(slow.length);
    for (const [index, drop] of slow.entries()) {
      expect(drop.x).toBeCloseTo(0.34 * (index + 1));
      expect(drop.x).toBeCloseTo(fast[index]!.x);
      expect(drop).toMatchObject({
        y: 5,
        absoluteY: true,
        color0: colors.glow,
        color1: colors.main,
      });
    }
    expect(flight(20, false).length).toBeLessThan(slow.length);
    expect(flight(1, true, false)).toHaveLength(0);
  });

  it('keeps the authored pollen glow while tinting the tail for each team', () => {
    const palette = SPELL_VFX.sylra_Q!.projectilePalette;
    const world = { championDef: () => SYLRA } as unknown as IWorld;
    const ally = spellColorsOf('sylra_Q', world, 0x4488ff, palette);
    const foe = spellColorsOf('sylra_Q', world, 0xff6644, palette);
    expect(ally.glow).toBe(0x8ce629);
    expect(foe.glow).toBe(ally.glow);
    expect(foe.main).not.toBe(ally.main);
  });

  it('caps a stalled frame and skips jumps and stationary frames', () => {
    const spawn = vi.fn();
    const cloud = { spawn, roomForTrails: true };
    const from = new THREE.Vector3();
    expect(projectileTrail(cloud, from, 0, 0, 0, 0.2, colors, true)).toBe(0.2);
    expect(projectileTrail(cloud, from, 100, 2, 0, 0.2, colors, true)).toBe(0);
    expect(spawn).not.toHaveBeenCalled();
    projectileTrail(cloud, from, 7, 0, 0, 0.2, colors, true);
    expect(spawn).toHaveBeenCalledTimes(8);
  });

  it('keeps room for impacts and does not add the terrain height twice', () => {
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
    const fx = new VfxSystem(new THREE.Scene(), () => 4, 0);
    const cloud = fx.particles;
    cloud.spawn(flight(1)[0]!);
    cloud.update(0);
    expect(cloud.points.geometry.getAttribute('position').getY(0)).toBeCloseTo(5);
    for (let index = 0; index < 1600; index++) {
      cloud.spawn({ x: 0, y: 0, z: 0, size0: 1, life: 0.1, color0: 0 });
    }
    expect(cloud.roomForTrails).toBe(false);
    const spy = vi.spyOn(cloud, 'spawn');
    fx.contact(0, 0, 1, 0, colors.main);
    expect(spy.mock.calls[0]![0]).toMatchObject({ sprite: SPRITE.spark, rot: Math.PI / 2 });
    expect(spy.mock.calls).toHaveLength(7);
    cloud.update(0.11);
    expect(cloud.roomForTrails).toBe(true);
    expect(cloud.points.geometry.drawRange.count).toBe(8);
    spy.mockClear();
    genericWindupTick(fx, 0, 0, 0.5, colors);
    const first = spy.mock.calls[0]![0];
    const second = spy.mock.calls[1]![0];
    expect(first.x).toBeCloseTo(-second.x);
    expect(first.z).toBeCloseTo(-second.z);
    expect(first.x * first.vx! + first.z * first.vz!).toBeLessThan(0);
  });
});

it('thins trails under pressure without drawing backwards when quality recovers', () => {
  const drops: ParticleSpawn[] = [];
  const cloud = { roomForTrails: true, spawn: (drop: ParticleSpawn) => drops.push(drop) };
  const from = new THREE.Vector3();
  const carry = projectileTrail(cloud, from, 2.5, 0, 0, 0, colors, true, true);
  expect(drops).toHaveLength(3);
  expect(carry).toBeGreaterThan(0.34);
  drops.length = 0;
  from.x = 2.5;
  projectileTrail(cloud, from, 3, 0, 0, carry, colors, true);
  expect(drops.length).toBeGreaterThan(0);
  for (const drop of drops) {
    expect(drop.x).toBeGreaterThan(2.5);
    expect(drop.x).toBeLessThanOrEqual(3);
  }
});
