import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { describe, expect, it, vi } from 'vitest';
import { fogDimTree, fogDimUniforms } from '../src/render/fog_dim';
import { Foliage } from '../src/render/foliage';
import { dressGarden } from '../src/render/orchard/garden';
import { keepFittings, raisedTrim } from '../src/render/orchard/paving';
import {
  finishRailings,
  loadRailings,
  recessMidFooting,
  replacedRailing,
} from '../src/render/orchard/railings';

function web(id: number, material: string) {
  return `WEB | web_floor_${String(id).padStart(2, '0')} VA04 | ${material}`;
}

describe('Orchard inlaid paving and balustrades', () => {
  it('replaces whole supports and keeps the original walk surfaces and towers', () => {
    for (const id of [49, 65, 66, 67, 68, 73, 74, 75, 209, 211, 214, 216, 250, 251, 254, 257]) {
      expect(replacedRailing(web(id, 'FortressFace'))).toBe(true);
    }
    for (const id of [254, 257]) expect(replacedRailing(web(id, 'Fortress'))).toBe(false);
    for (const id of [209, 214]) expect(replacedRailing(web(id, 'Obsidian'))).toBe(false);
    for (const id of [5, 6, 7, 8, 47, 51, 52, 58, 76, 77]) {
      expect(replacedRailing(web(id, 'Gold'))).toBe(true);
    }
    expect(replacedRailing(web(58, 'Amber'))).toBe(true);
    expect(replacedRailing(web(47, 'Fortress'))).toBe(true);
    expect(replacedRailing(web(51, 'FortressFace'))).toBe(true);
    expect(replacedRailing(web(76, 'Fortress'))).toBe(true);
    for (const id of [5, 6, 7, 8, 47, 76, 77]) {
      expect(replacedRailing(web(id, 'Limestone concentrique'))).toBe(false);
    }
    for (const id of [9, 15, 71, 130, 258]) {
      expect(replacedRailing(web(id, 'Gold'))).toBe(false);
    }
    for (const id of [9, 15, 47, 51, 58, 71, 130, 258]) {
      expect(raisedTrim(web(id, 'Gold'))).toBe(false);
    }
    for (const id of [2, 3, 4, 14, 16, 18, 64]) expect(raisedTrim(web(id, 'Gold'))).toBe(true);
    expect(raisedTrim(web(47, 'Bronze'))).toBe(true);
    expect(raisedTrim(web(58, 'Bronze'))).toBe(true);

    const deck = new THREE.BufferGeometry()
      .setFromPoints(
        [0.35, 0.96, 0.8, 1.52, 1.56, 1.54, 1.6, 1.6, 3.35].map(
          (h, i) => new THREE.Vector3(i, h, 0),
        ),
      )
      .setIndex([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    for (const [id, kept] of [
      [5, [0, 1, 2]],
      [51, [0, 1, 2]],
      [47, [6, 7, 8]],
    ] as const) {
      const geometry = deck.clone();
      keepFittings(web(id, 'Gold'), geometry);
      expect([...geometry.index!.array]).toEqual(kept);
    }
  });

  it('keeps the continuous footing inside the two mid-lane vaults', () => {
    const axis = new THREE.Vector3(0.739, 0, -0.674).normalize();
    const normal = new THREE.Vector3(-axis.z, 0, axis.x);
    const centre = new THREE.Vector3(75.391305, 1.377, -77.34783);
    const samples = [
      [-18, 6.06],
      [18, -6.06],
      [0, 3.8],
      [60, 6.06],
    ] as const;
    const geometry = new THREE.BufferGeometry().setFromPoints(
      samples.map(([t, d]) => centre.clone().addScaledVector(axis, t).addScaledVector(normal, d)),
    );
    recessMidFooting(geometry);
    for (const [i, [t, d]] of samples.entries()) {
      const offset = new THREE.Vector3()
        .fromBufferAttribute(geometry.getAttribute('position'), i)
        .sub(centre);
      expect(offset.dot(axis)).toBeCloseTo(t, 4);
      expect(offset.y).toBeCloseTo(0, 4);
      expect(offset.dot(normal)).toBeCloseTo([5.7, -5.7, d, d][i]!, 4);
    }
  });

  it('uses the stone surface and its own centre without extra geometry', () => {
    const root = new THREE.Group(),
      plants = new THREE.Group(),
      atlas = new THREE.Texture();
    const ground = new THREE.PlaneGeometry(29, 29).rotateX(-Math.PI / 2).translate(75, 1.62, -77);
    const material = new THREE.MeshStandardMaterial();
    material.name = web(47, 'Limestone concentrique');
    root.add(new THREE.Mesh(ground, material));
    dressGarden(root, { plants, atlas });
    const fog = fogDimUniforms(new THREE.Texture(), 156, () => 0.08);
    fogDimTree(root, fog);
    expect(root.children).toHaveLength(2);
    const shader = compile(material);
    expect(shader.uniforms.dial?.value.toArray()).toEqual([75, 77, 14.5]);
    expect(shader.uniforms.orchardGround?.value).toBe(atlas);
    expect(shader.uniforms.colFogMap).toBe(fog.colFogMap);
  });

  it('dresses all 458 cedars across six instanced variants', async () => {
    const bytes = readFileSync('src/render/orchard/cedars.glb');
    const { scene: cedars } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '');
    const root = new THREE.Group(),
      atlas = new THREE.Texture();
    dressGarden(root, { plants: new THREE.Group(), atlas, cedars });
    fogDimTree(
      root,
      fogDimUniforms(new THREE.Texture(), 156, () => 0.08),
    );
    const breeze = new Foliage(root, false);
    let trees = 0,
      variants = 0;
    root.traverse((part) => {
      if (!(part instanceof THREE.InstancedMesh)) return;
      variants++;
      trees += part.count;
      expect(part.count).toBeGreaterThan(0);
      expect(part.instanceMatrix.array.every(Number.isFinite)).toBe(true);
      expect(part.geometry.hasAttribute('color')).toBe(true);
      const weights = part.geometry.getAttribute('leafHeight');
      expect(Math.min(...weights.array)).toBe(0);
      expect(Math.max(...weights.array)).toBe(255);
      const shader = compile(part.material);
      expect(shader.uniforms.leafTime?.value).toBe(breeze.time.value);
      expect(shader.vertexShader).toContain('instanceMatrix[3].xyz');
      expect(shader.uniforms.orchardGround?.value).toBe(atlas);
      expect(shader.uniforms.colFogMap).toBeDefined();
    });
    expect(variants).toBe(6);
    expect(trees).toBe(458);
    breeze.dispose();
  });

  it('decodes the tiled Blender export without duplicate or collapsed faces', async () => {
    const bytes = readFileSync('src/render/orchard/railings.glb');
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const asset = await loader.parseAsync(Uint8Array.from(bytes).buffer, '');
    vi.spyOn(loader, 'loadAsync').mockResolvedValue(asset);
    const rails = await loadRailings(loader);
    const atlas = new THREE.Texture();
    finishRailings(rails, atlas);
    fogDimTree(
      rails,
      fogDimUniforms(new THREE.Texture(), 156, () => 0.08),
    );
    let faces = 0;
    const a = new THREE.Vector3(),
      b = a.clone(),
      c = a.clone();
    for (const part of rails.children) {
      if (!(part instanceof THREE.Mesh)) throw new Error('Missing railing mesh');
      expect(part.name).toMatch(/^Balustrade_/);
      expect(part.receiveShadow).toBe(true);
      const shader = compile(part.material);
      expect(shader.uniforms.orchardGround?.value).toBe(atlas);
      expect(shader.uniforms.colFogMap).toBeDefined();
      const p = part.geometry.getAttribute('position');
      const idx = part.geometry.index!.array;
      // Weld colour discontinuities before comparing triangles.
      const ids = new Map<string, number>();
      const vertices = Array.from({ length: p.count }, (_, i) => {
        const key = [p.getX(i), p.getY(i), p.getZ(i)].join(',');
        if (!ids.has(key)) ids.set(key, ids.size);
        return ids.get(key)!;
      });
      const seen = new Set<string>();
      for (let i = 0; i < idx.length; i += 3) {
        const x = idx[i],
          y = idx[i + 1],
          z = idx[i + 2];
        a.fromBufferAttribute(p, x);
        b.fromBufferAttribute(p, y).sub(a);
        c.fromBufferAttribute(p, z).sub(a);
        if (b.cross(c).lengthSq() < 1e-27) throw new Error(`Collapsed face in ${part.name}`);
        const key = [vertices[x], vertices[y], vertices[z]].sort().join('/');
        if (seen.has(key)) throw new Error(`Duplicate face in ${part.name}`);
        seen.add(key);
        faces++;
      }
    }
    expect(faces).toBeGreaterThan(0);
    expect(faces).toBeLessThan(350000);
  });
});

function compile(material: THREE.Material) {
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  } as THREE.WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  return shader;
}
