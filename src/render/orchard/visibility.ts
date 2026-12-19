import * as THREE from 'three';
import { groundBands } from './ground_bands';

// Small batches are faster to test directly. The large ones use at most
// eight cells along either horizontal axis in the mesh's local frame.
const GRID_SIZE = 8;
const MIN_GRID_INSTANCES = 96;

// Reject whole patches of the larger batches before testing the individual
// spheres. Keep the original order so a returning pan reuses the same slots.
function patches(bounds: THREE.Sphere[]) {
  if (bounds.length < MIN_GRID_INSTANCES) return null;
  const cells = new Map<number, { box: THREE.Box3; ids: number[] }>();
  const span = new THREE.Box3();
  for (const sphere of bounds) span.expandByPoint(sphere.center);
  const step = Math.max(span.max.x - span.min.x, span.max.z - span.min.z) / GRID_SIZE;
  if (!step) return null;
  const scratch = new THREE.Box3();
  for (const [i, sphere] of bounds.entries()) {
    const x = Math.floor((sphere.center.x - span.min.x) / step);
    const z = Math.floor((sphere.center.z - span.min.z) / step);
    const key = Math.min(x, GRID_SIZE - 1) * GRID_SIZE + Math.min(z, GRID_SIZE - 1);
    let cell = cells.get(key);
    if (!cell) {
      cell = { box: new THREE.Box3(), ids: [] };
      cells.set(key, cell);
    }
    cell.box.union(sphere.getBoundingBox(scratch));
    cell.ids.push(i);
  }
  return { cells: [...cells.values()], mask: new Uint32Array(Math.ceil(bounds.length / 32)) };
}

// Vegetation and ironwork use batches spanning the whole map. Keep the
// authored transforms apart from the visible prefix sent to the GPU.
export function sceneryVisibility(root: THREE.Group): (camera: THREE.Camera) => void {
  const surfaces: { mesh: THREE.Mesh; update: (view: THREE.Frustum) => void }[] = [];
  const batches: Array<{
    mesh: THREE.InstancedMesh;
    transforms: Float32Array;
    bounds: THREE.Sphere[];
    grid: ReturnType<typeof patches>;
    visible: Int32Array;
  }> = [];
  const matrix = new THREE.Matrix4();
  root.traverse((mesh) => {
    if (!(mesh instanceof THREE.InstancedMesh)) {
      // Only opaque, static ground batches. Shadow casters must also be
      // complete for the sun's view, which extends beyond the camera.
      if (
        mesh instanceof THREE.Mesh &&
        mesh.parent === root &&
        !mesh.castShadow &&
        !Array.isArray(mesh.material) &&
        !mesh.material.transparent &&
        /terre mousse|nervures du sous-bois|tiges vegetales/.test(mesh.material.name)
      ) {
        const update = groundBands(mesh.geometry);
        if (update) surfaces.push({ mesh, update });
      }
      return;
    }
    mesh.geometry.computeBoundingSphere();
    const bounds = Array.from({ length: mesh.count }, (_, i) => {
      mesh.getMatrixAt(i, matrix);
      return mesh.geometry.boundingSphere!.clone().applyMatrix4(matrix);
    });
    const transforms = new Float32Array(mesh.instanceMatrix.array);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    batches.push({
      mesh,
      transforms,
      bounds,
      grid: patches(bounds),
      visible: new Int32Array(mesh.count).fill(-1),
    });
  });

  const clip = new THREE.Matrix4();
  const projection = new THREE.Matrix4();
  const frustum = new THREE.Frustum();
  const previous = new THREE.Matrix4();
  let ready = false;
  return (camera) => {
    projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (ready && projection.equals(previous)) return;
    ready = true;
    previous.copy(projection);
    for (const { mesh, update } of surfaces) {
      clip.multiplyMatrices(projection, mesh.matrixWorld);
      frustum.setFromProjectionMatrix(clip);
      update(frustum);
    }
    for (const { mesh, transforms, bounds, grid, visible } of batches) {
      clip.multiplyMatrices(projection, mesh.matrixWorld);
      frustum.setFromProjectionMatrix(clip);
      let count = 0;
      if (grid) {
        // One bit per instance, allowing a single comparison to skip 32
        // consecutive instances without disturbing the authored order.
        grid.mask.fill(0);
        for (const cell of grid.cells) {
          if (!frustum.intersectsBox(cell.box)) continue;
          for (const i of cell.ids) grid.mask[i >>> 5]! |= 1 << (i & 31);
        }
      }
      let first = Infinity;
      let end = 0;
      for (let i = 0; i < bounds.length; i++) {
        if (grid) {
          const mask = grid.mask[i >>> 5]!;
          if (mask === 0) {
            i += 31 - (i & 31);
            continue;
          }
          if (!(mask & (1 << (i & 31)))) continue;
        }
        if (!frustum.intersectsSphere(bounds[i]!)) continue;
        if (visible[count] !== i) {
          visible[count] = i;
          for (let k = 0; k < 16; k++)
            mesh.instanceMatrix.array[count * 16 + k] = transforms[i * 16 + k]!;
          first = Math.min(first, count);
          end = count + 1;
        }
        count++;
      }
      mesh.count = count;
      mesh.visible = count > 0;
      if (end > first) {
        // Keep any pending writes if the previous draw skipped its upload.
        let start = first * 16;
        let limit = end * 16;
        for (const range of mesh.instanceMatrix.updateRanges) {
          start = Math.min(start, range.start);
          limit = Math.max(limit, range.start + range.count);
        }
        mesh.instanceMatrix.clearUpdateRanges();
        mesh.instanceMatrix.addUpdateRange(start, limit - start);
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
  };
}
