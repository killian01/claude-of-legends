// The fog of war above its sheet (src/render/fog_dim.ts): a tree crown or
// a tower rising past the sheet darkens by the fog in its own material,
// and what stands under the sheet is left to the sheet. Pure: the ground's
// height picture, where it is read, the rule per point, and the shader
// patch on three's own standard material.

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  aboveSheet,
  fogDimMaterial,
  fogDimShader,
  fogDimTree,
  fogDimUniforms,
  groundBytes,
  groundUv,
} from '../src/render/fog_dim';
import { FOG_LIFT, FOG_MARGIN, fogResolution } from '../src/render/fog_sheet';

const hill = (x: number, z: number): number => (Math.hypot(x - 50, z - 50) < 12 ? 3.5 : 0.2);

describe('the fog above its sheet', () => {
  it('pictures the ground height at every point within a byte step', () => {
    const size = 100;
    const cells = 21;
    const { data, min, span } = groundBytes(size, hill, cells, 0);
    expect(min).toBeCloseTo(0.2, 6);
    expect(span).toBeCloseTo(3.3, 6);
    for (let iz = 0; iz < cells; iz++) {
      for (let ix = 0; ix < cells; ix++) {
        const x = (ix / (cells - 1)) * size;
        const z = (iz / (cells - 1)) * size;
        const byte = data[(iz * cells + ix) * 4] ?? 0;
        expect(Math.abs(min + (byte / 255) * span - hill(x, z))).toBeLessThanOrEqual(span / 255);
      }
    }
  });

  it.each([156, 236])('reads each sampled point at its own texel center at %i m', (size) => {
    const { ground: cells, pixels, segments } = fogResolution(size);
    const uniforms = fogDimUniforms(new THREE.Texture(), size, hill);
    expect(uniforms.colFogGround.value.image).toMatchObject({ width: cells, height: cells });
    expect(uniforms.colFogCells.value).toBe(cells);
    expect(size / pixels).toBeLessThanOrEqual(156 / 128);
    expect((size + 2 * FOG_MARGIN) / segments).toBeLessThanOrEqual(196 / 78);
    expect((size + 2 * FOG_MARGIN) / (cells - 1)).toBeLessThanOrEqual(196 / 95);
    const reach = size + 2 * FOG_MARGIN;
    for (const i of [0, 7, cells - 1]) {
      const x = (i / (cells - 1)) * reach - FOG_MARGIN;
      const { u, v } = groundUv(x, x, size);
      expect(u).toBeCloseTo((i + 0.5) / cells, 9);
      expect(v).toBeCloseTo((i + 0.5) / cells, 9);
    }
  });

  it('darkens only what rises past the sheet over its ground', () => {
    // A tree crown eight meters over grass is above; a boulder is not.
    expect(aboveSheet(8, 0.2)).toBe(true);
    expect(aboveSheet(2, 0.2)).toBe(false);
    // On a raised disc the sheet rides higher with the ground.
    expect(aboveSheet(3.5 + FOG_LIFT - 0.1, 3.5)).toBe(false);
    expect(aboveSheet(3.5 + FOG_LIFT + 0.1, 3.5)).toBe(true);
  });

  it('patches the standard material the map is drawn with', () => {
    const shader = {
      vertexShader: THREE.ShaderLib.standard.vertexShader,
      fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    };
    expect(fogDimShader(shader)).toBe(true);
    expect(shader.vertexShader).toContain('vColFogAt = ( colFogFromWorld * modelMatrix');
    expect(shader.fragmentShader).toContain('colFogLift');
    // The fog comes after the lighting and before the dithering.
    const fog = shader.fragmentShader.indexOf('texture2D( colFogMap');
    expect(fog).toBeGreaterThan(shader.fragmentShader.indexOf('#include <colorspace_fragment>'));
    expect(fog).toBeLessThan(shader.fragmentShader.indexOf('#include <dithering_fragment>'));
    // A source without the chunks it hooks onto is left alone.
    const bare = { vertexShader: 'void main() {}', fragmentShader: 'void main() {}' };
    expect(fogDimShader(bare)).toBe(false);
    expect(bare.vertexShader).toBe('void main() {}');
  });

  it('gives every material under the scenery the shared uniforms, once', () => {
    const uniforms = fogDimUniforms(new THREE.Texture(), 100, hill);
    const crown = new THREE.MeshStandardMaterial();
    const trunk = new THREE.MeshLambertMaterial();
    const root = new THREE.Group();
    root.add(new THREE.Mesh(new THREE.BufferGeometry(), crown));
    root.add(new THREE.Mesh(new THREE.BufferGeometry(), trunk));
    fogDimTree(root, uniforms);
    const patch = crown.onBeforeCompile;
    fogDimMaterial(crown, uniforms);
    expect(crown.onBeforeCompile).toBe(patch);
    for (const [material, lib] of [
      [crown, THREE.ShaderLib.standard],
      [trunk, THREE.ShaderLib.lambert],
    ] as const) {
      const shader = {
        uniforms: {} as Record<string, THREE.IUniform>,
        vertexShader: lib.vertexShader,
        fragmentShader: lib.fragmentShader,
      } as unknown as THREE.WebGLProgramParametersWithUniforms;
      material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
      expect(shader.uniforms.colFogMap).toBe(uniforms.colFogMap);
      expect(shader.uniforms.colFogGround).toBe(uniforms.colFogGround);
      expect(shader.fragmentShader).toContain('vColFogAt.y > colGround + colFogLift');
      expect(material.customProgramCacheKey()).toContain('col-fog-dim');
    }
  });
});
