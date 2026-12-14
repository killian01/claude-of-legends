// Dain's Emberfall, built in Blender (scripts/build_dain_effects.py): the
// comet that falls over the fuse and the eruption where it lands. Authored
// in world units at the sim's radius (6, the stunning heart 2.2), so what
// bursts is what hits. The simulation owns the zone, its fuse and damage;
// these are visual only.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ramp, setMorphPose } from './sylra_fx';
import type { VfxSystem } from './system';

export const EMBERFALL_FILE = 'dain_emberfall.glb';
// The file's own numbers, held to the sim's by tests/dain_effects.test.ts.
export const EMBERFALL_AUTHORED_RADIUS = 6;
export const EMBERFALL_POSES = { spikes: 8, column: 10, shards: 20 } as const;
// The whole eruption, in ms: the spikes stand over a second, then sink, so
// the fight they ring is seen again.
export const ERUPTION_MS = 2000;
const FPS = 24;
const FLAME = 0xff7a24;
const CORE = 0xffe2a8;
const MAGMA = 0xff8a2a;
// The comet comes in from +X high up (the zone's fall); its tail leans back
// along that path.
const COMET_LEAN = -Math.atan2(9, 42);

let template: THREE.Group | undefined;
let loading: Promise<void> | undefined;

export function preloadDainEffects(): Promise<void> {
  if (loading) return loading;
  const load = (file: string) => new GLTFLoader().loadAsync(`/models/effects/${file}`);
  loading = load('dain_emberfall.glb')
    .then((g) => {
      template = g.scene;
    })
    .catch((error: unknown) => {
      console.warn('Dain effects failed to load:', error);
    });
  return loading;
}

// The game's look for each authored material: the flames and the cores
// draw additive, the magma glows at full strength whatever the light, the
// basalt stays the dark rock it was made.
function lookFor(name: string, opacity: number): THREE.Material | undefined {
  const additive = (color: number) =>
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
  if (name === 'Dain_FlameAdd') return additive(FLAME);
  if (name === 'Dain_CoreAdd') return additive(CORE);
  if (name === 'Dain_Magma')
    return new THREE.MeshBasicMaterial({ color: MAGMA, toneMapped: false });
  if (name === 'Dain_Basalt')
    return new THREE.MeshLambertMaterial({ color: 0x3a2a22, flatShading: true });
  return undefined;
}

function dress(root: THREE.Object3D, flameOpacity: number): void {
  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!(mesh as { isMesh?: boolean }).isMesh) return;
    mesh.userData.sharedGeo = true;
    mesh.frustumCulled = false;
    const swap = (m: THREE.Material) => lookFor(m.name, flameOpacity) ?? m.clone();
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material);
    if (mesh.name.includes('Flame') || mesh.name.includes('Core') || mesh.name.includes('Column'))
      mesh.renderOrder = 3;
  });
}

// A named node of the file on its own, its geometry shared, its looks its own.
function cloneNamed(name: string, flameOpacity = 0.55): THREE.Object3D | undefined {
  const found = template?.getObjectByName(name);
  if (!found) return undefined;
  const copy = found.clone(true);
  copy.position.set(0, 0, 0);
  dress(copy, flameOpacity);
  return copy;
}

function setFlameOpacity(root: THREE.Object3D, opacity: number): void {
  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!(mesh as { isMesh?: boolean }).isMesh) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (m.blending === THREE.AdditiveBlending) m.opacity = opacity;
    }
  });
}

// The comet riding the zone's falling rock: the boulder, its seams and its
// fire, leaned along the fall. Undefined until the file is in (the zone keeps
// its plain rock then).
export function buildEmberfallComet(): THREE.Group | undefined {
  if (!template) {
    void preloadDainEffects();
    return undefined;
  }
  const comet = cloneNamed('Dain_Comet', 0.6);
  if (!comet) return undefined;
  const lean = new THREE.Group();
  lean.name = 'Dain_EmberfallComet';
  lean.rotation.z = COMET_LEAN;
  lean.add(comet);
  lean.userData.spin = comet;
  return lean;
}

// Where the eruption stands at a moment of its life, as poses and scales:
// pure, so a test can hold its beats.
export function eruptionAt(ageMs: number): {
  crater: number;
  spikes: number;
  sink: number;
  column: number;
  columnOpacity: number;
  shards: number;
  shardsShown: boolean;
} {
  const frame = (ageMs * FPS) / 1000;
  return {
    crater: Math.max(0.01, ramp(frame, 0, 3) * (1 - ramp(frame, 34, 12))),
    // The spikes tear up within a quarter second, inner crown first.
    spikes: Math.min(EMBERFALL_POSES.spikes, frame * 1.5),
    sink: Math.max(0.01, 1 - ramp(frame, 30, 14)),
    column: Math.min(EMBERFALL_POSES.column, frame * 0.6),
    columnOpacity: 0.6 * (1 - ramp(frame, 12, 22)),
    shards: Math.min(EMBERFALL_POSES.shards, frame),
    shardsShown: frame < 30,
  };
}

// The impact, at the radius the sim gives the zone: the crater at the heart,
// the two crowns of spikes, the fire column and the thrown shards, over the
// flash, waves, embers and shake the catalog fires beside it.
export function emberfallEruption(fx: VfxSystem, x: number, z: number, radius: number): void {
  if (!template) {
    void preloadDainEffects();
    return;
  }
  const model = new THREE.Group();
  model.name = 'Dain_EmberfallEruption';
  model.position.set(x, fx.groundAt(x, z), z);
  model.scale.setScalar(radius / EMBERFALL_AUTHORED_RADIUS);
  const crater = cloneNamed('Dain_Crater');
  const spikes = cloneNamed('Dain_Spikes');
  const columns = [cloneNamed('Dain_Column'), cloneNamed('Dain_ColumnCore')].filter(
    (c): c is THREE.Object3D => c !== undefined,
  );
  const shards = cloneNamed('Dain_Shards');
  for (const part of [crater, spikes, ...columns, shards]) if (part) model.add(part);
  const pose = (age: number) => {
    const at = eruptionAt(age);
    crater?.scale.setScalar(at.crater);
    if (spikes) {
      setMorphPose(spikes, at.spikes);
      // Sunk back into the ground whole, never flattened onto it.
      spikes.position.y = -2.8 * (1 - at.sink);
      spikes.visible = at.sink > 0.02;
    }
    for (const column of columns) {
      setMorphPose(column, at.column);
      setFlameOpacity(column, at.columnOpacity);
      column.visible = at.columnOpacity > 0.01;
    }
    if (shards) {
      setMorphPose(shards, at.shards);
      shards.visible = at.shardsShown;
    }
  };
  pose(0);
  fx.timed.attach(model, ERUPTION_MS, pose);
  // What stays after it: embers rising off the crater while the spikes stand.
  for (let i = 0; i < 6; i++) {
    fx.schedule(250 + i * 280, () =>
      fx.sparkBurst(x, 0.4, z, MAGMA, 6, 2.2, { life: 0.9, size: 0.35, gravity: -2 }),
    );
  }
}
