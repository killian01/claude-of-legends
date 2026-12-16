import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildWardenMesh } from '../src/render/warden_shape';

describe('Warden figure', () => {
  it('keeps the beacon clear of the shadow pass and the body below its health bar', () => {
    const { holder, barY, pose } = buildWardenMesh(new THREE.Group());
    const body = holder.children.filter((mesh) => mesh.castShadow);
    const beacon = holder.children.find((mesh) => mesh.userData.spin) as THREE.Mesh;
    expect(holder.children).toHaveLength(7);
    expect(body).toHaveLength(6);
    expect(beacon.castShadow).toBe(false);
    expect((beacon.material as THREE.Material).depthWrite).toBe(false);
    for (const strike of [-0.22, 0, 1]) {
      pose(500, 0, 0, strike);
      const bounds = new THREE.Box3();
      for (const mesh of body) bounds.expandByObject(mesh);
      expect(bounds.min.y).toBeCloseTo(0, 1);
      expect(bounds.max.y).toBeLessThan(barY);
    }
  });

  it('moves opposite pairs of feet and returns to a planted stance after the strike', () => {
    const { holder, pose } = buildWardenMesh(new THREE.Group());
    const feet = holder.children.slice(-4);
    pose(0, Math.PI / 2, 1, 0);
    const rotations = feet.map((foot) => foot.rotation.x);
    expect(rotations[0]).toBeGreaterThan(0);
    expect(rotations[0]).toBe(rotations[3]);
    expect(rotations[1]).toBeLessThan(0);
    expect(rotations[1]).toBe(rotations[2]);
    const head = holder.children[1]!;
    const rest = head.position.z;
    pose(0, 0, 0, 1);
    expect(head.position.z).toBeGreaterThan(rest);
    pose(0, 0, 0, 0);
    expect(head.position.z).toBe(rest);
    expect(feet.every((foot) => foot.rotation.x === 0)).toBe(true);
  });
});
