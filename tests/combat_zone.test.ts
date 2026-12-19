import type * as THREE from 'three';
import { expect, it } from 'vitest';
import { buildZoneMesh } from '../src/render/ability_vfx';
import { SYLRA } from '../src/sim/content/champions/sylra';
import type { IWorld } from '../src/world_api';

it.each([null, 'sylra_Q'])('draws the true radius and distinguishes enemy zones for %s', (vfx) => {
  const world = { championDef: () => SYLRA } as unknown as IWorld;
  const colors = [false, true].map((hostile) => {
    const zone = buildZoneMesh({ vfx, radius: 3 }, world, 0x4455ff, hostile);
    expect(zone.children).toHaveLength(2);
    const [disc, rim] = zone.children as THREE.Mesh[];
    expect(rim!.renderOrder).toBeGreaterThan(disc!.renderOrder);
    expect(zone.userData.fill.depthWrite).toBe(false);
    for (const part of [disc!, rim!]) {
      part.geometry.computeBoundingSphere();
      expect(part.geometry.boundingSphere!.radius).toBeCloseTo(3);
    }
    return [...rim!.geometry.getAttribute('color').array];
  });
  expect(colors[0]).not.toEqual(colors[1]);
});
