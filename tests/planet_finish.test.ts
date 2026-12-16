import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { describe, expect, it } from 'vitest';
import { DUSK_UNIFORMS, duskTree } from '../src/render/planet_dusk';
import { finishPlanet } from '../src/render/planet_surfaces';

type Surface = { material: number; attributes: { POSITION: number; COLOR_0: number } };
type Part = { name: string; primitives: Surface[] };

async function readMasks(file: string) {
  const bytes = readFileSync(new URL(`../public/map/planet/${file}`, import.meta.url));
  const end = 20 + bytes.readUInt32LE(12);
  const doc = JSON.parse(bytes.toString('utf8', 20, end));
  const shapes: Part[] = doc.meshes;
  const bridges = shapes.filter((m) => /^bridge_\d+$/.test(m.name));
  expect(bridges).toHaveLength(4);
  expect(shapes.filter((m) => /^ramp_\d+$/.test(m.name))).toHaveLength(11);
  for (const bridge of bridges) {
    const materials = bridge.primitives.map((p) => doc.materials[p.material].name);
    expect(materials).toContain('Flagstone');
    expect(materials).toContain('Limestone');
  }
  const masks = new Map<string, Buffer>();
  await MeshoptDecoder.ready;
  for (const part of shapes.filter((m) => m.name === 'Terrain' || m.name === 'Water')) {
    for (const p of part.primitives) {
      const color = doc.accessors[p.attributes.COLOR_0];
      expect(color.count).toBe(doc.accessors[p.attributes.POSITION].count);
      expect(color.normalized).toBe(true);
      const view = doc.bufferViews[color.bufferView].extensions.EXT_meshopt_compression;
      const start = end + 8 + view.byteOffset;
      const rgba = Buffer.alloc(view.count * view.byteStride);
      MeshoptDecoder.decodeGltfBuffer(
        rgba,
        view.count,
        view.byteStride,
        bytes.subarray(start, start + view.byteLength),
        view.mode,
        view.filter,
      );
      const name = doc.materials[p.material].name;
      expect(
        rgba.some((v, i) => i % 4 === 0 && v > 128),
        name,
      ).toBe(true);
      expect(
        rgba.some((v, i) => i % 4 === 0 && v < 64),
        name,
      ).toBe(true);
      if (name !== 'Water')
        expect(
          rgba.some((v, i) => i % 4 === 2 && v > 180),
          name,
        ).toBe(true);
      masks.set(name, rgba);
    }
  }
  expect(masks.size).toBe(7);
  return masks;
}

describe('Wanderseed surface finish', () => {
  it('ships the same paving, contact shade and shoreline in both models', async () => {
    const full = await readMasks('planet.glb');
    const phone = await readMasks('planet-light.glb');
    for (const [name, mask] of full) expect(mask.equals(phone.get(name)!), name).toBe(true);
  });

  it('combines the globe paint with fog, time and the cutaway on props', () => {
    const root = new THREE.Group();
    function part(name: string, mask = false) {
      const g = new THREE.BufferGeometry();
      if (mask) g.setAttribute('color', new THREE.Uint8BufferAttribute([255, 0, 0, 255], 4, true));
      const m = new THREE.MeshStandardMaterial({ name, vertexColors: mask });
      const mesh = new THREE.Mesh(g, m);
      mesh.name = mask ? 'Terrain' : name;
      root.add(mesh);
      return m;
    }
    const land = part('PlanetGround_1', true);
    const water = part('Water', true);
    const stone = part('Flagstone');
    const canopy = part('Olive');
    const legacy = part('PlanetGround_2');
    duskTree(root);
    finishPlanet(root);
    const compile = (m: THREE.Material) => {
      const shader = {
        uniforms: {} as Record<string, unknown>,
        vertexShader: THREE.ShaderLib.standard!.vertexShader,
        fragmentShader: THREE.ShaderLib.standard!.fragmentShader,
      };
      m.onBeforeCompile(
        shader as unknown as THREE.WebGLProgramParametersWithUniforms,
        {} as THREE.WebGLRenderer,
      );
      expect(shader.uniforms.colTime).toBe(DUSK_UNIFORMS.colTime);
      expect(shader.uniforms.colFogMap).toBe(DUSK_UNIFORMS.colFogMap);
      return shader.fragmentShader;
    };
    expect(compile(land)).toContain('seedStone');
    expect(compile(land)).not.toContain('#include <color_fragment>');
    expect(compile(water)).toContain('float depth');
    expect(compile(legacy)).toContain('#include <color_fragment>');
    expect(compile(stone)).toContain('#define COL_FADE');
    expect(compile(canopy)).toContain('float bud');
    expect(
      new Set([land, stone, water, canopy, legacy].map((m) => m.customProgramCacheKey())).size,
    ).toBe(5);
  });
});
