// Fixed socket and pivoting body from scripts/orchard/range.py. The
// practice post's HP refills on overkill so the hit time matters too.
import * as THREE from 'three';
import type { Unit } from '../sim/unit';
import { readFigure } from './figures/mesh';
import range from './figures/range.json';
import type { VfxSystem } from './vfx/system';

type Part = keyof typeof range.models;
const pool = new Map<Part, THREE.BufferGeometry>();

function part(name: Part) {
  let geo = pool.get(name);
  if (!geo) {
    geo = readFigure(range.models[name], range.palette, 0).geo;
    pool.set(name, geo);
  }
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.name = name;
  mesh.userData.sharedGeo = true;
  return mesh;
}

export function buildPostMesh(u: Readonly<Unit>, holder: THREE.Group) {
  const plated = u.postKind === 'plated';
  const face = part(plated ? 'plated' : 'bare');
  // The Range uses the fixed camera on the negative side of sim z.
  face.rotation.y = Math.PI;
  face.position.y = 0.39;
  holder.add(part(plated ? 'platedFoot' : 'bareFoot'), face);
  let struckAt = -Infinity;
  let previous = u.lastDamagedAt;
  const post = {
    sync(unit: Readonly<Unit>, lostHp: number, now: number, fx: VfxSystem) {
      const hit = unit.lastDamagedAt > previous || lostHp >= 1;
      previous = unit.lastDamagedAt;
      if (!holder.visible) {
        struckAt = -Infinity;
        return;
      }
      if (!hit || now - struckAt < 85) return;
      struckAt = now;
      const { x, z } = unit.pos;
      fx.sparkBurst(
        x,
        1.87,
        z - (plated ? 0.97 : 0.87),
        plated ? 0xa9dfff : 0xffbc62,
        plated ? 7 : 5,
        plated ? 4.5 : 3.1,
        { life: 0.25, size: plated ? 0.25 : 0.2, up: 2.55, gravity: 17 },
      );
      fx.onSound(plated ? 'chain' : 'blunt', x, z);
    },
    tick(now: number) {
      const t = (now - struckAt) / (plated ? 235 : 355);
      // A stiff metal rebound and slower timber flex, both at the socket.
      const bend = t >= 0 && t < 1 ? Math.sin(2 * Math.PI * t) * (1 - t) ** 2 : 0;
      face.rotation.x = (plated ? 0.125 : 0.31) * bend;
    },
  };
  return { holder, barY: 3.45, post };
}
