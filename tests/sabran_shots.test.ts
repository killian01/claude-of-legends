import * as THREE from 'three';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { spellVisualOf } from '../src/render/vfx/catalog';
import { preloadSabranEffects } from '../src/render/vfx/sabran_fx';
import { VfxSystem } from '../src/render/vfx/system';
import { championDef } from '../src/sim/content/champions';
import './champion_pose';

beforeAll(() => {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
});
afterAll(() => vi.unstubAllGlobals());

it.each(['A', 'W'])('opens %s at the glass, with independent travel on each copy', async (key) => {
  await preloadSabranEffects();
  const kit = championDef('sabran');
  const w = kit?.abilities.W.spec;
  if (kit) expect(w).toMatchObject({ kind: 'skillshot', range: 9, radius: 0.55, speed: 22 });
  const radius = key === 'A' ? 0.35 : w?.kind === 'skillshot' ? w.radius : 0.55;
  const vis = spellVisualOf(`sabran_${key}`)!;
  const colors = vis.projectilePalette!;
  const a = vis.projectile!(radius, colors);
  const b = vis.projectile!(radius, colors);
  const fx = new VfxSystem(new THREE.Scene());
  expect(a.children.map((c) => c.name)).toEqual(
    key === 'A' ? ['EarthClod', 'EarthSeam'] : ['GlassCore', 'GlassRays'],
  );
  const p = new THREE.Vector3();
  for (const x of [0, 0, 0.3, 0.6, 1]) {
    vis.projectileTick!(fx, 3 + x, 6, 16, colors, 16, a);
    a.updateMatrixWorld(true);
    for (const part of a.children) {
      const m = part as THREE.Mesh;
      expect(m.morphTargetInfluences![0]).toBeCloseTo(Math.min(1, x / 0.6));
      expect((b.getObjectByName(m.name) as THREE.Mesh).morphTargetInfluences![0]).toBe(0);
      for (let i = 0; i < m.geometry.getAttribute('position').count; i++) {
        m.getVertexPosition(i, p).applyMatrix4(m.matrixWorld);
        expect(Math.hypot(p.y, p.z)).toBeLessThanOrEqual(radius + 0.00001);
        if (key === 'W') expect(p.x).toBeGreaterThanOrEqual(-0.00001);
      }
    }
  }
});
