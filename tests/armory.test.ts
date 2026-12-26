// The Armory: the held weapons scripts/build_armory.py builds in Blender.
// Each file ships, is credited, is worn, stays a weapon's weight, keeps the
// scale it was authored at (size is its own longest span, so the grip at
// the origin lands on the bone as authored), and names the materials the
// loader recolors: an accent for the skin, a light for a flame.

import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  ALL_CHAMPION_VISUALS,
  ARMORY_FILES,
  propMaterialRole,
} from '../src/render/champions/manifest';

interface Accessor {
  min?: number[];
  max?: number[];
}
interface Gltf {
  materials?: { name?: string }[];
  meshes: { primitives: { attributes: { POSITION: number }; material?: number }[] }[];
  accessors: Accessor[];
  nodes: { translation?: number[]; rotation?: number[]; scale?: number[]; matrix?: number[] }[];
}

const publicPath = (url: string): string =>
  fileURLToPath(new URL(`../public${url}`, import.meta.url));

function readGltf(url: string): Gltf {
  const buf = readFileSync(publicPath(url));
  const len = buf.readUInt32LE(12);
  return JSON.parse(buf.subarray(20, 20 + len).toString('utf8')) as Gltf;
}

// The longest side of the bounding box of every position accessor.
function longestSpan(g: Gltf): number {
  let longest = 0;
  for (const axis of [0, 1, 2]) {
    let lo = Infinity;
    let hi = -Infinity;
    for (const mesh of g.meshes) {
      for (const prim of mesh.primitives) {
        const a = g.accessors[prim.attributes.POSITION];
        lo = Math.min(lo, a?.min?.[axis] ?? Infinity);
        hi = Math.max(hi, a?.max?.[axis] ?? -Infinity);
      }
    }
    longest = Math.max(longest, hi - lo);
  }
  return longest;
}

const url = (file: string): string => `/models/champions/${file}.glb`;
const worn = Object.entries(ALL_CHAMPION_VISUALS).flatMap(([id, def]) =>
  (def.props ?? []).map((p) => ({ id, prop: p })),
);

describe('the Armory', () => {
  it('is worn: every file by some champion, at its authored scale, grip on the bone', () => {
    for (const file of ARMORY_FILES) {
      // A second node of the same file is a part of it, measured apart below.
      const wearers = worn.filter((w) => w.prop.url === url(file) && w.prop.node !== 'Lantern');
      expect(wearers.length, file).toBeGreaterThan(0);
      const span = longestSpan(readGltf(url(file)));
      for (const { id, prop } of wearers) {
        expect(prop.anchor, `${id} ${file}`).toBe('origin');
        expect(Math.abs((prop.size ?? 1) - span), `${id} ${file} size vs span`).toBeLessThan(0.002);
      }
    }
  });

  it('ships every file at a weapon weight, with its node at the origin', () => {
    for (const file of ARMORY_FILES) {
      expect(statSync(publicPath(url(file))).size, file).toBeLessThan(1_000_000);
      for (const node of readGltf(url(file)).nodes) {
        expect(node.translation ?? [0, 0, 0], file).toEqual([0, 0, 0]);
        expect(node.matrix, file).toBeUndefined();
        expect(node.rotation ?? [0, 0, 0, 1], file).toEqual([0, 0, 0, 1]);
        expect(node.scale ?? [1, 1, 1], file).toEqual([1, 1, 1]);
      }
    }
  });

  // A thing in the hand is a few pixels at a match's distance, drawn once per
  // champion on screen: its triangles and its draws stay a prop's.
  it("draws every file at a prop's cost: few triangles, few primitives", () => {
    for (const file of ARMORY_FILES) {
      const g = readGltf(url(file)) as Gltf & { accessors: { count: number }[] };
      const prims = g.meshes.flatMap((m) => m.primitives) as { indices?: number }[];
      // Every primitive indexed, so its count is its triangles.
      for (const p of prims) expect(p.indices, file).toBeDefined();
      const triangles = prims.reduce((n, p) => n + (g.accessors[p.indices!]?.count ?? 0) / 3, 0);
      expect(prims.length, file).toBeLessThanOrEqual(5);
      expect(triangles, file).toBeLessThanOrEqual(2500);
    }
  });

  it('carries the skin on every weapon, and the lantern its own light', () => {
    for (const file of ARMORY_FILES) {
      const g = readGltf(url(file));
      const used = g.meshes.flatMap((m) =>
        m.primitives.map((p) => g.materials?.[p.material ?? -1]?.name ?? ''),
      );
      expect(used.map(propMaterialRole), file).toContain('accent');
    }
    const lantern = readGltf(url('ysmer_lantern'));
    const lit = lantern.meshes.flatMap((m) =>
      m.primitives.map((p) => lantern.materials?.[p.material ?? -1]?.name ?? ''),
    );
    expect(lit.map(propMaterialRole)).toContain('light');
  });

  it("paints Ysmer's staff: one picture on all of it, the skin's collar included", () => {
    const g = readGltf(url('ysmer_lantern')) as unknown as Omit<Gltf, 'materials'> & {
      images?: unknown[];
      materials?: {
        name?: string;
        pbrMetallicRoughness?: { baseColorTexture?: { index: number } };
      }[];
    };
    expect(g.images).toHaveLength(1);
    const painted = (g.materials ?? []).filter((m) => m.pbrMetallicRoughness?.baseColorTexture);
    expect(painted.map((m) => m.name).sort()).toEqual(['accent', 'light_pane', 'painted']);
    expect(g.meshes.flatMap((m) => m.primitives)).toHaveLength(3);
  });

  it("plants Ysmer's staff from her fist to the ground, taller than her", () => {
    const ysmer = ALL_CHAMPION_VISUALS.ysmer;
    const staff = ysmer?.props?.find((p) => p.url === url('ysmer_lantern'));
    expect(staff).toBeDefined();
    // Held in the middle of the fist, not at the wrist the hand bone marks.
    const [x, y, z] = staff?.pos ?? [0, 0, 0];
    expect(Math.hypot(x, y, z)).toBeGreaterThan(0.15);
    // The shaft reaches below the grip as far as her fist stands from the
    // ground on her stance (about 2.5 world units), and its crook over her hood.
    const g = readGltf(url('ysmer_lantern'));
    let low = Number.POSITIVE_INFINITY;
    for (const mesh of g.meshes) {
      for (const prim of mesh.primitives) {
        const a = g.accessors[prim.attributes.POSITION];
        low = Math.min(low, a?.min?.[1] ?? low);
      }
    }
    expect(low).toBeLessThan(-2.3);
    expect(staff?.size ?? 0).toBeGreaterThan(ysmer?.height ?? 0);
  });

  it('reads material roles by name', () => {
    expect(propMaterialRole('accent')).toBe('accent');
    expect(propMaterialRole('light')).toBe('light');
    expect(propMaterialRole('light_pane')).toBe('light');
    expect(propMaterialRole('steel')).toBeNull();
    expect(propMaterialRole('accent_dark')).toBeNull();
  });

  it('credits every file', () => {
    const credits = readFileSync(fileURLToPath(new URL('../CREDITS.md', import.meta.url)), 'utf8');
    for (const file of ARMORY_FILES) expect(credits, file).toContain(`${file}.glb`);
  });
});
