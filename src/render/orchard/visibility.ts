import * as THREE from 'three';

// Each plant species is a single batch spanning both forests. Keep the
// authored transforms apart from the visible prefix sent to the GPU.
export function plantVisibility(plants: THREE.Group): (camera: THREE.Camera) => void {
  const batches: Array<{
    mesh: THREE.InstancedMesh;
    transforms: Float32Array;
    bounds: THREE.Sphere[];
    visible: Int32Array;
  }> = [];
  const matrix = new THREE.Matrix4();
  plants.traverse((mesh) => {
    if (!(mesh instanceof THREE.InstancedMesh)) return;
    mesh.geometry.computeBoundingSphere();
    const bounds = Array.from({ length: mesh.count }, (_, i) => {
      mesh.getMatrixAt(i, matrix);
      return mesh.geometry.boundingSphere!.clone().applyMatrix4(matrix);
    });
    const transforms = new Float32Array(mesh.instanceMatrix.array);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    batches.push({ mesh, transforms, bounds, visible: new Int32Array(mesh.count).fill(-1) });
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
    for (const { mesh, transforms, bounds, visible } of batches) {
      clip.multiplyMatrices(projection, mesh.matrixWorld);
      frustum.setFromProjectionMatrix(clip);
      let count = 0;
      let dirty = false;
      for (let i = 0; i < bounds.length; i++) {
        if (!frustum.intersectsSphere(bounds[i]!)) continue;
        if (visible[count] !== i) {
          visible[count] = i;
          for (let k = 0; k < 16; k++)
            mesh.instanceMatrix.array[count * 16 + k] = transforms[i * 16 + k]!;
          dirty = true;
        }
        count++;
      }
      mesh.count = count;
      mesh.visible = count > 0;
      if (dirty) mesh.instanceMatrix.needsUpdate = true;
    }
  };
}
