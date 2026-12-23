// The mesh helpers every spell visual is built from: flat ground shapes,
// the additive-or-not basic material, and the delayed-zone telegraph (a
// dark contrast band under a hard rim, a faint fill, and a sweep disc the
// fuse grows). Shared because two builders now draw spells: the authored
// catalog (catalog.ts, code) and the look interpreter (looks.ts, data),
// and both must produce the same vocabulary of ground marks.

import * as THREE from 'three';

export function basicMat(
  color: number,
  opacity: number,
  additive = false,
): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({
    color,
    transparent: opacity < 1,
    opacity,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  mat.toneMapped = false;
  return mat;
}

export function flatRing(
  rIn: number,
  rOut: number,
  color: number,
  opacity: number,
  y: number,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.RingGeometry(rIn, rOut, 48), basicMat(color, opacity));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
  return mesh;
}

export function flatDisc(r: number, color: number, opacity: number, y: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(r, 40), basicMat(color, opacity));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
  return mesh;
}

// Keep the full warning inside the true radius. The ink along either
// edge holds the team colour against both pale paving and dark grass.
// Whiteout pulls a unit back when it crosses the rim on foot.
export function zoneBorder(radius: number, hostile: boolean, ally: number, pull = false) {
  const segments = 96;
  const width = pull ? 0.34 : 0.25;
  const geo = new THREE.RingGeometry(radius - width, radius, segments, 5);
  const vertices = geo.getAttribute('position');
  const colors = new THREE.BufferAttribute(new Float32Array(vertices.count * 3), 3);
  const ink = new THREE.Color(0x171424);
  const signal = new THREE.Color(hostile ? 0xff794e : ally);
  const bands = [ink, ink, signal, signal, ink, ink];
  for (let i = 0; i < vertices.count; i++) {
    const row = Math.floor(i / (segments + 1));
    const tip = pull && (i % (segments + 1)) % 8 === 0;
    const color = bands[row]!;
    colors.setXYZ(i, color.r, color.g, color.b);
    if (tip && row < 4) {
      const r = Math.hypot(vertices.getX(i), vertices.getY(i));
      const scale = 1 - (row === 3 ? 0.22 : 0.39) / r;
      vertices.setXY(i, vertices.getX(i) * scale, vertices.getY(i) * scale);
    }
  }
  geo.setAttribute('color', colors);
  const material = basicMat(0xffffff, 0.94);
  material.vertexColors = true;
  material.forceSinglePass = true;
  const ring = new THREE.Mesh(geo, material);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.1;
  ring.renderOrder = 5;
  return asSignal(ring);
}

// A danger ring or a team's mark: no skin repaints it (render/dye_object.ts).
export function asSignal<T extends THREE.Object3D>(object: T): T {
  object.userData.signal = true;
  return object;
}

// A warning telegraph for delayed zones: a dark contrast band under a hard
// colored rim (readable even on the glowing river), a faint fill, and a
// sweep disc the zoneTick grows with the fuse (the area must be readable
// the instant it appears; the sweep says how long is left).
export function telegraphZone(radius: number, rimColor: number, sweepColor: number): THREE.Group {
  const holder = new THREE.Group();
  // Each part of the warning is a signal; what a spell hangs on the holder
  // beside them is the spell's own, and painted.
  holder.add(asSignal(flatRing(radius - 0.52, radius + 0.14, 0x0a0a0a, 0.55, 0.09)));
  const rim = asSignal(flatRing(radius - 0.34, radius, rimColor, 0.95, 0.1));
  holder.add(rim);
  holder.add(asSignal(flatDisc(radius, rimColor, 0.14, 0.08)));
  const sweep = asSignal(flatDisc(radius, sweepColor, 0.34, 0.11));
  sweep.scale.setScalar(0.01);
  holder.add(sweep);
  holder.userData.rim = rim;
  holder.userData.sweep = sweep;
  return holder;
}

export function pulseRim(holder: THREE.Object3D, ageMs: number, urgency: number): void {
  const rim = holder.userData.rim as THREE.Mesh | undefined;
  if (!rim) return;
  const mat = rim.material as THREE.MeshBasicMaterial;
  // Never dip low: the pulse is a heartbeat, not a fade (readability rule).
  mat.opacity = 0.82 + 0.18 * Math.sin(ageMs * (0.008 + urgency * 0.02));
}

export function growSweep(holder: THREE.Object3D, progress: number): void {
  const sweep = holder.userData.sweep as THREE.Mesh | undefined;
  sweep?.scale.setScalar(Math.max(0.01, Math.min(1, progress)));
}
