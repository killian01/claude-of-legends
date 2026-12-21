// Cinder Guard (scripts/build_dain_guard.py, played by
// src/render/vfx/dain_guard.ts): the file carries the parts the runtime
// looks up, drawn at the sim's radius, and the beats end inside their life.

import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { EFFECT_FILES } from '../src/render/champions/warm_files';
import { SPELL_VFX } from '../src/render/vfx/catalog';
import { CINDER_GUARD_FILE } from '../src/render/vfx/dain_fx';
import {
  GUARD_AUTHORED_RADIUS,
  GUARD_POSES,
  LANDING_MS,
  landingAt,
  SCORCH_MS,
  scorchAt,
  WARD_RISE_MS,
  WARD_SINK_MS,
  WARD_THROW_MS,
  wardRise,
  wardSink,
  wardThrow,
} from '../src/render/vfx/dain_guard';
import { GUARD_RADIUS } from '../src/render/vfx/embers';
import { DAIN } from '../src/sim/content/champions/dain';

interface Accessor {
  bufferView: number;
  byteOffset?: number;
  count: number;
  type: string;
  componentType: number;
}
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
  images?: { mimeType?: string }[];
  accessors: Accessor[];
  bufferViews: { byteOffset?: number; byteLength: number }[];
}

const path = fileURLToPath(
  new URL(`../public/models/effects/${CINDER_GUARD_FILE}`, import.meta.url),
);
const buf = readFileSync(path);
const jsonLen = buf.readUInt32LE(12);
const glb = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) as Glb;
const bin = buf.subarray(20 + jsonLen + 8);
const node = (name: string) => glb.nodes.find((n) => n.name === name);
const prim = (name: string) => glb.meshes[node(name)?.mesh ?? -1]!.primitives[0]!;

function vec3s(index: number): number[][] {
  const a = glb.accessors[index]!;
  const view = glb.bufferViews[a.bufferView]!;
  const start = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const out: number[][] = [];
  for (let i = 0; i < a.count; i++) {
    const o = start + i * 12;
    out.push([bin.readFloatLE(o), bin.readFloatLE(o + 4), bin.readFloatLE(o + 8)]);
  }
  return out;
}

// The widest a part reaches across the ground (glTF x and z) at a pose.
function reach(name: string, pose: number): number {
  const p = prim(name);
  const base = vec3s(p.attributes.POSITION!);
  const delta = vec3s(p.targets![pose]!.POSITION);
  return Math.max(...base.map((v, i) => Math.hypot(v[0]! + delta[i]![0]!, v[2]! + delta[i]![2]!)));
}

describe('the Cinder Guard file', () => {
  it('ships the landing, the ward, the sheath and the scorch, tagged', () => {
    const kinds = glb.nodes.map((n) => `${n.name}:${String(n.extras?.effectKind)}`).sort();
    expect(kinds).toEqual([
      'Dain_GuardLanding:landing',
      'Dain_GuardScorch:scorch',
      'Dain_GuardSheath:sheath',
      'Dain_GuardWard:ward',
    ]);
  });

  it('carries one pose per key the runtime plays', () => {
    expect(prim('Dain_GuardLanding').targets).toHaveLength(GUARD_POSES.landing + 1);
    expect(prim('Dain_GuardWard').targets).toHaveLength(GUARD_POSES.ward + 1);
  });

  it('is drawn at the radius the sim burns and bursts over', () => {
    const w = DAIN.abilities.W.spec;
    if (w.kind !== 'dash') throw new Error('Cinder Guard is a dash');
    expect(w.landRadius).toBe(GUARD_AUTHORED_RADIUS);
    const shield = w.selfEffects?.find((e) => e.kind === 'shield');
    expect(shield?.kind === 'shield' ? shield.burst?.radius : 0).toBe(GUARD_AUTHORED_RADIUS);
    expect(GUARD_RADIUS).toBe(GUARD_AUTHORED_RADIUS);
    // The wall of flame reaches the burn's edge and no further than its tips.
    const landed = reach('Dain_GuardLanding', GUARD_POSES.landing);
    expect(landed).toBeGreaterThan(GUARD_AUTHORED_RADIUS * 0.95);
    expect(landed).toBeLessThan(GUARD_AUTHORED_RADIUS * 1.15);
    // The scorch is the burn's ground.
    const scorch = vec3s(prim('Dain_GuardScorch').attributes.POSITION!);
    const far = Math.max(...scorch.map((v) => Math.hypot(v[0]!, v[2]!)));
    expect(far).toBeCloseTo(GUARD_AUTHORED_RADIUS, 1);
    // Standing, the slabs ring him; thrown, they land about the burst's edge.
    expect(reach('Dain_GuardWard', GUARD_POSES.wardStand)).toBeLessThan(2.6);
    const thrown = reach('Dain_GuardWard', GUARD_POSES.ward);
    expect(thrown).toBeGreaterThan(GUARD_AUTHORED_RADIUS);
    expect(thrown).toBeLessThan(GUARD_AUTHORED_RADIUS * 1.35);
  });

  it('is made: painted, the slabs textured, the scorch over the ground by alpha', () => {
    for (const n of glb.nodes) expect(prim(n.name).attributes.COLOR_0, n.name).toBeTypeOf('number');
    const colourType = (name: string) => glb.accessors[prim(name).attributes.COLOR_0!]!.type;
    expect(colourType('Dain_GuardScorch')).toBe('VEC4');
    expect(colourType('Dain_GuardLanding')).toBe('VEC3');
    const ward = prim('Dain_GuardWard');
    expect(ward.attributes.TEXCOORD_0).toBeTypeOf('number');
    const material = glb.materials[ward.material ?? -1];
    expect(material?.pbrMetallicRoughness?.baseColorTexture).toBeDefined();
    expect(glb.images).toHaveLength(1);
  });

  it('stays inside its share: four draw calls, under 12,000 triangles and 1.1 MB', () => {
    expect(statSync(path).size).toBeLessThan(1_100_000);
    const prims = glb.meshes.flatMap((m) => m.primitives);
    expect(prims).toHaveLength(4);
    const triangles = prims.reduce((n, p) => n + glb.accessors[p.indices ?? -1]!.count / 3, 0);
    expect(triangles).toBeGreaterThan(6000);
    expect(triangles).toBeLessThan(12_000);
  });

  it('is loaded by dain_fx.ts and warmed with the other spells', () => {
    const src = readFileSync(
      fileURLToPath(new URL('../src/render/vfx/dain_fx.ts', import.meta.url)),
      'utf8',
    );
    expect(src).toContain(`load('${CINDER_GUARD_FILE}')`);
    expect(EFFECT_FILES).toContain(CINDER_GUARD_FILE);
  });
});

describe('the Cinder Guard beats', () => {
  it('throws the wall out at once and spends it inside its life', () => {
    expect(landingAt(0).opacity).toBeGreaterThan(0.9);
    expect(landingAt(300).pose).toBe(GUARD_POSES.landing);
    expect(landingAt(LANDING_MS).opacity).toBeLessThan(0.05);
  });

  it('tears the slabs up within a quarter second and holds them', () => {
    expect(wardRise(0)).toBe(0);
    expect(wardRise(WARD_RISE_MS)).toBe(GUARD_POSES.wardStand);
    expect(wardRise(3000)).toBe(GUARD_POSES.wardStand);
  });

  it('throws them out on a break and sinks them on the expiry, each gone at its end', () => {
    expect(wardThrow(0).pose).toBe(GUARD_POSES.wardStand);
    expect(wardThrow(WARD_THROW_MS).pose).toBe(GUARD_POSES.ward);
    expect(wardThrow(WARD_THROW_MS).opacity).toBeLessThan(0.05);
    // A break mid-rise throws them from where they stood, never snapping up first.
    expect(wardThrow(0, 1.5).pose).toBe(1.5);
    expect(wardThrow(WARD_THROW_MS, 1.5).pose).toBe(GUARD_POSES.ward);
    expect(wardSink(0).pose).toBe(GUARD_POSES.wardStand);
    expect(wardSink(WARD_SINK_MS)).toEqual({ pose: 0, opacity: 0 });
  });

  it('leaves the scorch hot, then cooled to nothing', () => {
    expect(scorchAt(200)).toBe(1);
    expect(scorchAt(SCORCH_MS)).toBe(0);
  });

  it('cracks the ground he leaps from on the cast', () => {
    expect(SPELL_VFX.dain_W?.castFx).toBeTypeOf('function');
  });
});
