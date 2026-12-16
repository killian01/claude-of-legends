// The rings' creatures as figures (CONTEXT.md: Pyrefang, Voidmaul), built
// like the Warden's: a few flat-shaded primitives, an emissive accent in
// the aspect's color, and a beacon of that color above, so the creature and
// what it carries read from anywhere nearby. Two silhouettes: the Pyrefang
// lean and forward, a spine of embers and a trail behind; the Voidmaul low
// and massive, black veined with light, a great maul at its side. The
// Ascendant (CONTEXT.md) is the same silhouette a third bigger, its
// accent in the Wrath's white-violet, a spinning halo of shards above its
// back, so the fourth rise reads as another creature from across the
// ring. Each figure is the stand-in until its rigged model
// loads (creatures/*_visual.ts), which replaces the body and keeps
// the beacon and the halo.

import * as THREE from 'three';
import type { Unit } from '../sim/unit';
import { aspectColor } from './aspect_colors';
import { VOIDMAUL_REST_HEIGHT, VOIDMAUL_SCALE } from './creatures/voidmaul_visual';

export interface CreatureFigure {
  holder: THREE.Group;
  barY: number;
  // The body alone, without the beacon or the halo: what a rigged model
  // replaces (creatures/*_visual.ts).
  body?: THREE.Group;
}

function beaconOf(color: number, y = 8): THREE.Mesh {
  const beacon = new THREE.Mesh(
    new THREE.CylinderGeometry(0.7, 1.2, 16, 6, 1, true),
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  beacon.position.y = y;
  beacon.userData.spin = true;
  return beacon;
}

function glowOf(color: number, intensity: number): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({
    color,
    emissive: color,
    emissiveIntensity: intensity,
    flatShading: true,
  });
}

// The Pyrefang: a low predator stretched along its stride, a wedge of a
// head, four splayed legs, a ridge of ember spikes down the spine and a
// trail of embers tapering behind it.
function pyrefang(holder: THREE.Group, accent: number): CreatureFigure {
  const hide = new THREE.MeshLambertMaterial({ color: 0x3a1c14, flatShading: true });
  const figure = new THREE.Group();
  holder.add(figure);
  const ember = glowOf(accent, 0.75);
  const body = new THREE.Mesh(new THREE.IcosahedronGeometry(1.0, 0), hide);
  body.position.y = 1.1;
  body.scale.set(0.85, 0.8, 1.7);
  figure.add(body);
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.3, 5), hide);
  head.position.set(0, 1.25, 1.9);
  head.rotation.x = Math.PI / 2;
  figure.add(head);
  for (const side of [-1, 1]) {
    const fang = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.45, 4), ember);
    fang.position.set(side * 0.22, 1.0, 2.35);
    fang.rotation.x = Math.PI;
    figure.add(fang);
    for (const front of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 1.0, 5), hide);
      leg.position.set(side * 0.7, 0.5, front * 0.9);
      leg.rotation.z = -side * 0.25;
      figure.add(leg);
    }
  }
  for (let i = 0; i < 5; i++) {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.9 - i * 0.12, 4), ember);
    spike.position.set(0, 1.85 - i * 0.08, 1.0 - i * 0.55);
    spike.rotation.x = -0.45;
    figure.add(spike);
  }
  for (let i = 0; i < 4; i++) {
    const trail = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28 - i * 0.05, 0), ember);
    trail.position.set(0, 1.0 - i * 0.12, -1.9 - i * 0.55);
    figure.add(trail);
  }
  holder.add(beaconOf(accent));
  holder.scale.setScalar(1.05);
  // Leave the neck and its lit spine clear at the play camera angle.
  return { holder, barY: 11.5, body: figure };
}

// The bar and the beacon ride over the Voidmaul's rigged model, which
// towers over its stand-in: the model's rest height times its scale, and a
// margin for the crest's rise in the Spawn's bellow and for the steep
// camera, under which the back of so deep a body draws above its crown.
const VOIDMAUL_BAR_Y = VOIDMAUL_REST_HEIGHT * VOIDMAUL_SCALE * 1.45;

// The Voidmaul: a slab of a body close to the ground, four pillar legs, a
// blunt head sunk into the shoulders, veins of light across the hide, and
// the maul held low at its right side, its head glowing at the seams.
function voidmaul(holder: THREE.Group, accent: number, ascendant = false): CreatureFigure {
  const figure = new THREE.Group();
  holder.add(figure);
  // The hide glows faintly with the accent; the Wrath's near-white would
  // wash the whole slab pale, so the Ascendant keeps its void black and
  // lets the veins carry the color.
  const hide = new THREE.MeshLambertMaterial({
    color: 0x16122a,
    emissive: accent,
    emissiveIntensity: ascendant ? 0.05 : 0.18,
    flatShading: true,
  });
  const vein = glowOf(accent, 0.8);
  const body = new THREE.Mesh(new THREE.IcosahedronGeometry(1.35, 0), hide);
  body.position.y = 1.5;
  body.scale.set(1.35, 0.95, 1.25);
  figure.add(body);
  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.6, 0), hide);
  head.position.set(0, 1.9, 1.35);
  head.scale.set(1.1, 0.8, 1);
  figure.add(head);
  for (const side of [-1, 1]) {
    for (const front of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.4, 1.2, 6), hide);
      leg.position.set(side * 1.05, 0.6, front * 0.85);
      figure.add(leg);
    }
    const veinBar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 2.2), vein);
    veinBar.position.set(side * 0.75, 2.35, 0.1);
    veinBar.rotation.y = side * 0.18;
    figure.add(veinBar);
  }
  const eyes = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.12, 0.12), vein);
  eyes.position.set(0, 2.0, 1.9);
  figure.add(eyes);
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 2.6, 6), hide);
  handle.position.set(1.9, 1.3, -0.2);
  handle.rotation.z = 0.35;
  figure.add(handle);
  const maulHead = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 1.3), hide);
  maulHead.position.set(2.35, 2.5, -0.2);
  maulHead.rotation.z = 0.35;
  figure.add(maulHead);
  const seam = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.14, 1.35), vein);
  seam.position.copy(maulHead.position);
  seam.rotation.z = 0.35;
  figure.add(seam);
  holder.add(beaconOf(accent, VOIDMAUL_BAR_Y + 1.6));
  holder.scale.setScalar(1.1);
  return { holder, barY: VOIDMAUL_BAR_Y, body: figure };
}

// How much bigger an Ascendant stands than its creature.
const ASCENDANT_SCALE = 1.35;

// The halo: a ring of light tilted over the body with six shards set
// around it, spinning with the beacon (userData.spin), in the Wrath's
// color. Placed at the creature's bar height before the scale-up, so it
// sits just over the back on either silhouette.
function ascend(holder: THREE.Group, figure: CreatureFigure, accent: number): CreatureFigure {
  const light = glowOf(accent, 1.0);
  const halo = new THREE.Group();
  halo.position.y = figure.barY - 0.9;
  halo.userData.spin = true;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.09, 6, 24), light);
  ring.rotation.x = Math.PI / 2;
  halo.add(ring);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const shard = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.7, 4), light);
    shard.position.set(Math.cos(a) * 1.5, 0.35, Math.sin(a) * 1.5);
    shard.rotation.z = Math.cos(a) * 0.35;
    shard.rotation.x = -Math.sin(a) * 0.35;
    halo.add(shard);
  }
  holder.add(halo);
  holder.scale.multiplyScalar(ASCENDANT_SCALE);
  return { holder, barY: figure.barY * ASCENDANT_SCALE + 0.4, body: figure.body };
}

// Builds the creature's figure into `holder`. The caller enables shadows
// and collects the beacon as a spinner, like it does for the Warden.
export function buildCreatureMesh(u: Readonly<Unit>, holder: THREE.Group): CreatureFigure {
  const accent = aspectColor(u.aspect, u.ascendant).hex;
  const figure =
    u.creatureId === 'voidmaul' ? voidmaul(holder, accent, u.ascendant) : pyrefang(holder, accent);
  return u.ascendant ? ascend(holder, figure, accent) : figure;
}
