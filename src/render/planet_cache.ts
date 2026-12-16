import * as THREE from 'three';
import model from './planet_cache.json';

// Blender source in scripts/planet/build_cache.py. Keep the two meshes
// available synchronously for the stage warmup, with one draw per part.
// Colors multiply the per-drop tint supplied by PlanetMarks.
const finish: Record<string, number> = {
  SlateDark: 0x38435c,
  Bronze: 0x8c6854,
  Gold: 0xefca86,
  GoldLight: 0xfff0cc,
  Limestone: 0xffffff,
};

export function cacheGeometry(part: keyof typeof model): THREE.BufferGeometry {
  const mesh = model[part];
  const positions: number[] = [];
  const colors: number[] = [];
  for (const [paint, corners] of Object.entries(mesh.faces)) {
    const tint = new THREE.Color(finish[paint]);
    for (const i of corners) {
      for (let k = 0; k < 3; k++) positions.push(mesh.points[i * 3 + k]! / 1000);
      colors.push(tint.r, tint.g, tint.b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

// The back edge of the lid at the seam in the closed model.
export const CACHE_HINGE = new THREE.Vector3(0, 0.6, -0.414);
