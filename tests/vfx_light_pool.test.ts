// The effects' pooled lights (src/render/vfx/system.ts): three point
// lights every lit pixel of the ground shades, flashes or not; a lean
// context (src/game/quality_memory.ts) is made with none, and a spell's
// light pulse then lights nothing instead of failing.

import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { crescentVolley } from '../src/render/vfx/crescent_strike';
import { VfxSystem } from '../src/render/vfx/system';

beforeEach(() => {
  // The particles' sprite atlas is painted on a canvas; no painting here.
  vi.stubGlobal('document', {
    createElement: () => ({ width: 0, height: 0, getContext: () => null }),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const pointLights = (scene: THREE.Scene): THREE.PointLight[] => {
  const found: THREE.PointLight[] = [];
  scene.traverse((o) => {
    if ((o as THREE.PointLight).isPointLight) found.push(o as THREE.PointLight);
  });
  return found;
};

describe('the pooled lights', () => {
  it.each([false, true])(
    'shows all five crescent impacts together, reduced effects %s',
    (reduced) => {
      const scene = new THREE.Scene();
      const fx = new VfxSystem(scene);
      fx.setReducedEffects(reduced);
      const shots = Array.from({ length: 5 }, (_, i) => ({
        team: 0,
        targetId: i + 1,
        x: 3 * i,
        z: 5,
      }));
      crescentVolley(fx, { x: 6, z: 0 }, shots, false);
      const dir = new THREE.Vector3(0, -1, 0);
      const now = performance.now();
      fx.update(now + 50, 16, dir);
      const beams = () =>
        scene.children.filter(
          (o): o is THREE.Mesh =>
            o.visible &&
            o instanceof THREE.Mesh &&
            o.material instanceof THREE.MeshBasicMaterial &&
            o.renderOrder === 6,
        );
      expect(beams()).toHaveLength(reduced ? 5 : 10);
      const ends = beams().map((beam) => {
        const p = beam.geometry.getAttribute('position');
        return Math.round((p.getX(p.count - 2) + p.getX(p.count - 1)) / 2);
      });
      expect(new Set(ends)).toEqual(new Set(shots.map((s) => s.x)));
      fx.update(now + 300, 16, dir);
      expect(beams()).toHaveLength(0);
    },
  );

  it('are three, dark until a pulse lights one', () => {
    const scene = new THREE.Scene();
    const fx = new VfxSystem(scene);
    expect(pointLights(scene)).toHaveLength(3);
    expect(fx.pooledLights().every((l) => l.intensity === 0)).toBe(true);
    fx.lightPulse(1, 2, 0xffffff, 4, 300);
    fx.update(performance.now() + 30, 16, new THREE.Vector3(0, -1, 0));
    expect(fx.pooledLights().some((l) => l.intensity > 0)).toBe(true);
  });

  it('turn off immediately in reduced mode and resume on the next normal pulse', () => {
    const fx = new VfxSystem(new THREE.Scene());
    const dir = new THREE.Vector3(0, -1, 0);
    fx.lightPulse(1, 2, 0xffffff, 4, 300);
    fx.update(performance.now() + 30, 16, dir);
    expect(fx.pooledLights().some((l) => l.intensity > 0)).toBe(true);
    fx.setReducedEffects(true);
    expect(fx.pooledLights().every((l) => l.intensity === 0)).toBe(true);
    fx.lightPulse(1, 2, 0xffffff, 4, 300);
    fx.glowFlash(1, 1, 1, 4, 0xffffff);
    fx.sparkBurst(1, 1, 1, 0xffffff, 12, 4);
    fx.update(performance.now() + 48, 16, dir);
    expect(fx.pooledLights().every((l) => l.intensity === 0)).toBe(true);
    expect(fx.particles.points.geometry.drawRange.count).toBe(4);
    fx.setReducedEffects(false);
    fx.lightPulse(1, 2, 0xffffff, 4, 300);
    fx.update(performance.now() + 64, 16, dir);
    expect(fx.pooledLights().some((l) => l.intensity > 0)).toBe(true);
  });

  it('are none on a lean context, and a pulse lights nothing', () => {
    const scene = new THREE.Scene();
    const fx = new VfxSystem(scene, undefined, 0);
    expect(pointLights(scene)).toHaveLength(0);
    expect(fx.pooledLights()).toEqual([]);
    expect(() => fx.lightPulse(1, 2, 0xffffff, 4, 300)).not.toThrow();
  });
});

it('reduces decorative particles first without switching off ability effects', () => {
  const fx = new VfxSystem(new THREE.Scene());
  const spawn = vi.spyOn(fx.particles, 'spawn');
  const burst = () => {
    spawn.mockClear();
    fx.sparkBurst(1, 1, 1, 0xffffff, 16, 2);
    fx.smokePuffs(1, 1, 0x444444, 8, 1);
    return spawn.mock.calls.length;
  };
  expect(burst()).toBe(24);
  fx.lean = true;
  expect(burst()).toBe(12);
  vi.spyOn(fx.particles, 'roomForTrails', 'get').mockReturnValue(false);
  expect(burst()).toBe(6);
  expect(fx.reducedEffects).toBe(false);
  fx.timed.dispose();
});

it('bounds overlapping impacts locally and recovers after the fight', () => {
  const fx = new VfxSystem(new THREE.Scene());
  const dir = new THREE.Vector3(0, -1, 0);
  const spawn = vi.spyOn(fx.particles, 'spawn');
  const impact = (x: number) => {
    fx.sparkBurst(x, 1, 0, 0xffffff, 16, 5);
    fx.smokePuffs(x, 0, 0x666666, 8, 1);
  };
  for (let i = 0; i < 10; i++) impact(i / 5);
  expect(spawn).toHaveBeenCalledTimes(64);
  spawn.mockClear();
  impact(20);
  expect(spawn).toHaveBeenCalledTimes(24);
  spawn.mockClear();
  fx.contact(0, 0, 1, 0, 0xff8800);
  expect(spawn).toHaveBeenCalledTimes(7);
  const now = performance.now();
  for (let i = 1; i <= 3; i++) fx.update(now + i * 90, 90, dir);
  spawn.mockClear();
  impact(0);
  expect(spawn).toHaveBeenCalledTimes(24);
  fx.timed.dispose();
});

it('keeps the strongest flash in a cluster and protects distant impacts', () => {
  const fx = new VfxSystem(new THREE.Scene());
  const dir = new THREE.Vector3(0, -1, 0);
  fx.lightPulse(0, 0, 0xcc0000, 4, 500);
  fx.lightPulse(1, 0, 0xff8800, 15, 500);
  fx.lightPulse(0, 0, 0x444444, 3, 500);
  fx.lightPulse(9, 0, 0x00ff00, 6, 500);
  fx.update(performance.now() + 55, 16, dir);
  const active = () => fx.pooledLights().filter((l) => l.intensity > 0);
  expect(active().map((l) => l.position.x)).toEqual([1, 9]);
  expect(active()[0]!.color.getHex()).toBe(0xff8800);
  fx.update(performance.now() + 600, 16, dir);
  expect(active()).toHaveLength(0);
  fx.timed.dispose();
});
