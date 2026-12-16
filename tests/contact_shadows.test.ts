import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ContactShadows, footprint } from '../src/render/contact_shadows';
import { bendVertexShader } from '../src/render/planet_bend';

describe('contact shadows', () => {
  it('scales with the body and leaves the painted Sanctum alone', () => {
    const hero = footprint({ kind: 'champion', radius: 0.6 });
    expect(footprint({ kind: 'minion', radius: 0.4 })).toBeLessThan(hero);
    expect(footprint({ kind: 'tower', radius: 1 })).toBeGreaterThan(hero);
    expect(footprint({ kind: 'sanctum', radius: 4 })).toBe(0);
  });

  it('stays on the ground through a leap and fades out before the drop', () => {
    const shadows = new ContactShadows();
    shadows.begin(3);
    const point = new THREE.Vector3(10, 2, 20);
    shadows.add(point, 2, 1, 0);
    shadows.add(point.setY(3.6), 2, 1, 0.9);
    shadows.add(point.setY(10), 2, 1, 0.9);
    shadows.finish();
    const { geometry } = shadows.mesh;
    expect(geometry.instanceCount).toBe(2);
    const foot = geometry.getAttribute('foot');
    expect(foot.getY(1)).toBeCloseTo(foot.getY(0));
    const shape = geometry.getAttribute('shape');
    expect(shape.getZ(0)).toBe(1);
    expect(shape.getZ(1)).toBeCloseTo(0.5);
    expect(shape.getW(0)).toBe(0);
    expect(shape.getW(1)).toBeCloseTo(0.9);
    shadows.dispose();
  });

  it('follows the local slope and bends every corner on the planet', () => {
    const shadows = new ContactShadows();
    const hillside = (east: number, north: number) => east * 0.25 - north * 0.1;
    shadows.begin(1);
    shadows.add(new THREE.Vector3(4, 0.5, 5), 0.5, 1, 0, hillside);
    shadows.finish();
    const shape = shadows.mesh.geometry.getAttribute('shape');
    expect(shape.getX(0)).toBeCloseTo(0.25);
    expect(shape.getY(0)).toBeCloseTo(-0.1);
    expect(shadows.mesh.userData.chartFixed).toBe(true);
    expect(bendVertexShader(shadows.mesh.material.vertexShader)).toContain(
      'colBendMV(vec4(point, 1.0))',
    );
    shadows.dispose();
  });

  it('batches a crowd and clears the previous frame when visibility changes', () => {
    const shadows = new ContactShadows();
    const mesh = shadows.mesh;
    const point = new THREE.Vector3();
    shadows.begin(200);
    for (let index = 0; index < 200; index++) shadows.add(point.setX(index), 0, 1, 0);
    shadows.finish();
    expect(shadows.mesh).toBe(mesh);
    expect(mesh.geometry.instanceCount).toBe(200);
    expect(mesh.geometry.getAttribute('foot').getX(199)).toBe(199);
    expect(mesh.material.depthWrite).toBe(false);
    shadows.begin(1);
    shadows.add(point, 0, 0, 0);
    shadows.finish();
    expect(mesh.visible).toBe(false);
    expect(mesh.geometry.instanceCount).toBe(0);
    shadows.dispose();
  });
});
