import * as THREE from 'three';

// Releases the GPU resources of a removed object tree; geometries flagged
// userData.sharedGeo are pooled and survive.
export function disposeDeep(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    const c = child as THREE.Mesh & THREE.Sprite & { isMesh?: boolean; isSprite?: boolean };
    if (c.isMesh || child instanceof THREE.Points) {
      if (child instanceof THREE.InstancedMesh) child.dispose();
      if (!child.userData.sharedGeo) (c.geometry as THREE.BufferGeometry | undefined)?.dispose();
      const mat = c.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) for (const m of mat) m.dispose();
      else mat?.dispose();
    } else if (c.isSprite) {
      const mat = c.material as THREE.SpriteMaterial | undefined;
      // Sprites flagged sharedMap ride a pooled texture (mark pips).
      if (!child.userData.sharedMap) mat?.map?.dispose();
      mat?.dispose();
    }
    // Rigged champion clones carry per-clone skeletons whose bone textures
    // the material/geometry sweep above never reaches.
    const skinned = child as THREE.SkinnedMesh;
    if (skinned.isSkinnedMesh) skinned.skeleton.dispose();
  });
}
