// Ember Flurry (scripts/build_dain_flurry.py, played by
// src/render/vfx/dain_flurry.ts): the file carries the parts the runtime looks
// up, drawn at the sim's splash radius, the beats end inside their life, and
// the blow that spends the fists lands on the body he struck.

import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { emberTimes } from '../src/net/ember';
import { EFFECT_FILES } from '../src/render/champions/warm_files';
import { SPELL_VFX } from '../src/render/vfx/catalog';
import {
  BLOW_MS,
  blowAt,
  CLASH_AT_MS,
  CLASH_MS,
  clashAt,
  FLURRY_AUTHORED_RADIUS,
  FLURRY_POSES,
  flurryBlow,
  flurryClash,
  KINDLE_MS,
  kindleAt,
  SHARDS_MS,
  STAR_MS,
  shardsAt,
  starAt,
} from '../src/render/vfx/dain_flurry';
import { EMBER_FLURRY_FILE } from '../src/render/vfx/dain_fx';
import { coverFire, FIRE_COVER, heatRock } from '../src/render/vfx/dain_guard';
import { Embers } from '../src/render/vfx/embers';
import type { VfxSystem } from '../src/render/vfx/system';
import { TimedEffects } from '../src/render/vfx/timed';
import { DAIN } from '../src/sim/content/champions/dain';
import { createChampion } from '../src/sim/unit';

interface Glb {
  nodes: { name: string; extras?: Record<string, unknown>; mesh?: number }[];
  meshes: {
    primitives: {
      attributes: Record<string, number>;
      targets?: { POSITION: number }[];
      indices?: number;
      material?: number;
    }[];
  }[];
  materials: { pbrMetallicRoughness?: { baseColorTexture?: { index: number } } }[];
  images?: unknown[];
  accessors: { bufferView: number; byteOffset?: number; count: number; type: string }[];
  bufferViews: { byteOffset?: number }[];
}

const path = fileURLToPath(
  new URL(`../public/models/effects/${EMBER_FLURRY_FILE}`, import.meta.url),
);
const buf = readFileSync(path);
const jsonLen = buf.readUInt32LE(12);
const glb = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) as Glb;
const bin = buf.subarray(20 + jsonLen + 8);
const prim = (name: string) =>
  glb.meshes[glb.nodes.find((n) => n.name === name)?.mesh ?? -1]!.primitives[0]!;

function vec3s(index: number): number[][] {
  const a = glb.accessors[index]!;
  const start = (glb.bufferViews[a.bufferView]!.byteOffset ?? 0) + (a.byteOffset ?? 0);
  return Array.from({ length: a.count }, (_, i) =>
    [0, 4, 8].map((o) => bin.readFloatLE(start + i * 12 + o)),
  );
}

// A part's points at a pose.
function posed(name: string, pose: number): number[][] {
  const p = prim(name);
  const delta = vec3s(p.targets![pose]!.POSITION);
  return vec3s(p.attributes.POSITION!).map((v, i) => v.map((c, k) => c + delta[i]![k]!));
}
const wide = (points: number[][]) => Math.max(...points.map((v) => Math.hypot(v[0]!, v[2]!)));

describe('the Ember Flurry file', () => {
  it('ships the gauntlet, its flame, the clash, the blow, the shards and the scorch', () => {
    expect(glb.nodes.map((n) => `${n.name}:${String(n.extras?.effectKind)}`).sort()).toEqual([
      'Dain_FlurryBlow:blow',
      'Dain_FlurryClash:clash',
      'Dain_FlurryFlame:flame',
      'Dain_FlurryGauntlet:gauntlet',
      'Dain_FlurryScorch:scorch',
      'Dain_FlurryShards:shards',
    ]);
    expect(prim('Dain_FlurryFlame').targets).toHaveLength(FLURRY_POSES.flame + 1);
    expect(prim('Dain_FlurryClash').targets).toHaveLength(FLURRY_POSES.clash + 1);
    expect(prim('Dain_FlurryBlow').targets).toHaveLength(FLURRY_POSES.blow + 1);
    expect(prim('Dain_FlurryShards').targets).toHaveLength(FLURRY_POSES.shards + 1);
  });

  it('is drawn at the radius the sim splashes over', () => {
    const e = DAIN.abilities.E.spec;
    if (e.kind !== 'self_or_ally') throw new Error('Ember Flurry is cast on himself');
    const armed = e.effects.find((x) => x.kind === 'empower');
    expect(armed?.kind === 'empower' ? armed.splashRadius : 0).toBe(FLURRY_AUTHORED_RADIUS);
    const crown = wide(posed('Dain_FlurryBlow', FLURRY_POSES.blow));
    expect(crown).toBeGreaterThan(FLURRY_AUTHORED_RADIUS * 0.9);
    expect(crown).toBeLessThan(FLURRY_AUTHORED_RADIUS * 1.15);
    expect(wide(posed('Dain_FlurryShards', FLURRY_POSES.shards))).toBeLessThan(
      FLURRY_AUTHORED_RADIUS * 1.2,
    );
    expect(wide(vec3s(prim('Dain_FlurryScorch').attributes.POSITION!))).toBeCloseTo(
      FLURRY_AUTHORED_RADIUS,
      1,
    );
  });

  it('repeats its lick: the last pose of the flame is the first again', () => {
    const [first, last] = [
      posed('Dain_FlurryFlame', 0),
      posed('Dain_FlurryFlame', FLURRY_POSES.flame),
    ];
    const apart = Math.max(...first.flatMap((v, i) => v.map((c, k) => Math.abs(c - last[i]![k]!))));
    expect(apart).toBeLessThan(1e-4);
  });

  it('is made, and stays inside its share: painted, the rock textured, six draws', () => {
    for (const n of glb.nodes) expect(prim(n.name).attributes.COLOR_0, n.name).toBeTypeOf('number');
    for (const rock of ['Dain_FlurryGauntlet', 'Dain_FlurryShards']) {
      const material = glb.materials[prim(rock).material ?? -1];
      expect(material?.pbrMetallicRoughness?.baseColorTexture, rock).toBeDefined();
    }
    expect(glb.images).toHaveLength(1);
    const prims = glb.meshes.flatMap((m) => m.primitives);
    expect(prims).toHaveLength(6);
    const triangles = prims.reduce((n, p) => n + glb.accessors[p.indices ?? -1]!.count / 3, 0);
    expect(triangles).toBeGreaterThan(8000);
    expect(triangles).toBeLessThan(15_000);
    expect(statSync(path).size).toBeLessThan(1_050_000);
  });

  it('is warmed with the other spells and played by the key', () => {
    expect(EFFECT_FILES).toContain(EMBER_FLURRY_FILE);
    expect(SPELL_VFX.dain_E?.castFx).toBeTypeOf('function');
  });
});

describe('the beats of Ember Flurry', () => {
  it('waits for the fists to meet, then closes the cinder round them', () => {
    expect(CLASH_AT_MS).toBeCloseTo((2 / 24) * 1000);
    expect(kindleAt(CLASH_AT_MS)).toBe(0);
    expect(kindleAt(CLASH_AT_MS + KINDLE_MS)).toBeCloseTo(1);
    for (let ms = CLASH_AT_MS + 1; ms < 400; ms += 5) {
      expect(kindleAt(ms)).toBeGreaterThanOrEqual(0);
      expect(kindleAt(ms)).toBeLessThan(1.25);
    }
  });

  it('ends every shape inside its life, on a pose the file carries', () => {
    expect(clashAt(CLASH_MS)).toEqual({ pose: FLURRY_POSES.clash, opacity: 0 });
    expect(blowAt(0)).toEqual({ pose: 0, opacity: 1 });
    expect(blowAt(BLOW_MS)).toEqual({ pose: FLURRY_POSES.blow, opacity: 0 });
    expect(shardsAt(0).heat).toBe(1);
    expect(shardsAt(SHARDS_MS)).toEqual({ pose: FLURRY_POSES.shards, opacity: 0, heat: 0 });
    expect(starAt(0)).toBe(0);
    expect(starAt(600)).toBe(1);
    expect(starAt(STAR_MS)).toBe(0);
  });

  it('draws its fire over the ground, and flings its rock hot', () => {
    const fire = new THREE.MeshBasicMaterial();
    coverFire(fire);
    expect([fire.blending, fire.blendSrc, fire.blendDst]).toEqual([
      THREE.CustomBlending,
      THREE.OneFactor,
      THREE.OneMinusSrcAlphaFactor,
    ]);
    const shader = {
      vertexShader: 'void main() {\n#include <project_vertex>\n}',
      fragmentShader: 'void main() {\n#include <color_fragment>\n#include <alphatest_fragment>\n}',
    };
    fire.onBeforeCompile(shader as never, undefined as never);
    expect(shader.fragmentShader).toContain('vFacing');
    expect(shader.fragmentShader).toContain(`diffuseColor.a = ${FIRE_COVER}`);
    const rock = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    heatRock(rock, 1);
    expect(rock.material.color.r).toBeGreaterThan(rock.material.color.b);
    heatRock(rock, 0);
    expect(rock.material.color.toArray()).toEqual([1, 1, 1]);
  });
});

function fakeFx() {
  return {
    rings: { spawn: vi.fn() },
    timed: new TimedEffects(new THREE.Scene()),
    glowFlash: vi.fn(),
    sparkBurst: vi.fn(),
    lightPulse: vi.fn(),
    schedule: vi.fn(),
    onShake: vi.fn(),
    onSound: vi.fn(),
    groundAt: () => 0,
    reducedEffects: false,
  } as unknown as VfxSystem;
}

describe('the blow that spends the fists', () => {
  const at = { x: 70, z: 70 };
  const blows = (fx: VfxSystem) => vi.mocked(fx.rings.spawn).mock.calls;
  const armed = () => {
    const fx = fakeFx();
    const dain = createChampion(6, 0, at, DAIN);
    const embers = new Embers(new THREE.Group());
    embers.sync({ ...dain, fire: [0, 4] }, 1, fx);
    return { fx, dain, embers };
  };

  it('lands on the body his swing went for', () => {
    const { fx, dain, embers } = armed();
    embers.swing(() => ({ x: 72.4, z: 70.8 }));
    embers.sync(dain, 1.3, fx);
    expect(blows(fx)).toHaveLength(1);
    expect(blows(fx)[0]![0]).toBeCloseTo(72.4);
    expect(blows(fx)[0]![1]).toBeCloseTo(70.8);
    expect(blows(fx)[0]![2]).toBe(FLURRY_AUTHORED_RADIUS);
    // Heard there too, once.
    const [call, ...more] = vi.mocked(fx.onSound).mock.calls;
    expect([call![0], ...call!.slice(1).map((v) => Number(v).toFixed(1))]).toEqual([
      'flurry_blow',
      '72.4',
      '70.8',
    ]);
    expect(more).toHaveLength(0);
  });

  it('lands where the body stood when the blow kills it', () => {
    const { fx, dain, embers } = armed();
    let minion: { x: number; z: number } | null = { x: 73, z: 70 };
    embers.swing(() => minion);
    minion = { x: 72.8, z: 70.4 };
    embers.sync({ ...dain, fire: [0, 4] }, 1.2, fx);
    minion = null;
    embers.sync(dain, 1.3, fx);
    expect(blows(fx)[0]![0]).toBeCloseTo(72.8);
    expect(blows(fx)[0]![1]).toBeCloseTo(70.4);
  });

  it('lands at arm’s length when that body was carried far away', () => {
    const { fx, dain, embers } = armed();
    embers.swing(() => ({ x: 95, z: 70 }));
    embers.sync(dain, 1.3, fx);
    expect(blows(fx)[0]![0]).toBeCloseTo(at.x);
    expect(blows(fx)[0]![1]).toBeCloseTo(at.z + 1.8);
  });

  it('draws no blow when the fire is taken off him, or a replay is taken back', () => {
    const wiped = armed();
    wiped.embers.sync(wiped.dain, 1.3, wiped.fx);
    expect(blows(wiped.fx)).toHaveLength(0);
    expect(wiped.fx.onSound).not.toHaveBeenCalled();
    const back = armed();
    back.embers.swing(() => ({ x: 72, z: 70 }));
    back.embers.sync(back.dain, 0.5, back.fx);
    expect(blows(back.fx)).toHaveLength(0);
  });

  it('draws each blow of a flurry armed twice over', () => {
    const { fx, dain, embers } = armed();
    const empower = (until: number) =>
      ({ kind: 'empower', until, hits: 1, bonus: [], splash: [], splashRadius: 2 }) as never;
    const both = { ...dain, statuses: [empower(4), empower(6)] };
    expect(emberTimes(both, 3)?.[1]).toBe(4);
    embers.sync(both, 3, fx);
    embers.swing(() => ({ x: 72, z: 70 }));
    embers.sync({ ...dain, statuses: [empower(6)] }, 3.2, fx);
    expect(blows(fx)).toHaveLength(1);
    embers.swing(() => ({ x: 72, z: 70 }));
    embers.sync(dain, 3.9, fx);
    expect(blows(fx)).toHaveLength(2);
  });

  it('stays quiet when the fire goes out unspent', () => {
    const fx = fakeFx();
    const dain = createChampion(6, 0, at, DAIN);
    const embers = new Embers(new THREE.Group());
    embers.sync({ ...dain, fire: [0, 4] }, 1, fx);
    embers.sync(dain, 4, fx);
    expect(fx.rings.spawn).not.toHaveBeenCalled();
  });

  it('plays its light without the file, and without a body to ride', () => {
    const fx = fakeFx();
    flurryBlow(fx, 70, 70, 0, 1);
    flurryClash(fx, 70, 70, 0, 1, undefined);
    expect(fx.lightPulse).toHaveBeenCalledTimes(1);
    expect(fx.schedule).toHaveBeenCalled();
  });
});
