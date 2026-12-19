import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { sceneryVisibility } from '../src/render/orchard/visibility';

function overhead(z: number, reach: number) {
  const camera = new THREE.OrthographicCamera(-reach, reach, reach, -reach, 0.1, 100);
  camera.up.set(0, 0, -1);
  camera.position.set(0, 40, z);
  camera.lookAt(0, 0, z);
  camera.updateMatrixWorld(true);
  return camera;
}

describe('Orchard visibility', () => {
  it('keeps crossed strip edges visible and restores the entire mesh on zoom out', () => {
    const root = new THREE.Group();
    root.scale.z = -1;
    root.position.z = 40;
    const geo = new THREE.BufferGeometry();
    // Unsorted triangles. The third one reaches into the first one's view
    // even though its centre is 10 metres away.
    geo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [
          -1, 0, 0, 0, 0, 1, 1, 0, 0, -1, 0, -20, 0, 0, -19, 1, 0, -20, -1, 0, 15, 0, 0, 0, 1, 0,
          15, -1, 0, 31, 0, 0, 32, 1, 0, 31,
        ],
        3,
      ),
    );
    geo.setIndex(Array.from({ length: 12 }, (_, i) => i));
    const original = geo.index!;
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ name: 'terre mousse' }));
    root.add(mesh);
    root.updateMatrixWorld(true);
    const update = sceneryVisibility(root);
    const corners = () =>
      Array.from(
        geo.index!.array.slice(geo.drawRange.start, geo.drawRange.start + geo.drawRange.count),
      );
    const sorted = geo.index!;
    update(overhead(40, 2));
    expect(corners()).toEqual([0, 1, 2, 6, 7, 8]);
    update(overhead(60, 2));
    expect(corners()).toEqual([3, 4, 5]);
    update(overhead(100, 2));
    expect(corners()).toEqual([]);
    update(overhead(40, 50));
    expect(corners()).toEqual([3, 4, 5, 0, 1, 2, 6, 7, 8, 9, 10, 11]);
    expect(geo.index).toBe(sorted);
    expect(sorted.version).toBe(0);
    expect(Array.from(original.array)).toEqual(Array.from({ length: 12 }, (_, i) => i));
  });

  it('matches an exhaustive sphere test across grid edges, jumps and skipped uploads', () => {
    const root = new THREE.Group();
    const mesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(),
      new THREE.MeshBasicMaterial(),
      257,
    );
    const matrices = Array.from({ length: mesh.count }, (_, i) => {
      const m = new THREE.Matrix4().makeScale(1, 1, 1 + (i % 5));
      m.setPosition(((i * 11) % 23) - 11, 0, ((i * 37) % 201) - 100);
      mesh.setMatrixAt(i, m);
      return m;
    });
    root.add(mesh);
    root.position.z = 17;
    root.scale.z = -1;
    root.updateMatrixWorld(true);
    const update = sceneryVisibility(root);
    const gpu = new Float32Array(mesh.instanceMatrix.array);
    const clip = new THREE.Matrix4();
    const view = new THREE.Frustum();
    for (const [i, z] of [0, 78, -22, 35, 100, 180, 0, 17, -56, 30, 17].entries()) {
      const camera = overhead(z, i === 3 ? 150 : 8);
      update(camera);
      view.setFromProjectionMatrix(
        clip
          .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
          .multiply(mesh.matrixWorld),
      );
      const expected = matrices.filter((m) =>
        view.intersectsSphere(mesh.geometry.boundingSphere!.clone().applyMatrix4(m)),
      );
      expect(mesh.count).toBe(expected.length);
      expect(mesh.visible).toBe(expected.length > 0);
      if (i % 2 && i !== 3) continue;
      for (const { start, count } of mesh.instanceMatrix.updateRanges)
        gpu.set(mesh.instanceMatrix.array.subarray(start, start + count), start);
      mesh.instanceMatrix.clearUpdateRanges();
      expect(Array.from(gpu.slice(0, mesh.count * 16))).toEqual(
        expected.flatMap((m) => m.elements),
      );
    }
  });

  it('uploads only the slots that changed when a new instance enters at the end', () => {
    const root = new THREE.Group();
    const batch = new THREE.InstancedMesh(
      new THREE.BoxGeometry(),
      new THREE.MeshBasicMaterial(),
      3,
    );
    for (let i = 0; i < 3; i++)
      batch.setMatrixAt(i, new THREE.Matrix4().makeTranslation(0, 0, i * 5));
    root.add(batch);
    root.updateMatrixWorld(true);
    const update = sceneryVisibility(root);
    update(overhead(0, 6));
    expect(batch.count).toBe(2);
    batch.instanceMatrix.clearUpdateRanges();
    update(overhead(0, 11));
    expect(batch.instanceMatrix.updateRanges).toEqual([{ start: 32, count: 16 }]);
  });
});
