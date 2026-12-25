// In My Stead built in Blender (scripts/build_ysmer_stead.py): the file
// carries the parts ysmer_stead.ts looks up, and the lanterns keep their
// beats: shut at once, a friend's opened soon, a foe's only when it is no
// longer held.

import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { EFFECT_FILES } from '../src/render/champions/warm_files';
import { SPELL_VFX } from '../src/render/vfx/catalog';
import type { VfxSystem } from '../src/render/vfx/system';
import { TimedEffects } from '../src/render/vfx/timed';
import { preloadYsmerEffects, STEAD_FILE, steadTemplate } from '../src/render/vfx/ysmer_fx';
import {
  CLASP_MS,
  cageAt,
  coldGeometry,
  flameAt,
  HOLD_MAX_MS,
  LIGHT_MS,
  lightAt,
  OPEN_MS,
  RISE_MS,
  STEAD_POSES,
  steadFoe,
  steadHolds,
  steadTrade,
} from '../src/render/vfx/ysmer_stead';
import { sampleSpellArt } from '../src/render/warm_samples';
import { YSMER } from '../src/sim/content/champions/ysmer';

const path = fileURLToPath(new URL(`../public/models/effects/${STEAD_FILE}`, import.meta.url));

interface Glb {
  nodes: { name: string; mesh?: number; extras?: Record<string, unknown> }[];
  meshes: {
    primitives: { attributes: Record<string, number>; targets?: unknown[]; indices?: number }[];
  }[];
  accessors: { min?: number[]; max?: number[]; count: number }[];
  images?: unknown[];
}
const buf = readFileSync(path);
const glb = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8')) as Glb;
const prim = (name: string) =>
  glb.meshes[glb.nodes.find((n) => n.name === name)?.mesh ?? -1]?.primitives[0];

describe('the In My Stead file', () => {
  it('ships its six parts with the poses the game plays', () => {
    const poses = Object.fromEntries(
      glb.nodes.map((n) => [n.name, prim(n.name)?.targets?.length ?? 0]),
    );
    expect(poses).toEqual({
      Ysmer_SteadCage: STEAD_POSES.open + 1,
      Ysmer_SteadPanes: STEAD_POSES.open + 1,
      Ysmer_SteadFlame: STEAD_POSES.flame + 1,
      Ysmer_SteadGlass: STEAD_POSES.glass + 1,
      Ysmer_SteadRibbons: STEAD_POSES.ribbons + 1,
      Ysmer_SteadLight: 0,
    });
  });

  it('is made: every part painted and pictured, inside its share', () => {
    let triangles = 0;
    for (const n of glb.nodes) {
      const p = prim(n.name);
      expect(p?.attributes, n.name).toHaveProperty('COLOR_0');
      expect(p?.attributes, n.name).toHaveProperty('TEXCOORD_0');
      triangles += (glb.accessors[p?.indices ?? -1]?.count ?? 0) / 3;
    }
    expect(glb.images).toHaveLength(3);
    expect(triangles).toBeGreaterThan(15_000);
    expect(triangles).toBeLessThan(22_000);
    expect(statSync(path).size).toBeLessThan(2_200_000);
  });

  it('stands taller than a champion and leaves room for one inside', () => {
    const box = glb.accessors[prim('Ysmer_SteadCage')?.attributes.POSITION ?? -1];
    // The ring it would hang by, whole at the top of the shut cage.
    expect(box?.max?.[1]).toBeGreaterThan(7.3);
    expect(box?.max?.[0]).toBeGreaterThan(1.5);
    expect(box?.max?.[0]).toBeLessThan(3.2);
  });

  it('is warmed with the other authored spells and sampled for its programs', () => {
    expect(EFFECT_FILES).toContain(STEAD_FILE);
    expect(SPELL_VFX.ysmer_R?.trade).toBeDefined();
    const trade = vi.fn();
    sampleSpellArt({ trade }, {} as VfxSystem, () => undefined);
    expect(trade).toHaveBeenCalledOnce();
  });
});

describe('whose lantern it is', () => {
  it('is a foe’s by the sides, and by its absence when a friend’s trade ends unseen', () => {
    expect(steadFoe(0, 1, 0)).toBe(true);
    expect(steadFoe(0, 0, 0)).toBe(false);
    expect(steadFoe(1, 0, 0)).toBe(true);
    expect(steadFoe(0, undefined, 0)).toBe(true);
    expect(steadFoe(1, undefined, 0)).toBe(false);
  });

  it('stays shut on a foe held on its spot, or on one nobody sees', () => {
    const at = { x: 4, z: 4 };
    const foe = { dead: false, rooted: true, x: 4.2, z: 4 };
    expect(steadHolds(foe, at)).toBe(true);
    expect(steadHolds(null, at)).toBe(true);
    expect(steadHolds({ ...foe, dead: true }, at)).toBe(false);
    expect(steadHolds({ ...foe, rooted: false }, at)).toBe(false);
    expect(steadHolds({ ...foe, x: 7 }, at)).toBe(false);
  });
});

describe('a lantern keeps its beats', () => {
  it('shuts within its rise and never opens by itself', () => {
    expect(cageAt(0, null).pose).toBe(0);
    expect(cageAt(RISE_MS, null).pose).toBe(STEAD_POSES.shut);
    expect(cageAt(RISE_MS + 900, null)).toMatchObject({ pose: STEAD_POSES.shut, sunk: 0 });
  });

  it('opens to the last pose and is gone by the end of it', () => {
    const at = RISE_MS + CLASP_MS;
    expect(cageAt(at, at).pose).toBe(STEAD_POSES.shut);
    const end = cageAt(at + OPEN_MS, at);
    expect(end.pose).toBeCloseTo(STEAD_POSES.open);
    expect(end.sunk).toBeCloseTo(1);
    expect(end.panes).toBeCloseTo(0);
  });

  it('can stay shut for the whole of the hold the sim gives a foe', () => {
    const spec = YSMER.abilities.R.spec;
    if (spec.kind !== 'champion_target') throw new Error('In My Stead changed its kind');
    const root = spec.onEnemy.find((e) => e.kind === 'root');
    if (root?.kind !== 'root') throw new Error('In My Stead no longer holds a foe');
    expect(RISE_MS + HOLD_MAX_MS).toBeGreaterThanOrEqual(root.duration * 1000);
    expect(HOLD_MAX_MS).toBeLessThanOrEqual(root.duration * 1000 + 200);
  });

  it('burns out, and its light fades last', () => {
    expect(flameAt(0).pose).toBe(0);
    expect(flameAt(5000).opacity).toBeCloseTo(0);
    // A foe's burns on while it is held, and goes out once it opens.
    expect(flameAt(1100, null, true)).toEqual(flameAt(700, null, true));
    expect(flameAt(1000, null, true).opacity).toBeGreaterThan(0.3);
    // Its foot over the head by then (the file's fire has left the ground).
    expect(flameAt(1000, null, true).pose).toBeGreaterThan(5);
    expect(flameAt(1000 + OPEN_MS, 1000, true).opacity).toBeCloseTo(0);
    expect(lightAt(1000, null)).toBe(1);
    expect(lightAt(LIGHT_MS, 400)).toBeCloseTo(0);
  });
});

describe('the trade played', () => {
  let clock = 0;
  const live: VfxSystem[] = [];
  const system = () => {
    clock = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    const scene = new THREE.Scene();
    const fx = {
      timed: new TimedEffects(scene),
      glowFlash: vi.fn(),
      sparkBurst: vi.fn(),
      lightPulse: vi.fn(),
      schedule: vi.fn(),
      onShake: vi.fn(),
      onSound: vi.fn(),
      groundAt: () => 0,
    } as unknown as VfxSystem;
    live.push(fx);
    const lanterns = () => scene.children.filter((c) => c.name === 'Ysmer_SteadLantern');
    const glass = (i: number) => lanterns()[i]?.getObjectByName('Ysmer_SteadGlass')?.visible;
    const run = (ms: number) => {
      for (let t = 0; t < ms; t += 25) {
        clock += 25;
        fx.timed.update(clock);
      }
    };
    return { scene, fx, lanterns, glass, run };
  };

  beforeAll(async () => {
    // The parts as the file has them, without a browser to read its pictures.
    const scene = new THREE.Group();
    for (const n of glb.nodes) {
      const geometry = new THREE.BoxGeometry();
      geometry.setAttribute(
        'color',
        new THREE.BufferAttribute(new Float32Array(24 * 3).fill(0.5), 3),
      );
      const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial());
      mesh.name = n.name;
      scene.add(mesh);
    }
    vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockResolvedValue({ scene } as never);
    await preloadYsmerEffects();
    expect(steadTemplate()).toBe(scene);
  });
  afterEach(() => {
    for (const fx of live.splice(0)) fx.timed.dispose();
    vi.restoreAllMocks();
  });

  it('puts one lantern at each end and opens a friend’s by itself', () => {
    const { fx, lanterns, glass, run } = system();
    expect(steadTrade(fx, { x: 1, z: 2 }, { x: 7, z: 2 })).toBe(true);
    expect(lanterns().map((l) => [l.position.x, l.position.z])).toEqual([
      [1, 2],
      [7, 2],
    ]);
    run(RISE_MS + CLASP_MS + 100);
    expect([glass(0), glass(1)]).toEqual([true, true]);
  });

  it('keeps a foe’s shut while it is held, and opens it the moment it is not', () => {
    const { fx, glass, run } = system();
    let held = true;
    steadTrade(fx, { x: 0, z: 0 }, { x: 6, z: 0 }, (at) => held && at.x === 6);
    run(600);
    expect([glass(0), glass(1)]).toEqual([true, false]);
    held = false;
    run(50);
    expect(glass(1)).toBe(true);
  });

  it('sounds at both ends as they rise, then each lantern as it opens', () => {
    const { fx, run } = system();
    const sounds = vi.mocked(fx.onSound).mock.calls;
    let held = true;
    steadTrade(fx, { x: 0, z: 0 }, { x: 6, z: 0 }, () => held);
    expect(sounds.splice(0)).toEqual([
      ['stead_rise', 0, 0],
      ['stead_rise', 6, 0],
    ]);
    run(RISE_MS + CLASP_MS + 100);
    expect(sounds.splice(0)).toEqual([['stead_open', 0, 0]]);
    held = false;
    run(50);
    expect(sounds.splice(0)).toEqual([['stead_open', 6, 0]]);
    run(LIGHT_MS);
    expect(sounds).toHaveLength(0);
  });

  it('opens where the lantern stands, once the ground under it was carried', () => {
    const { fx, lanterns, run } = system();
    steadTrade(fx, { x: 0, z: 0 }, { x: 6, z: 0 });
    run(100);
    vi.mocked(fx.sparkBurst).mockClear();
    for (const l of lanterns()) l.position.x += 20;
    run(RISE_MS + CLASP_MS);
    expect(vi.mocked(fx.sparkBurst).mock.calls.map((c) => c[0])).toEqual([26, 20]);
  });

  it('leaves nothing behind once its light is out, even if a hold never ends', () => {
    const { scene, fx, lanterns, run } = system();
    steadTrade(fx, { x: 0, z: 0 }, { x: 6, z: 0 }, () => true);
    run(RISE_MS + HOLD_MAX_MS + OPEN_MS + 50);
    expect(lanterns()).toHaveLength(0);
    run(LIGHT_MS);
    expect(scene.children.filter((c) => c.name.startsWith('Ysmer_Stead'))).toHaveLength(0);
    expect(fx.timed.count).toBe(0);
  });

  it('burns a foe’s fire cold without touching the file’s own paint', () => {
    const warm = new THREE.BufferGeometry();
    warm.setAttribute('color', new THREE.BufferAttribute(new Float32Array([1, 0.5, 0.1]), 3));
    const blue = coldGeometry(warm);
    expect([...blue.getAttribute('color').array].map((v) => Number(v.toFixed(1)))).toEqual([
      0.1, 0.5, 1,
    ]);
    expect(warm.getAttribute('color').getX(0)).toBe(1);
    expect(coldGeometry(warm)).toBe(blue);
  });
});
