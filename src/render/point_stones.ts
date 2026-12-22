// The stones that stand at the heart of a point of Hold the Points
// (docs/design/thornfray.md): the cairn modelled in Blender by
// scripts/build_cairn.py, its crown ('light_crown') in the color of the side
// that holds it. Loaded once, its materials made the planet's: 'light*'
// unlit in its color, the rest lit. Until it lands (or if it fails) a point
// keeps its ring and its column. Asked for at the round's start, whose
// countdown covers a file this small.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export const STONES_URL = '/models/effects/cairn.glb';
export const STONES_SCALE = 2.5;
// The column rises from inside the crown, so the stones stay in sight.
export const STONES_COLUMN_LIFT_M = 2.8;
export const STONES_CROWN = 'light_crown';

// The planet's materials for a loaded body: light unlit, the rest lit.
export function planetMaterial(m: THREE.Material): THREE.Material {
  const color = (m as THREE.MeshStandardMaterial).color?.clone() ?? new THREE.Color(0xffffff);
  if (m.name.startsWith('light')) {
    return new THREE.MeshBasicMaterial({ color, fog: false, name: m.name });
  }
  return new THREE.MeshLambertMaterial({ color, name: m.name });
}

let loading: Promise<THREE.Object3D | null> | null = null;

export function loadStones(): Promise<THREE.Object3D | null> {
  loading ??= new GLTFLoader()
    .loadAsync(STONES_URL)
    .then((gltf) => {
      gltf.scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const made = mats.map(planetMaterial);
        for (const old of mats) old.dispose();
        mesh.material = Array.isArray(mesh.material) ? made : made[0]!;
        mesh.frustumCulled = false;
      });
      return gltf.scene as THREE.Object3D;
    })
    .catch((error: unknown) => {
      console.warn('The point stones failed to load:', error);
      return null;
    });
  return loading;
}

// A point's own copy, and its crown's materials, which take its color.
export function stonesCopy(stones: THREE.Object3D): {
  body: THREE.Object3D;
  crowns: THREE.MeshBasicMaterial[];
} {
  const body = stones.clone();
  body.matrixAutoUpdate = false;
  const crowns: THREE.MeshBasicMaterial[] = [];
  const own = (mat: THREE.Material): THREE.Material => {
    if (mat.name !== STONES_CROWN) return mat;
    const copy = (mat as THREE.MeshBasicMaterial).clone();
    crowns.push(copy);
    return copy;
  };
  body.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(own) : own(mesh.material);
  });
  return { body, crowns };
}
