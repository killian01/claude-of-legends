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
