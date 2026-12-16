import * as THREE from 'three';
import { wardenPart } from './figures/body';

function beacon() {
  const geometry = new THREE.CylinderGeometry(0.37, 1.32, 16, 24, 6, true);
  const positions = geometry.getAttribute('position');
  const colors = new THREE.BufferAttribute(new Float32Array(positions.count * 4), 4);
  for (let index = 0; index < positions.count; index++) {
    const fraction = (positions.getY(index) + 8) / 16;
    const fade = 0.23 * Math.sin(Math.PI * fraction) ** 2 * (1 - fraction);
    colors.setXYZW(index, 0.48, 0.08, 0.96, fade);
  }
  geometry.setAttribute('color', colors);
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
    }),
  );
  mesh.position.y = 8;
  mesh.userData.spin = true;
  return mesh;
}

export function buildWardenMesh(holder: THREE.Group) {
  const shell = wardenPart('shell');
  const head = wardenPart('mask');
  const beam = beacon();
  shell.position.y = 1.46;
  head.position.set(0, 1.65, 1.14);
  holder.add(shell, head, beam);
  const legs: { leg: THREE.Mesh; diagonal: number }[] = [];
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      const leg = wardenPart('paw');
      leg.position.set(side * 1.05, 1.34, end * 0.88);
      holder.add(leg);
      legs.push({ leg, diagonal: side * end });
    }
  }

  function pose(
    now: number,
    phase: number,
    walk: number,
    strike: number,
    fall = 0,
    rise = 1,
  ): void {
    const push = Math.sin(Math.PI * rise);
    const settle = 1 - rise;
    const breath = Math.sin(now * 0.0026);
    shell.position.y =
      1.46 + 0.045 * breath - 0.125 * strike - 0.78 * fall - 0.65 * settle + 0.114 * push;
    shell.rotation.z = Math.sin(phase) * 0.055 * walk + 0.18 * fall;
    head.position.y =
      1.65 + 0.06 * breath - 0.23 * strike - 0.56 * fall - 0.48 * settle + 0.245 * push;
    head.position.z = 1.14 + 0.24 * strike;
    head.rotation.x =
      -0.16 + 0.04 * breath + 0.34 * strike + 0.51 * fall + 0.44 * settle - 0.21 * push;
    beam.material.opacity = (0.87 + 0.13 * breath) * (1 - fall) * rise;
    beam.visible = fall < 1;
    shell.rotation.x = strike * 0.117 + 0.16 * fall;
    for (const { leg, diagonal } of legs) {
      leg.rotation.x = Math.sin(phase) * diagonal * walk * 0.218;
      const angle = leg.rotation.x;
      // The leading toe and back of the heel alternate as ground contacts.
      const toe = 1.338 * Math.cos(angle) + 0.816 * Math.sin(angle);
      const heel = 1.29 * Math.cos(angle) - 0.308 * Math.sin(angle);
      leg.position.y = Math.max(toe, heel) + Math.max(0, Math.cos(phase) * diagonal) * walk * 0.19;
      leg.scale.y = 1 - 0.28 * fall - 0.28 * settle;
      leg.position.y *= leg.scale.y;
    }
  }
  return { holder, barY: 5.95, pose };
}
