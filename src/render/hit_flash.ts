// The blink a body gives when it is hit. It brightens the body in its own
// colours (the material's colour lifted, the texture and the shading kept)
// and no flat light added on top, so a struck champion flares and still
// reads as itself: a flat emissive over a dark painted body reads as a flat
// light-grey silhouette.
import type * as THREE from 'three';

export const HIT_FLASH_MS = 130;

type Flashable = THREE.MeshLambertMaterial | THREE.MeshToonMaterial;

// A material's own colours, kept once however many bodies flash it at once
// (bodies of one kind can share a material): the first to flash records
// them, the last to finish puts them back, exactly.
interface Original {
  color: THREE.Color;
  emissive: THREE.Color;
  holders: number;
}
const originals = new WeakMap<Flashable, Original>();

export type FlashMat = Flashable;

// The flash at k (1 when struck, 0 when over): how much the colour is
// lifted. Pure, so a test holds it.
export function hitFlashAt(k: number): number {
  const t = Math.min(1, Math.max(0, k));
  return 1 + 0.6 * t;
}

// The body's flashable materials, each counted as held until restored.
export function collectFlashMats(root: THREE.Object3D): FlashMat[] {
  const found = new Set<Flashable>();
  root.traverse((child) => {
    const mat = (child as THREE.Mesh).material as Flashable | undefined;
    const lambert = (mat as THREE.MeshLambertMaterial | undefined)?.isMeshLambertMaterial;
    const toon = (mat as THREE.MeshToonMaterial | undefined)?.isMeshToonMaterial;
    if (mat && (lambert || toon)) found.add(mat);
  });
  for (const mat of found) {
    const held = originals.get(mat);
    if (held) held.holders++;
    else
      originals.set(mat, { color: mat.color.clone(), emissive: mat.emissive.clone(), holders: 1 });
  }
  return [...found];
}

export function applyHitFlash(mats: readonly FlashMat[], k: number): void {
  const gain = hitFlashAt(k);
  for (const mat of mats) {
    const o = originals.get(mat);
    if (!o) continue;
    mat.color.copy(o.color).multiplyScalar(gain);
  }
}

export function restoreHitFlash(mats: readonly FlashMat[]): void {
  for (const mat of mats) {
    const o = originals.get(mat);
    if (!o) continue;
    mat.color.copy(o.color);
    mat.emissive.copy(o.emissive);
    o.holders--;
    if (o.holders <= 0) originals.delete(mat);
  }
}
