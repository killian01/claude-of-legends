// Shared by the runtime and the offline light bake. Positions are in
// glTF world space here, before the final reflection into game space.
import * as THREE from 'three';

// The terrace foundations share an object number with their parapet.
// Keep those courses in place when replacing the railings and bridge supports.
const runs = new Set([13, 49, 51, 52, 65, 66, 67, 68, 70, 73, 74, 75, 211, 216, 250, 251]);
export function replacedRailing(material: string): boolean {
  const match = /^WEB \| web_floor_(\d+) /.exec(material);
  if (!match) return false;
  const id = Number(match[1]);
  if ((id >= 5 && id <= 8) || id === 47) return /\| (FortressFace|Fortress|Gold)$/.test(material);
  if (id === 76 || id === 77) return !material.includes('Limestone');
  if (id === 58) return /\| (Gold|Obsidian|Amber)$/.test(material);
  if (id === 254 || id === 257) return /\| (FortressFace|Gold)$/.test(material);
  if (id === 209 || id === 214)
    return /\| (FortressFace|Gold|coeur saphir du sanctum)$/.test(material);
  return runs.has(id);
}

export function replacedCedar(name: string) {
  return /web_floor_59 .*\| (Fir(Light)? nuances du bosquet|ecorce striee des cypres)$/.test(name);
}

export function fitCourt(name: string, geometry: THREE.BufferGeometry, radius: number) {
  if (!/web_floor_(14|16) .*\| (FortressFace|Fortress|Limestone( concentrique)?)$/.test(name))
    return;
  geometry.computeBoundingBox();
  const p = geometry.boundingBox!.getCenter(new THREE.Vector3());
  const ratio = radius / 16;
  geometry.translate(-p.x, 0, -p.z).scale(ratio, 1, ratio).translate(p.x, 0, p.z);
}
