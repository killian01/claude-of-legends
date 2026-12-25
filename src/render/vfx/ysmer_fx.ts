// Ysmer's visuals, built procedurally from the shared VFX vocabulary: the
// lamplight of her bolts, the lantern she hangs, the changeling spark, and
// the thread of light every trade of places draws between its two spots
// (CONTEXT.md: Trade places). Presentation only: the sim owns every
// target, lifetime and number; these read the zone's radius and age.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ornament } from '../figures/spellwork';
import { asSignal, basicMat, flatDisc, flatRing } from './shapes';
import { SPRITE } from './sprites';
import type { VfxSystem } from './system';

// The lamp's amber, its pale heart, and the iron of the cage; the spark's
// twin colors, one for each side of a trade.
export const LAMP = { main: 0xffb347, glow: 0xffe6a8, iron: 0x3b3640 } as const;
export const SPARK = { warm: 0xffc46b, cool: 0x9fd8ff } as const;

// How long the thread of a trade hangs between its two spots.
export const THREAD_MS = 520;

// In My Stead's shapes (scripts/build_ysmer_stead.py), played by ysmer_stead.ts.
export const STEAD_FILE = 'ysmer_stead.glb';
let stead: THREE.Group | undefined;
let loading: Promise<void> | undefined;

export function steadTemplate(): THREE.Group | undefined {
  if (!stead) void preloadYsmerEffects();
  return stead;
}

export function preloadYsmerEffects(): Promise<void> {
  const load = (file: string) => new GLTFLoader().loadAsync(`/models/effects/${file}`);
  loading ??= load('ysmer_stead.glb')
    .then((g) => {
      stead = g.scene;
    })
    .catch((error: unknown) => console.warn('Ysmer effects failed to load:', error));
  return loading;
}

// A bead of lamplight: a hot white core in an amber sheath, round so it
// reads the same from every heading.
export function buildWick(radius: number): THREE.Object3D {
  const holder = new THREE.Group();
  holder.userData.stretch = false;
  const r = Math.max(0.18, radius * 0.45);
  const wick = ornament('wick');
  wick.rotation.x = Math.PI / 2;
  wick.scale.setScalar(r / 0.22);
  holder.add(wick);
  holder.add(new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), basicMat(LAMP.main, 0.45, true)));
  return holder;
}

// Embers falling off the bolt as it flies.
export function wickTrail(fx: VfxSystem, x: number, z: number, y: number): void {
  fx.particles.spawn({
    x: x + (Math.random() - 0.5) * 0.2,
    absoluteY: true,
    y: y + (Math.random() - 0.5) * 0.2,
    z: z + (Math.random() - 0.5) * 0.2,
    vy: -0.4,
    life: 0.4,
    size0: 0.3,
    size1: 0.05,
    color0: LAMP.glow,
    color1: LAMP.main,
    alpha0: 0.8,
    alpha1: 0,
    sprite: SPRITE.spark,
  });
}

// The bolt bursting: a warm flash and a spray of embers.
export function wickImpact(fx: VfxSystem, x: number, z: number): void {
  fx.glowFlash(x, 1.1, z, 1.3, LAMP.glow, 0.18);
  fx.sparkBurst(x, 1.0, z, LAMP.main, 7, 4, { life: 0.35, size: 0.3 });
}

// The Hung Lantern: an iron post with a lantern on it, its light pooled on
// the ground. A friendly pool is warm; a foe's lantern wears a red rim so
// its reveal reads as a threat.
export function buildHungLantern(radius: number, hostile: boolean): THREE.Object3D {
  const holder = new THREE.Group();
  holder.add(flatDisc(radius, LAMP.main, 0.12, 0.06));
  holder.add(asSignal(flatRing(radius - 0.12, radius, hostile ? 0xff6a4a : LAMP.glow, 0.6, 0.07)));
  const lantern = ornament('lantern');
  holder.add(lantern);
  const flame = new THREE.Mesh(new THREE.OctahedronGeometry(0.13), basicMat(LAMP.glow, 1));
  flame.position.set(0, 1.724, 0);
  const halo = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 6), basicMat(LAMP.main, 0.3, true));
  halo.position.copy(flame.position);
  holder.add(flame, halo);
  holder.userData.flame = flame;
  holder.userData.halo = halo;
  return holder;
}

// The flame flickers; now and then a mote of light rises off the pool.
export function lanternTick(
  fx: VfxSystem,
  holder: THREE.Object3D,
  x: number,
  z: number,
  radius: number,
  ageMs: number,
  dtMs: number,
): void {
  const flame = holder.userData.flame as THREE.Mesh | undefined;
  const halo = holder.userData.halo as THREE.Mesh | undefined;
  const flicker = 1 + 0.12 * Math.sin(ageMs * 0.023) + 0.06 * Math.sin(ageMs * 0.061);
  flame?.scale.setScalar(flicker);
  halo?.scale.setScalar(0.9 + 0.1 * flicker);
  if (Math.random() > dtMs / 180) return;
  const a = Math.random() * Math.PI * 2;
  const d = Math.random() * radius * 0.85;
  fx.particles.spawn({
    x: x + Math.cos(a) * d,
    y: 0.2,
    z: z + Math.sin(a) * d,
    vy: 0.9,
    life: 0.9,
    size0: 0.22,
    size1: 0.06,
    color0: LAMP.glow,
    color1: LAMP.main,
    alpha0: 0.75,
    alpha1: 0,
    sprite: SPRITE.spark,
  });
}

// The changeling spark: two motes of different light circling each other,
// the trade it carries.
export function buildSpark(radius: number): THREE.Object3D {
  const holder = new THREE.Group();
  holder.userData.stretch = false;
  const r = Math.max(0.12, radius * 0.3);
  const spin = new THREE.Group();
  const warm = ornament('sun');
  const cool = ornament('moon');
  warm.scale.setScalar(r / 0.146);
  cool.scale.copy(warm.scale);
  cool.rotation.z = Math.PI;
  warm.position.x = r * 1.4;
  cool.position.x = -r * 1.4;
  spin.add(warm, cool);
  holder.add(spin);
  holder.add(
    new THREE.Mesh(new THREE.SphereGeometry(r * 2.4, 8, 6), basicMat(0xffffff, 0.18, true)),
  );
  holder.userData.spin = spin;
  return holder;
}

export function sparkTick(
  fx: VfxSystem,
  x: number,
  z: number,
  holder: THREE.Object3D,
  dtMs = 1000 / 60,
): void {
  const spin = holder.userData.spin as THREE.Object3D | undefined;
  if (spin) spin.rotation.y += 0.017 * dtMs;
  if (Math.random() > dtMs / 36) return;
  fx.particles.spawn({
    x,
    absoluteY: true,
    y: holder.position.y,
    z,
    life: 0.3,
    size0: 0.25,
    size1: 0.05,
    color0: Math.random() < 0.5 ? SPARK.warm : SPARK.cool,
    alpha0: 0.7,
    alpha1: 0,
    sprite: SPRITE.spark,
  });
}

export function sparkImpact(fx: VfxSystem, x: number, z: number): void {
  fx.glowFlash(x, 1.1, z, 1.2, 0xffffff, 0.16);
  fx.sparkBurst(x, 1.0, z, SPARK.warm, 4, 3.5, { life: 0.3, size: 0.28 });
  fx.sparkBurst(x, 1.0, z, SPARK.cool, 4, 3.5, { life: 0.3, size: 0.28 });
}

// In My Stead, until its file is in: a column of lamplight at her feet.
export function steadRaise(fx: VfxSystem, x: number, z: number): void {
  if (stead) return;
  fx.pillars.spawn(x, z, 0.9, 4.5, LAMP.main, 420, 0.35);
  fx.rings.spawn(x, z, 1.6, LAMP.glow, 380, { width: 0.2, alpha: 0.8 });
}

// One end of a trade: a flash where a body stands now, a ring at its feet.
function tradeEnd(fx: VfxSystem, x: number, z: number, color: number): void {
  fx.glowFlash(x, 1.2, z, 2.4, color, 0.3);
  fx.rings.spawn(x, z, 1.3, color, 420, { width: 0.3, alpha: 1 });
  fx.sparkBurst(x, 1.1, z, color, 6, 3, { life: 0.35, size: 0.3 });
}

// The thread of a trade: a near-straight line of amber light between the
// two spots at chest height for a beat, a flash at each end, motes along it
// and a warm light between. Same reading from either side: both moved.
export function tradeThread(fx: VfxSystem, ax: number, az: number, bx: number, bz: number): void {
  const from = new THREE.Vector3(ax, 1.15, az);
  const to = new THREE.Vector3(bx, 1.15, bz);
  fx.bolts.spawn(from, to, LAMP.main, THREAD_MS, 0.3, 0.05);
  fx.bolts.spawn(from, to, LAMP.glow, THREAD_MS * 0.7, 0.12, 0.02);
  tradeEnd(fx, ax, az, SPARK.warm);
  tradeEnd(fx, bx, bz, SPARK.cool);
  fx.lightPulse((ax + bx) / 2, (az + bz) / 2, LAMP.main, 4, THREAD_MS);
  for (let i = 0; i < 10; i++) {
    const t = Math.random();
    fx.particles.spawn({
      x: ax + (bx - ax) * t,
      y: 1.15 + (Math.random() - 0.5) * 0.2,
      z: az + (bz - az) * t,
      vy: 0.5,
      life: 0.5 + Math.random() * 0.3,
      size0: 0.24,
      size1: 0.04,
      color0: LAMP.glow,
      color1: LAMP.main,
      alpha0: 0.85,
      alpha1: 0,
      sprite: SPRITE.spark,
    });
  }
}
