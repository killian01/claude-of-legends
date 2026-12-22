// The colors of a champion's body that say whose side it is on: the ring at
// its feet, and the cloth of a body made for it. Each is marked where the
// body is built (champions/assets.ts, champion_shapes.ts) and changed in
// place when the champion, or the viewer, changes sides (The Hunt), so the
// body keeps its clip and its programs. Pure over the scene graph.

import type * as THREE from 'three';

type Tinted = THREE.Material & { color?: THREE.Color };

// Marks a material as the side's color, `share` of it (a darker cloth).
export function teamTinted<T extends THREE.Material>(material: T, share = 1): T {
  material.userData.teamTint = share;
  return material;
}

// Every marked material under `root` in the new color.
export function retintTeam(root: THREE.Object3D, color: number): void {
  root.traverse((o) => {
    const held = (o as THREE.Mesh).material as Tinted | Tinted[] | undefined;
    for (const m of Array.isArray(held) ? held : held ? [held] : []) {
      const share = m.userData.teamTint as number | undefined;
      if (share !== undefined && m.color) m.color.setHex(color).multiplyScalar(share);
    }
  });
}
