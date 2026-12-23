// Sabran's spell shapes (scripts/build_sabran_effects.py, played by
// src/render/vfx/sabran_fx.ts): the file carries the parts the runtime looks
// up at the measures it draws them by, and each shape stands under its
// ceiling and goes when its time is up.

import { readFileSync, statSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { type Paint, paintOf } from '../src/render/dye';
import {
  AUTHORED,
  BARROW_DRAWN_M,
  CEILING,
  CRACK_OPEN_MS,
  crackOpen,
  grave,
  knockStar,
  LIFE_MS,
  lookOf,
  openBarrow,
  ringAt,
  setSabranTemplate,
  shape,
  standingOf,
  starAt,
  wakeCrack,
} from '../src/render/vfx/sabran_fx';
import type { VfxSystem } from '../src/render/vfx/system';
import { TimedEffects } from '../src/render/vfx/timed';
import { UNRELEASED_CHAMPIONS } from '../src/sim/content/champions';

const path = 'public/models/effects/sabran.glb';

beforeAll(async () => {
  const bytes = readFileSync(path);
  const data = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const gltf = await new GLTFLoader().parseAsync(data as ArrayBuffer, '');
  setSabranTemplate(gltf.scene);
});

afterEach(() => {
  vi.restoreAllMocks();
});

const box = (prefix: string) => new THREE.Box3().setFromObject(shape(prefix) as THREE.Object3D);

describe('the shapes of the spells', () => {
  it('are small, and each part says how it is drawn', () => {
    expect(statSync(path).size).toBeLessThan(420_000);
    expect(lookOf('Sabran_Star_Glow')).toBe('glow');
    expect(lookOf('Sabran_Crack_Char_03')).toBe('char');
    expect(lookOf('Sabran_Mark_Tags_Earth')).toBe('earth');
    for (const prefix of ['Star', 'Crack', 'Ring', 'Maw', 'Clod', 'Bolt', 'Mark']) {
      expect(shape(`Sabran_${prefix}_`)?.children.length, prefix).toBeGreaterThan(0);
    }
  });

  it('stand at the measures the runtime draws them by', () => {
    const star = box('Sabran_Star_');
    expect(star.max.x - star.min.x).toBeGreaterThan(AUTHORED.star * 1.4);
    expect(star.max.x - star.min.x).toBeLessThan(AUTHORED.star * 2.4);
    const crack = box('Sabran_Crack_');
    expect(crack.min.z).toBeGreaterThan(-0.8);
    expect(Math.abs(crack.max.z - AUTHORED.crackLength)).toBeLessThan(0.9);
    const fissure = box('Sabran_Ring_Light');
    expect(Math.abs(fissure.max.x - AUTHORED.ring)).toBeLessThan(0.6);
    // Eight pieces of the crack, each of light, torn ground and clods.
    expect(shape('Sabran_Crack_')?.children).toHaveLength(AUTHORED.crackPieces * 3);
  });
});

// Only what the pools ask of the effects.
function effects() {
  const scene = new THREE.Scene();
  const quiet = () => undefined;
  const frame: { map: null; paint: Paint | null } = { map: null, paint: null };
  const fx = {
    timed: new TimedEffects(scene, frame),
    get painting() {
      return frame.paint;
    },
    paintAs(paint: Paint | null) {
      frame.paint = paint;
    },
    debris: { burst: quiet },
    particles: { spawn: quiet },
    rings: { spawn: quiet },
    pillars: { spawn: quiet },
    smokePuffs: quiet,
    glowFlash: quiet,
    lightPulse: quiet,
    onShake: quiet,
    schedule: quiet,
    groundAt: () => 0,
  } as unknown as VfxSystem;
  return { scene, fx };
}

describe('the pools', () => {
  it('keep each shape under its ceiling, the oldest taken back', () => {
    const { scene, fx } = effects();
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    for (let i = 0; i < 60; i++) {
      now += 10;
      knockStar(fx, i, 0);
      wakeCrack(fx, 0, i, 0, i + 7);
      openBarrow(fx, i, i, 4);
      grave(fx, i, -i, i % 2 === 0);
    }
    for (const kind of ['star', 'crack', 'ring', 'maw'] as const) {
      expect(standingOf(fx, kind), kind).toBe(CEILING[kind]);
    }
    // The pieces stand straight in the scene, where the planet carries them.
    const held = CEILING.star + CEILING.crack + CEILING.ring + CEILING.maw;
    expect(scene.children).toHaveLength(held + 1);
    now += LIFE_MS.ring + 1;
    fx.timed.update(now);
    for (const kind of ['star', 'crack', 'ring', 'maw'] as const) {
      expect(standingOf(fx, kind), kind).toBe(0);
    }
    expect(scene.children.filter((o) => o.visible && o.name !== 'Sabran_Pools')).toHaveLength(0);
  });

  it('lays the crack from the staff to the aim point', () => {
    const { scene, fx } = effects();
    wakeCrack(fx, 2, 3, 6, 6);
    const crack = scene.children.find((o) => o.name === 'Sabran_Crack_') as THREE.Object3D;
    expect([crack.position.x, crack.position.z]).toEqual([2, 3]);
    expect(crack.rotation.y).toBeCloseTo(Math.atan2(4, 3));
    expect(crack.scale.z).toBeCloseTo(5 / AUTHORED.crackLength);
  });
});

// How much warmer than cold the light of a laid crack is drawn.
function warmth(root: THREE.Object3D): number {
  let sum = 0;
  let n = 0;
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || lookOf(mesh.name || (mesh.parent?.name ?? '')) !== 'glow') return;
    const color = mesh.geometry.getAttribute('color');
    for (let i = 0; i < color.count; i++, n++) sum += color.getX(i) - color.getZ(i);
  });
  return sum / n;
}

describe('the shapes under an earned skin', () => {
  it('wear the paint they were cast under, and only those', () => {
    const { scene, fx } = effects();
    const paint = paintOf('sabran', 4)!;
    // The skin's cast first: what the pools are made under stays theirs.
    fx.paintAs(paint);
    wakeCrack(fx, 0, 0, 0, 7);
    fx.paintAs(null);
    wakeCrack(fx, 5, 0, 5, 7);
    const [skinned, plain] = scene.children.filter((o) => o.name === 'Sabran_Crack_');
    expect(warmth(plain!)).toBeLessThan(0);
    expect(warmth(skinned!)).toBeGreaterThan(0);
    // And still so once their time has moved on.
    fx.timed.update(performance.now() + 100);
    expect(warmth(plain!)).toBeLessThan(0);
    expect(standingOf(fx, 'crack')).toBe(2);
  });
});

describe('the beats', () => {
  it('open the crack in a quarter second, from the foot', () => {
    expect(crackOpen(0)).toBe(0);
    expect(crackOpen(CRACK_OPEN_MS / 2)).toBe(AUTHORED.crackPieces / 2);
    expect(crackOpen(CRACK_OPEN_MS)).toBe(AUTHORED.crackPieces);
    expect(CRACK_OPEN_MS).toBe(250);
  });

  it('fade a knock over seconds', () => {
    expect(starAt(100).glow).toBeGreaterThan(0.8);
    expect(starAt(1500).glow).toBeGreaterThan(0.05);
    expect(starAt(3500).glow).toBe(0);
    expect(starAt(3500).char).toBeGreaterThan(0);
    expect(starAt(LIFE_MS.star).char).toBe(0);
  });

  it('draw the barrow outside where its six climb out, inside what a key reaches', () => {
    const spec = UNRELEASED_CHAMPIONS.sabran!.abilities.R.spec;
    if (spec.kind !== 'barrow') throw new Error('R is no barrow');
    expect(BARROW_DRAWN_M).toBeGreaterThan(spec.radius + 0.5);
    expect(BARROW_DRAWN_M).toBeLessThan(spec.radius * 2);
  });

  it('hold the barrow for the six seconds of the ultimate', () => {
    expect(ringAt(220).pose).toBeCloseTo(1);
    expect(ringAt(600).pose).toBeCloseTo(2);
    expect(ringAt(4000).glow).toBeGreaterThan(0.5);
    expect(ringAt(4000).curtain).toBeGreaterThan(0.2);
    expect(ringAt(LIFE_MS.ring).glow).toBe(0);
    expect(ringAt(LIFE_MS.ring).pose).toBeCloseTo(0);
    expect(LIFE_MS.ring).toBe(6000);
  });
});
