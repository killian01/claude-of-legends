// Dain's spells built in Blender. Blazing Jab (scripts/build_dain_jab.py):
// the fire that rides his fist down the dash, the furrow it burns and the
// bell of fire where he stops. Emberfall (scripts/build_dain_effects.py): the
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
let jabTemplate: THREE.Group | undefined;
let loading: Promise<void> | undefined;

export const BLAZING_JAB_FILE = 'dain_blazing_jab.glb';
// The sim's dash (src/sim/content/champions/dain.ts), held by
// tests/dain_effects.test.ts: the reach the furrow is drawn to at most and
// the speed the ram rides at.
export const JAB_REACH = 7;
export const JAB_SPEED = 18;
export const JAB_BURST_POSES = 8;

export function preloadDainEffects(): Promise<void> {
  if (loading) return loading;
  const load = (file: string) => new GLTFLoader().loadAsync(`/models/effects/${file}`);
  const warn = (error: unknown) => console.warn('Dain effects failed to load:', error);
  loading = Promise.all([
    load('dain_emberfall.glb')
      .then((g) => {
        template = g.scene;
      })
      .catch(warn),
    load('dain_blazing_jab.glb')
      .then((g) => {
        jabTemplate = g.scene;
      })
      .catch(warn),
  ]).then(() => undefined);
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

// ------------------------------------------------------------ Blazing Jab

// Every part of the jab is painted fire (its colour attribute: white-hot at
// the heart, through orange to a red that fades to black at its rims), so it
// draws additive and its edges go soft by themselves.
function jabPart(name: string, opacity: number): THREE.Object3D | undefined {
  const found = jabTemplate?.getObjectByName(name);
  if (!found) return undefined;
  const copy = found.clone(true);
  copy.position.set(0, 0, 0);
  copy.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!(mesh as { isMesh?: boolean }).isMesh) return;
    mesh.userData.sharedGeo = true;
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    const material = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    if (name !== 'Dain_JabFurrow') softRim(material);
    mesh.material = material;
  });
  return copy;
}

// Fire has no hard edge: a face seen edge-on fades to nothing, so the rim of
// every part goes soft from any side (the furrow lies flat and keeps its line).
function softRim(material: THREE.MeshBasicMaterial): void {
  material.customProgramCacheKey = () => 'dain-jab-soft-rim';
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'varying float vFacing;\nvoid main() {')
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\n' +
          'vFacing = abs(dot(normalize(normalMatrix * normal), normalize(-mvPosition.xyz)));',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'varying float vFacing;\nvoid main() {')
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\ndiffuseColor.rgb *= smoothstep(0.0, 0.75, vFacing);',
      );
  };
}

function setOpacity(root: THREE.Object3D, opacity: number): void {
  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!(mesh as { isMesh?: boolean }).isMesh) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      m.opacity = opacity;
    }
  });
}

// The caster as the jab sees it: the body to ride and where the sim has it.
export interface JabRider {
  holder: THREE.Object3D;
  at(): { x: number; z: number } | null;
}

// Where the thrown fist sits on Dain's body (his Cast_Q at full reach,
// scripts/build_dain_body.py): ahead of his chest, at his right shoulder.
const FIST = new THREE.Vector3(-0.3, 3.05, 1.1);
// The ride ends when he stops: the dash's whole reach at its speed, and a
// little more for a slow frame.
const RIDE_MAX_MS = (JAB_REACH / JAB_SPEED) * 1000 + 90;
const BURST_MS = 520;
const TRAIL_FADE_MS = 520;
const FURROW_MS = 2600;

// How the jab stands at a moment after he stopped (or not yet): pure, so a
// test can hold the beats.
export function jabAfterStop(sinceStopMs: number | null): {
  ram: number;
  trail: number;
} {
  if (sinceStopMs === null) return { ram: 1, trail: 1 };
  return {
    ram: Math.max(0, 1 - sinceStopMs / 160),
    trail: Math.max(0, 1 - sinceStopMs / TRAIL_FADE_MS),
  };
}

// Whether the ride is over: the sim moves him once a tick (50 ms) and the
// page draws between ticks, so he has stopped only once he has stood still
// for more than a tick (or the dash's whole reach has run).
const STILL_MS = 110;
export function rideOver(ageMs: number, stillForMs: number): boolean {
  return (ageMs > 90 && stillForMs > STILL_MS) || ageMs > RIDE_MAX_MS;
}

export function furrowGlow(ageMs: number): number {
  const rise = Math.min(1, ageMs / 120);
  const fall = 1 - Math.max(0, (ageMs - 1400) / (FURROW_MS - 1400));
  return Math.max(0, rise * fall);
}

export function burstAt(ageMs: number): { pose: number; opacity: number } {
  const frame = (ageMs * FPS) / 1000;
  return {
    pose: Math.min(JAB_BURST_POSES, frame * 1.2),
    opacity: 0.7 * (1 - ramp(frame, 3, 8)),
  };
}

// Where Dain stops: the bell of fire thrown on along his line, the ring of
// heat at its mouth, a flash, sparks, rock chips, a scorch, a short shake.
function jabHit(fx: VfxSystem, x: number, z: number, dirX: number, dirZ: number): void {
  const yaw = Math.atan2(dirX, dirZ);
  const bell = new THREE.Group();
  bell.name = 'Dain_JabHit';
  bell.position.set(x + dirX * 1.2, fx.groundAt(x, z) + FIST.y, z + dirZ * 1.2);
  bell.rotation.y = yaw;
  const parts = [jabPart('Dain_JabBurst', 0.95), jabPart('Dain_JabShock', 0.9)].filter(
    (p): p is THREE.Object3D => p !== undefined,
  );
  for (const p of parts) bell.add(p);
  const pose = (age: number) => {
    const at = burstAt(age);
    for (const p of parts) {
      setMorphPose(p, at.pose);
      setOpacity(p, at.opacity);
    }
  };
  if (parts.length > 0) fx.timed.attach(bell, BURST_MS, pose);
  const hx = x + dirX * 1.6;
  const hz = z + dirZ * 1.6;
  fx.glowFlash(hx, FIST.y, hz, 3.4, CORE, 0.24);
  fx.sparkBurst(hx, FIST.y, hz, FLAME, 24, 12, { life: 0.5, size: 0.45, gravity: 10 });
  fx.debris.burst(x, z, 0x2a1a14, 7, { speed: 6, up: 6, size: 0.16 });
  fx.rings.spawn(hx, hz, 2.8, FLAME, 380, { alpha: 0.7 });
  fx.lightPulse(hx, hz, FLAME, 24, 380);
  fx.decals.spawn(x, z, 1.5, 'scorch', 3000, { alpha: 0.75 });
  fx.onShake(0.15);
  fx.onSound('firefist_hit', hx, hz);
}

// Blazing Jab, on the cast: the fist catches fire as it is thrown (the
// gather), the ram rides it down the dash (the release), the bell bursts
// where he stops (the hit), and the burnt furrow glows on along the path
// (what stays behind). (x, z) is where the sim has Dain on the cast, (dirX,
// dirZ) his facing; the line itself is read from where he goes.
export function blazingJab(
  fx: VfxSystem,
  x: number,
  z: number,
  dirX: number,
  dirZ: number,
  rider: JabRider | undefined,
  fromX = x,
  fromZ = z,
): void {
  // The gather: light drawn to the fist and a puff of sparks off it (all a
  // jab shows while its file is still loading).
  // Where he left: the last place he was drawn, unless that is further than
  // the dash covers in a tick (he was moved some other way first).
  if (Math.hypot(x - fromX, z - fromZ) > 1.5) {
    fromX = x;
    fromZ = z;
  }
  const fx0 = x + dirX * FIST.z;
  const fz0 = z + dirZ * FIST.z;
  fx.glowFlash(fx0, FIST.y, fz0, 1.6, CORE, 0.18);
  fx.sparkBurst(fx0, FIST.y, fz0, FLAME, 10, 5, { life: 0.35, size: 0.3 });
  fx.lightPulse(fx0, fz0, FLAME, 12, 300);
  if (!jabTemplate) {
    void preloadDainEffects();
    return;
  }

  // The path: trail and furrow from where he left, turned and stretched to
  // where he is each frame.
  const path = new THREE.Group();
  path.name = 'Dain_JabPath';
  path.position.set(fromX, fx.groundAt(fromX, fromZ), fromZ);
  const trail = jabPart('Dain_JabTrail', 0.85);
  const furrow = jabPart('Dain_JabFurrow', 1);
  if (trail) {
    trail.position.y = FIST.y - 0.2;
    path.add(trail);
  }
  if (furrow) {
    furrow.position.y = 0.06;
    path.add(furrow);
  }
  let dx = dirX;
  let dz = dirZ;
  let run = Math.hypot(x - fromX, z - fromZ);
  let stoppedAt: number | null = null;
  let lastAt = { x, z };
  let movedAt = 0;
  const stop = (age: number) => {
    if (stoppedAt !== null) return;
    stoppedAt = age;
    jabHit(fx, lastAt.x, lastAt.z, dx, dz);
  };
  const ride = (age: number) => {
    if (stoppedAt === null) {
      const now = rider?.at() ?? null;
      if (!now) stop(age);
      else {
        const moved = Math.hypot(now.x - lastAt.x, now.z - lastAt.z);
        const far = Math.hypot(now.x - fromX, now.z - fromZ);
        if (far > 0.3) {
          dx = (now.x - fromX) / far;
          dz = (now.z - fromZ) / far;
        }
        run = Math.min(JAB_REACH + 0.5, far);
        if (moved > 0.01) {
          movedAt = age;
          // Embers shed off the fist as it goes.
          fx.sparkBurst(now.x, FIST.y - 0.3, now.z, FLAME, 2, 2, {
            life: 0.6,
            size: 0.3,
            gravity: -3,
          });
        }
        lastAt = now;
        if (rideOver(age, age - movedAt)) stop(age);
      }
    }
    const after = jabAfterStop(stoppedAt === null ? null : age - stoppedAt);
    path.rotation.y = Math.atan2(dx, dz);
    const length = Math.max(0.05, run);
    if (trail) {
      trail.scale.set(0.45, 0.45, length);
      setOpacity(trail, 0.55 * after.trail);
      trail.visible = after.trail > 0.01;
    }
    if (furrow) {
      furrow.scale.set(1, 1, length);
      setOpacity(furrow, furrowGlow(age));
    }
  };
  fx.timed.attach(path, FURROW_MS, ride);

  // The ram on the fist, riding the body.
  if (!rider) return;
  const ram = new THREE.Group();
  ram.name = 'Dain_JabRide';
  ram.position.copy(FIST);
  const layers = [
    jabPart('Dain_JabSheath', 0.4),
    jabPart('Dain_JabRam', 0.65),
    jabPart('Dain_JabCore', 0.85),
  ].filter((p): p is THREE.Object3D => p !== undefined);
  for (const l of layers) ram.add(l);
  const sway = (age: number) => {
    const after = jabAfterStop(stoppedAt === null ? null : age - stoppedAt);
    // Thrown open over the first tenth of a second, then licking round
    // the fist as it goes.
    const open = Math.min(1, 0.35 + age / 110);
    ram.scale.setScalar(1.25 * open * (0.6 + 0.4 * after.ram));
    ram.rotation.z = age * 0.012;
    layers.forEach((l, i) => {
      setOpacity(l, [0.4, 0.65, 0.85][i]! * after.ram);
    });
    ram.visible = after.ram > 0.01;
  };
  fx.timed.attachTo(rider.holder, ram, RIDE_MAX_MS + 200, sway);
}
