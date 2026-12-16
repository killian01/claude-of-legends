import * as THREE from 'three';
import type { VfxSystem } from '../vfx/system';
import { readFigure } from './mesh';
import data from './spells.json';

type Ornament = keyof typeof data.models;
const pool = new Map<Ornament, THREE.BufferGeometry>();

export function ornament(name: Ornament) {
  let geo = pool.get(name);
  if (!geo) {
    geo = readFigure(data.models[name], data.palette, 0).geo;
    pool.set(name, geo);
  }
  const translucent = name !== 'lantern';
  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: translucent,
    depthWrite: !translucent,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = name;
  mesh.userData.sharedGeo = true;
  return mesh;
}

// These ride the recipient, so an effect never shows a body's position
// through the fog. The ring of thorns tightens while the petals open up.
export function blessing(fx: VfxSystem, holder: THREE.Object3D, kind: 'crown' | 'halo' | 'snare') {
  const mesh = ornament(kind);
  const duration = kind === 'snare' ? 950 : kind === 'halo' ? 1280 : 880;
  fx.timed.attachTo(holder, mesh, duration, (age) => {
    const t = age / duration;
    const rise = 1 - (1 - Math.min(1, t * 4)) ** 3;
    const span = kind === 'snare' ? 1.31 - 0.38 * rise : 0.68 + 0.39 * rise;
    mesh.scale.set(span, rise, span);
    mesh.position.y = kind === 'crown' ? 1.9 + rise * 0.57 + t * 0.55 : 0.09;
    mesh.rotation.y = (kind === 'snare' ? -1 : 1) * (0.51 * rise + t * 0.36);
    mesh.material.opacity = 0.95 * (1 - Math.max(0, (t - 0.63) / 0.37));
  });
}
