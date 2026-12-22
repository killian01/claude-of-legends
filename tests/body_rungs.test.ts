// The light rung of the made bodies (src/render/champions/body_rung.ts,
// scripts/build_body_rungs.py): each light file is its body on fewer
// triangles, on the same skeleton (joints in the same order, the same
// attributes, the same bounds), and the rung swaps only the geometry, back
// and forth, on the meshes that carry one of its pairs. A body of several
// parts is one mesh there, drawn by its largest part. How its joints hold
// their volume through the clips is tests/caster_skin.test.ts.

import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BodyRung, fitsSkeleton, skinnedParts } from '../src/render/champions/body_rung';
import { ALL_CHAMPION_VISUALS } from '../src/render/champions/manifest';
import { attachGhosts } from '../src/render/planet_ghost';

interface Gltf {
  meshes: {
    primitives: { attributes: Record<string, number>; indices?: number; material?: number }[];
  }[];
  materials?: { name?: string }[];
  accessors: { count: number; min?: number[]; max?: number[] }[];
  nodes: { name?: string; mesh?: number; skin?: number }[];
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
// The skinned parts of a body: a rigid held thing (Sylra's staff) is none.
const parts = (g: Gltf) =>
  g.nodes
    .filter((n) => n.mesh !== undefined && n.skin !== undefined)
    .map((n) => g.meshes[n.mesh!]!.primitives[0]!);
const triangles = (g: Gltf): number =>
  parts(g).reduce((sum, p) => sum + g.accessors[p.indices!]!.count / 3, 0);
function bounds(g: Gltf): { min: number[]; max: number[] } {
  const all = parts(g).map((p) => g.accessors[p.attributes.POSITION!]!);
  const over = (pick: (...v: number[]) => number, end: 'min' | 'max'): number[] =>
    [0, 1, 2].map((i) => pick(...all.map((a) => a[end]![i]!)));
  return { min: over(Math.min, 'min'), max: over(Math.max, 'max') };
}
const joints = (g: Gltf): string[] =>
  (g.skins?.[0]?.joints ?? []).map((j) => g.nodes[j]?.name ?? '');

// The textured bodies made for the game, and the skinned parts of each.
const LIGHT_BODIES = { dain: 1, ysmer: 1, korrath: 1, vesk: 1, sylra: 8, elowen: 7 } as const;
const LIGHT_IDS = Object.keys(LIGHT_BODIES) as (keyof typeof LIGHT_BODIES)[];
// At most half of the full body: the rung is worth its swap.
const MAX_LITE_TRIANGLES = 8000;
const MAX_LITE_BYTES = 600_000;

describe('the light bodies', () => {
  it('are named for every textured body, whatever its parts', () => {
    for (const id of LIGHT_IDS) {
      expect(ALL_CHAMPION_VISUALS[id]?.lite, id).toBe(`/models/champions/${id}_lite.glb`);
    }
    const named = Object.entries(ALL_CHAMPION_VISUALS)
      .filter(([, def]) => def.lite)
      .map(([id]) => id);
    expect(named.sort()).toEqual([...LIGHT_IDS].sort());
  });

  for (const id of LIGHT_IDS) {
    it(`${id}: the same body on the same skeleton, at most half its triangles`, () => {
      const def = ALL_CHAMPION_VISUALS[id]!;
      const full = readGltf(def.url);
      const lite = readGltf(def.lite!);
      expect(lite.meshes).toHaveLength(1);
      expect(lite.meshes[0]!.primitives).toHaveLength(1);
      expect(parts(full)).toHaveLength(LIGHT_BODIES[id]);
      expect(parts(lite)).toHaveLength(1);
      // One mesh wears one material: parts that part ways would keep the full
      // body on the light rung without a word.
      const paints = new Set(parts(full).map((p) => full.materials?.[p.material ?? -1]?.name));
      expect(paints.size).toBe(1);
      if (LIGHT_BODIES[id] > 1) expect([...paints][0]).toBeTruthy();
      // No clip and no image: those stay the full body's.
      expect(lite.images ?? []).toHaveLength(0);
      expect(lite.animations ?? []).toHaveLength(0);
      expect(statSync(path(def.lite!)).size).toBeLessThan(MAX_LITE_BYTES);
      expect(triangles(lite)).toBeLessThanOrEqual(MAX_LITE_TRIANGLES);
      expect(triangles(lite)).toBeLessThanOrEqual(triangles(full) / 2);
      // The skin indices point at the same bones.
      expect(joints(lite)).toEqual(joints(full));
      for (const part of parts(full))
        expect(Object.keys(prim(lite).attributes).sort()).toEqual(
          Object.keys(part.attributes).sort(),
        );
      // In the same space: the bounds of the two meshes agree.
      const fa = bounds(full);
      const la = bounds(lite);
      const span = Math.max(...fa.max.map((m, i) => m - fa.min[i]!));
      for (let i = 0; i < 3; i++) {
        expect(Math.abs(la.min[i]! - fa.min[i]!), `${id} min ${i}`).toBeLessThan(span * 0.03);
        expect(Math.abs(la.max[i]! - fa.max[i]!), `${id} max ${i}`).toBeLessThan(span * 0.03);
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

  it('draws a body of several parts as one, and gives the parts back', () => {
    const paint = (mesh: THREE.SkinnedMesh, name: string): THREE.SkinnedMesh => {
      mesh.material = new THREE.MeshLambertMaterial();
      (mesh.material as THREE.Material).name = name;
      return mesh;
    };
    const figure = new THREE.Group();
    const sleeve = paint(body(skinnedGeometry(12, 1)), 'Robe');
    const torso = paint(body(skinnedGeometry(30, 1)), 'Robe');
    const hat = paint(body(skinnedGeometry(6, 1)), 'Robe');
    const staff = new THREE.Mesh(skinnedGeometry(9, 0), new THREE.MeshLambertMaterial());
    figure.add(sleeve, torso, hat, staff);
    // The largest first: it is the one that draws the light body.
    const [lead, ...rest] = skinnedParts(figure);
    expect(lead).toBe(torso);
    expect(rest).toHaveLength(2);

    const full = torso.geometry;
    const lite = skinnedGeometry(15, 1);
    const rung = new BodyRung();
    rung.pair(
      full,
      lite,
      rest.map((m) => m.geometry),
    );
    const camera = new THREE.PerspectiveCamera();
    const drawn = () =>
      [sleeve, torso, hat, staff].map((m) => m.visible && m.layers.test(camera.layers));
    torso.computeBoundingSphere();
    rung.lite = true;
    expect(rung.apply(figure)).toBe(1);
    expect(torso.geometry).toBe(lite);
    expect(drawn()).toEqual([false, true, false, true]);
    // The torso's own bounds would cull the whole body: it takes the light
    // geometry's, widened.
    expect(torso.boundingSphere!.radius).toBeCloseTo(lite.boundingSphere!.radius * 2.2);
    expect(rung.apply(figure)).toBe(0);
    rung.lite = false;
    expect(rung.apply(figure)).toBe(1);
    expect(torso.geometry).toBe(full);
    expect(drawn()).toEqual([true, true, true, true]);

    // One mesh cannot wear two materials: such a body keeps its parts.
    paint(hat, 'Straw');
    expect(skinnedParts(figure)).toEqual([]);
  });

  it('gives a silhouette only to the part that draws, whichever comes first', () => {
    const figure = new THREE.Group();
    const torso = body(skinnedGeometry(30, 1));
    const sleeve = body(skinnedGeometry(12, 1));
    figure.add(torso, sleeve);
    const rung = new BodyRung();
    rung.pair(torso.geometry, skinnedGeometry(15, 1), [sleeve.geometry]);
    rung.lite = true;
    rung.apply(figure);
    // The twins attached once the body is already on the light rung.
    attachGhosts(figure, new THREE.MeshBasicMaterial());
    const camera = new THREE.PerspectiveCamera();
    const twins = () =>
      [torso, sleeve].map((m) =>
        m.children.find((c) => c.userData.ghost)!.layers.test(camera.layers),
      );
    expect(twins()).toEqual([true, false]);
    rung.lite = false;
    rung.apply(figure);
    expect(twins()).toEqual([true, true]);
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
