import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { fogDimTree, fogDimUniforms } from '../src/render/fog_dim';
import { refineOrchard } from '../src/render/orchard/light';

function surface(name: string) {
  const material = new THREE.MeshStandardMaterial();
  material.name = name;
  return new THREE.Mesh(new THREE.BufferGeometry(), material);
}

describe('Star Orchard lighting preview', () => {
  it('only treats named map surfaces and preserves team crystals', () => {
    const tower = surface('WEB | VA06 | Facade peinte bleu et or.001');
    const crystal = surface('WEB | VA26 | cristal ambre des sentinelles');
    crystal.material.emissive.setHex(0xff7970);
    const other = surface('Gold');
    const unmodified = other.material.onBeforeCompile;
    refineOrchard(new THREE.Group().add(tower, crystal, other));
    expect(tower.castShadow).toBe(true);
    expect(crystal.material.emissive.getHex()).toBe(0xff7970);
    expect(crystal.material.onBeforeCompile).toBe(unmodified);
    expect(other.material.onBeforeCompile).toBe(unmodified);
    expect(other.castShadow).toBe(false);
  });

  it('keeps three distinct programs under the same fog of war', () => {
    const surfaces = ['Gold', 'Obsidian', 'coeur saphir du sanctum'].map((name) =>
      surface(`WEB | VA04 | ${name}`),
    );
    const root = new THREE.Group().add(...surfaces);
    refineOrchard(root);
    const fog = fogDimUniforms(new THREE.Texture(), 150, () => 0);
    fogDimTree(root, fog);
    expect(new Set(surfaces.map(({ material }) => material.customProgramCacheKey())).size).toBe(3);
    for (const { material } of surfaces) {
      const shader = {
        uniforms: {},
        vertexShader: THREE.ShaderLib.standard.vertexShader,
        fragmentShader: THREE.ShaderLib.standard.fragmentShader,
      } as THREE.WebGLProgramParametersWithUniforms;
      material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
      expect(shader.uniforms.colFogMap).toBe(fog.colFogMap);
      const highlight = shader.fragmentShader.indexOf('outgoingLight +=');
      expect(highlight).toBeGreaterThan(0);
      expect(highlight).toBeLessThan(shader.fragmentShader.indexOf('#include <opaque_fragment>'));
    }
  });
});
