// The four silhouettes use the same stats on the wire and offline.
// Bake the rigid pieces together once per team and kind. Each minion
// can lean and flash independently, with one body draw per pass.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Unit } from '../sim/unit';

export interface MinionMesh {
  holder: THREE.Group;
  body: THREE.Object3D;
  barY: number;
}

type Kind = 'vanguard' | 'siege' | 'caster' | 'melee';
const BAR_Y = { vanguard: 2.6, siege: 2, caster: 1.8, melee: 1.8 };
const bodies = new Map<string, THREE.BufferGeometry>();

function sculpt(kind: Kind, team: number): THREE.BufferGeometry {
  const cloth = new THREE.Color(team);
  const shade = cloth.clone().multiplyScalar(0.38);
  const steel = new THREE.Color(0x26374c);
  const gold = new THREE.Color(0xe4b35e);
  const silver = new THREE.Color(0xc5deed);
  const light = cloth.clone().lerp(new THREE.Color(0xffffff), 0.65).multiplyScalar(2);
  const parts: THREE.BufferGeometry[] = [];

  function add(
    shape: THREE.BufferGeometry,
    color: THREE.Color,
    x: number,
    y: number,
    z: number,
  ): void {
    const geo = shape.index ? shape.toNonIndexed() : shape;
    if (geo !== shape) shape.dispose();
    geo.deleteAttribute('uv');
    geo.computeVertexNormals();
    geo.translate(x, y, z);
    const count = geo.getAttribute('position').count;
    const colors = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    for (let i = 0; i < count; i++) colors.setXYZ(i, color.r, color.g, color.b);
    geo.setAttribute('color', colors);
    parts.push(geo);
  }

  // A pair of lit eyes under the brow, a high collar and a team crest.
  function mask(y: number, z: number, size: number): void {
    add(new THREE.IcosahedronGeometry(size, 0), steel, 0, y, z);
    for (const sign of [-1, 1]) {
      add(
        new THREE.BoxGeometry(size * 0.35, size * 0.19, size * 0.24),
        light,
        sign * size * 0.32,
        y,
        z + size * 0.81,
      );
    }
    add(new THREE.CylinderGeometry(size, size * 1.2, size * 0.24, 8), gold, 0, y + size * 0.35, z);
    add(new THREE.ConeGeometry(size * 1.16, size * 1.4, 8), cloth, 0, y + size * 1.16, z);
  }

  if (kind === 'vanguard') {
    add(new THREE.CylinderGeometry(0.73, 0.52, 1.38, 8), cloth, 0, 0.94, 0);
    add(new THREE.CylinderGeometry(0.62, 0.6, 0.15, 8), gold, 0, 0.75, 0);
    add(new THREE.OctahedronGeometry(0.23), light, 0, 1.3, 0.6);
    mask(1.86, 0.22, 0.34);
    for (const side of [-1, 1]) {
      add(new THREE.IcosahedronGeometry(0.43), shade, side * 0.75, 1.51, 0);
      add(new THREE.CylinderGeometry(0.38, 0.42, 0.11, 8), gold, side * 0.75, 1.52, 0);
      add(new THREE.IcosahedronGeometry(0.32), steel, side * 0.85, 0.74, 0.26);
      add(new THREE.ConeGeometry(0.15, 0.53, 5), silver, side * 0.75, 2, 0);
    }
  } else if (kind === 'siege') {
    add(new THREE.BoxGeometry(1, 0.8, 0.9), cloth, 0, 0.6, 0);
    add(new THREE.BoxGeometry(1.06, 0.12, 0.96), gold, 0, 0.74, 0);
    add(new THREE.IcosahedronGeometry(0.48), shade, 0, 1.22, -0.29);
    add(new THREE.OctahedronGeometry(0.24), light, 0, 1.62, -0.29);
    mask(1.15, 0.33, 0.23);
    for (const side of [-1, 1]) {
      add(new THREE.BoxGeometry(0.29, 0.72, 0.54), steel, side * 0.65, 0.51, 0.04);
      add(new THREE.IcosahedronGeometry(0.29), gold, side * 0.65, 0.93, 0.04);
    }
  } else if (kind === 'caster') {
    add(new THREE.CylinderGeometry(0.19, 0.43, 0.96, 7), cloth, 0, 0.57, 0);
    add(new THREE.CylinderGeometry(0.41, 0.44, 0.09, 7), gold, 0, 0.15, 0);
    add(new THREE.CylinderGeometry(0.14, 0.36, 0.3, 7), shade, 0, 0.94, 0);
    mask(1.18, 0.04, 0.24);
    add(new THREE.CylinderGeometry(0.044, 0.044, 1.15, 5), gold, 0.43, 0.78, 0.12);
    add(new THREE.OctahedronGeometry(0.17), light, 0.43, 1.41, 0.12);
  } else {
    add(new THREE.CapsuleGeometry(0.29, 0.4, 3, 7), cloth, 0, 0.62, 0);
    add(new THREE.CylinderGeometry(0.28, 0.34, 0.23, 8), shade, 0, 0.34, 0);
    mask(1.1, 0.04, 0.25);
    for (const side of [-1, 1]) {
      add(new THREE.IcosahedronGeometry(0.2), shade, side * 0.31, 0.89, 0);
    }
    add(
      new THREE.OctahedronGeometry(0.12).scale(1, 3.9, 0.65).rotateZ(0.32),
      silver,
      0.44,
      0.97,
      0.2,
    );
    add(
      new THREE.CylinderGeometry(0.29, 0.29, 0.12, 8).rotateX(Math.PI / 2),
      gold,
      -0.37,
      0.71,
      0.28,
    );
    add(
      new THREE.CylinderGeometry(0.23, 0.23, 0.1, 8).rotateX(Math.PI / 2),
      cloth,
      -0.37,
      0.71,
      0.35,
    );
  }
  const geometry = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  if (!geometry) throw new Error('incompatible minion geometry');
  return geometry;
}

export function buildMinionMesh(u: Readonly<Unit>, teamColor: number): MinionMesh {
  const range = u.stats.attackRange;
  const kind =
    u.radius >= 0.75 ? 'vanguard' : range <= 2 ? 'melee' : range <= 5 ? 'siege' : 'caster';
  const key = `${kind}:${teamColor}`;
  let geometry = bodies.get(key);
  if (!geometry) {
    geometry = sculpt(kind, teamColor);
    bodies.set(key, geometry);
  }
  const holder = new THREE.Group();
  const body = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true }));
  body.userData.sharedGeo = true;
  holder.add(body);
  return { holder, body, barY: BAR_Y[kind] };
}
