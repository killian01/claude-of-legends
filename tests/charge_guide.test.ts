import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildChargeGuide } from '../src/render/vfx/charge_guide';
import { CHAMPIONS } from '../src/sim/content/champions';

describe('charge footprints', () => {
  const ground = (x: number, z: number) => 0.1 * x - 0.2 * z;
  const from = { x: 2, z: 5 };
  const east = { x: 7, z: 5 };
  it('rotates a cone from its tip and samples heights across the whole sector', () => {
    const guide = buildChargeGuide(
      'ashvyn_Q',
      { kind: 'cone', range: 8, halfAngle: Math.PI / 6, onHit: [] },
      true,
      ground,
    )!;
    guide.update(from, east, 0.42);
    const mesh = guide.group.children[0] as THREE.Mesh;
    const pos = mesh.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++)
      expect(pos.getY(i)).toBeCloseTo(ground(2 + pos.getX(i), 5 + pos.getZ(i)) + 0.146, 4);
    const bounds = () => new THREE.Box3().setFromObject(mesh, true);
    expect(bounds().min.x).toBeCloseTo(0);
    expect(bounds().max.x).toBeCloseTo(8);
    expect(bounds().max.z).toBeCloseTo(4);
    guide.update(from, { x: 2, z: 1 }, 0.85);
    expect(bounds().min.z).toBeCloseTo(-8);
    expect(bounds().max.x).toBeCloseTo(4);
  });
  it('centres a circular burst on the caster through the entire charge', () => {
    const guide = buildChargeGuide(
      'torv_W',
      { kind: 'burst', radius: 3, effects: [] },
      true,
      ground,
    )!;
    for (const progress of [0, 0.5, 1]) {
      guide.update(from, east, progress);
      const bounds = new THREE.Box3().setFromObject(guide.group, true);
      expect([bounds.min.x, bounds.max.x, bounds.min.z, bounds.max.z]).toEqual([-3, 3, -3, 3]);
    }
  });
  it('measures the incoming tidal wave from Maera’s spell', () => {
    const spec = CHAMPIONS.maera!.abilities.R.spec;
    if (spec.kind !== 'skillshot') throw new Error(spec.kind);
    const guide = buildChargeGuide('maera_R', spec, false, ground)!;
    guide.update(from, east, 0.33);
    const bounds = new THREE.Box3().setFromObject(guide.group, true);
    expect(bounds.max.x).toBeCloseTo(spec.range);
    expect(bounds.max.z).toBeCloseTo(spec.radius);
  });
});
