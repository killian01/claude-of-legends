// The light rung of the made bodies (src/render/champions/body_rung.ts,
// scripts/build_body_rungs.py): each light file is its body on fewer
// triangles, on the same skeleton (joints in the same order, the same
// attributes, the same bounds), and the rung swaps only the geometry, back
// and forth, on the meshes that carry one of its pairs.

import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BodyRung, fitsSkeleton } from '../src/render/champions/body_rung';
import { ALL_CHAMPION_VISUALS } from '../src/render/champions/manifest';

interface Gltf {
  meshes: {
    primitives: { attributes: Record<string, number>; indices?: number }[];
  }[];
  accessors: { count: number; min?: number[]; max?: number[] }[];
  nodes: { name?: string }[];
  skins?: { joints: number[] }[];
  images?: unknown[];
  animations?: unknown[];
}

const path = (url: string): string => fileURLToPath(new URL(`../public${url}`, import.meta.url));

function readGltf(url: string): Gltf {
  const buf = readFileSync(path(url));
  const len = buf.readUInt32LE(12);
  return JSON.parse(buf.subarray(20, 20 + len).toString('utf8')) as Gltf;
}

const prim = (g: Gltf) => g.meshes[0]!.primitives[0]!;
const triangles = (g: Gltf): number => g.accessors[prim(g).indices!]!.count / 3;
const joints = (g: Gltf): string[] =>
  (g.skins?.[0]?.joints ?? []).map((j) => g.nodes[j]?.name ?? '');

// The bodies made for the game from one skinned mesh (Sylra and Elowen are
// built of several and are not on the rung).
const LIGHT_BODIES = ['dain', 'ysmer', 'korrath', 'vesk'] as const;
// At most half of the full body: the rung is worth its swap.
const MAX_LITE_TRIANGLES = 8000;
const MAX_LITE_BYTES = 600_000;

describe('the light bodies', () => {
  it('are named for every made body of one skinned mesh', () => {
    for (const id of LIGHT_BODIES) {
      expect(ALL_CHAMPION_VISUALS[id]?.lite, id).toBe(`/models/champions/${id}_lite.glb`);
    }
    const named = Object.entries(ALL_CHAMPION_VISUALS)
      .filter(([, def]) => def.lite)
      .map(([id]) => id);
    expect(named.sort()).toEqual([...LIGHT_BODIES].sort());
  });

  for (const id of LIGHT_BODIES) {
    it(`${id}: the same body on the same skeleton, at most half its triangles`, () => {
      const def = ALL_CHAMPION_VISUALS[id]!;
      const full = readGltf(def.url);
      const lite = readGltf(def.lite!);
      expect(lite.meshes).toHaveLength(1);
      expect(lite.meshes[0]!.primitives).toHaveLength(1);
      expect(full.meshes[0]!.primitives).toHaveLength(1);
      // No clip and no image: those stay the full body's.
      expect(lite.images ?? []).toHaveLength(0);
      expect(lite.animations ?? []).toHaveLength(0);
      expect(statSync(path(def.lite!)).size).toBeLessThan(MAX_LITE_BYTES);
      expect(triangles(lite)).toBeLessThanOrEqual(MAX_LITE_TRIANGLES);
      expect(triangles(lite)).toBeLessThanOrEqual(triangles(full) / 2);
      // The skin indices point at the same bones.
      expect(joints(lite)).toEqual(joints(full));
      expect(Object.keys(prim(lite).attributes).sort()).toEqual(
        Object.keys(prim(full).attributes).sort(),
      );
      // In the same space: the bounds of the two meshes agree.
      const fa = full.accessors[prim(full).attributes.POSITION!]!;
      const la = lite.accessors[prim(lite).attributes.POSITION!]!;
      const span = Math.max(...fa.max!.map((m, i) => m - fa.min![i]!));
      for (let i = 0; i < 3; i++) {
        expect(Math.abs(la.min![i]! - fa.min![i]!), `${id} min ${i}`).toBeLessThan(span * 0.03);
        expect(Math.abs(la.max![i]! - fa.max![i]!), `${id} max ${i}`).toBeLessThan(span * 0.03);
      }
    });
  }
});

function skinnedGeometry(vertices: number, bone: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Array(vertices * 3).fill(0), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(vertices * 3).fill(0), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(vertices * 2).fill(0), 2));
  g.setAttribute(
    'skinIndex',
    new THREE.Uint16BufferAttribute(new Array(vertices * 4).fill(bone), 4),
  );
  g.setAttribute(
    'skinWeight',
    new THREE.Float32BufferAttribute(new Array(vertices * 4).fill(0.25), 4),
  );
  return g;
}

function body(geometry: THREE.BufferGeometry): THREE.SkinnedMesh {
  const bone = new THREE.Bone();
  const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshLambertMaterial());
  mesh.add(bone);
  mesh.bind(new THREE.Skeleton([bone, new THREE.Bone()]));
  return mesh;
}

describe('the body rung', () => {
  it('swaps the paired geometry on and off, and no other mesh', () => {
    const full = skinnedGeometry(30, 1);
    const lite = skinnedGeometry(9, 1);
    const rung = new BodyRung();
    rung.pair(full, lite);
    const scene = new THREE.Group();
    const a = body(full);
    const b = body(full);
    const stranger = body(skinnedGeometry(30, 0));
    const plain = new THREE.Mesh(full);
    scene.add(a, b, stranger, plain);
    const material = a.material;
    const skeleton = a.skeleton;

    expect(rung.apply(scene)).toBe(0);
    rung.lite = true;
    expect(rung.apply(scene)).toBe(2);
    expect([a.geometry, b.geometry]).toEqual([lite, lite]);
    // The material and the bones stay the clone's.
    expect(a.material).toBe(material);
    expect(a.skeleton).toBe(skeleton);
    expect(plain.geometry).toBe(full);
    // Applied again, nothing left to change.
    expect(rung.apply(scene)).toBe(0);
    rung.lite = false;
    expect(rung.apply(scene)).toBe(2);
    expect([a.geometry, b.geometry]).toEqual([full, full]);
  });

  it('refuses a light geometry that does not fit the skeleton', () => {
    const full = skinnedGeometry(30, 1);
    expect(fitsSkeleton(full, skinnedGeometry(9, 1), 2)).toBe(true);
    // A joint past the skeleton's last bone.
    expect(fitsSkeleton(full, skinnedGeometry(9, 2), 2)).toBe(false);
    // An attribute the full body's program was not built for.
    const extra = skinnedGeometry(9, 1);
    extra.setAttribute('uv1', new THREE.Float32BufferAttribute(new Array(18).fill(0), 2));
    expect(fitsSkeleton(full, extra, 2)).toBe(false);
    // No skin at all.
    const bare = skinnedGeometry(9, 1);
    bare.deleteAttribute('skinIndex');
    expect(fitsSkeleton(full, bare, 2)).toBe(false);
  });
});
