import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Foliage, prepareFoliage } from '../src/render/foliage';
import { duskMaterial } from '../src/render/planet_dusk';
import { PlanetCuller } from '../src/render/planet_tiles';

function compile(material: THREE.Material, lib: 'standard' | 'depth') {
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib[lib].vertexShader,
    fragmentShader: THREE.ShaderLib[lib].fragmentShader,
  } as THREE.WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  return shader;
}

describe('foliage', () => {
  it('pins the base and only moves foliage on the Orchard', () => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([1, 0.3, 0, 0, 3.3, 0, -1, 6.3, 0], 3),
    );
    prepareFoliage(geometry, 'WEB | VA45 | ecorce striee des cypres');
    expect(geometry.hasAttribute('leafHeight')).toBe(false);
    prepareFoliage(geometry, 'WEB | VA36 | FirLight nuances du bosquet');
    const heights = geometry.getAttribute('leafHeight');
    expect(heights.getX(0)).toBe(0);
    expect(heights.getX(1)).toBeCloseTo(0.5);
    expect(heights.getX(2)).toBe(1);
  });

  it('keeps plant-local height through tiling, Dusk and shadow rendering', () => {
    const root = new THREE.Group();
    const geometry = new THREE.BoxGeometry(1, 4, 1);
    const material = new THREE.MeshStandardMaterial({ name: 'Cypress' });
    prepareFoliage(geometry, material.name);
    const tree = new THREE.Mesh(geometry, material);
    tree.rotation.z = -Math.PI / 2;
    tree.position.x = 82;
    tree.castShadow = true;
    root.add(tree);
    duskMaterial(material, true);
    const tiles = new PlanetCuller(root, 80);
    const batch = tiles.batches[0]!.mesh;
    const heights = batch.geometry.getAttribute('leafHeight');
    for (let index = 0; index < heights.count; index++) {
      const east = batch.geometry.getAttribute('position').getX(index);
      expect(heights.getX(index)).toBeCloseTo((east - 80) / 4);
    }
    const foliage = new Foliage(root, true);
    const visible = compile(material, 'standard');
    const shadow = compile(batch.customDepthMaterial!, 'depth');
    expect(visible.fragmentShader).toContain('colDuskOn');
    expect(visible.fragmentShader).toContain('diffuseColor.rgb *= leafTint');
    for (const shader of [visible, shadow]) {
      expect(shader.uniforms.leafTime).toBe(foliage.time);
      expect(shader.vertexShader).toContain('#define LEAF_PLANET');
      expect(shader.vertexShader).toContain('transformed += breeze');
    }
    foliage.dispose();
  });
});
