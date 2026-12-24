// A spell whose light opens at its caster's feet (src/render/spell_light.ts):
// Sabran's pulses carry a mark on the pooled light, and his body takes a
// marked light on its outline alone, so its coat keeps its own colors.

import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHAMPION_VISUALS } from '../src/render/champions/manifest';
import { PULSE_DECAY, SPARING_DECAY, spareFromSpellLight } from '../src/render/spell_light';
import { toonifyMaterials } from '../src/render/toon';
import {
  boltImpact,
  grave,
  openBarrow,
  setSabranTemplate,
  wakeCrack,
} from '../src/render/vfx/sabran_fx';
import { VfxSystem } from '../src/render/vfx/system';

beforeAll(async () => {
  const bytes = readFileSync('public/models/effects/sabran.glb');
  const data = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const gltf = await new GLTFLoader().parseAsync(data as ArrayBuffer, '');
  setSabranTemplate(gltf.scene);
});

beforeEach(() => {
  // The particles' sprite atlas is painted on a canvas; no painting here.
  vi.stubGlobal('document', {
    createElement: () => ({ width: 0, height: 0, getContext: () => null }),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// The fragment shader a material builds, as far as the lights go.
function built(material: THREE.Material): string {
  const shader = {
    uniforms: {},
    vertexShader: '',
    fragmentShader: '#include <lights_fragment_begin>\n#include <opaque_fragment>',
  };
  material.onBeforeCompile(
    shader as unknown as THREE.WebGLProgramParametersWithUniforms,
    null as unknown as THREE.WebGLRenderer,
  );
  return shader.fragmentShader;
}

const MARK = 'pointLight.decay >';

describe("a spell's light and its caster", () => {
  it('marks the pooled light of a spared pulse, and only while it holds it', () => {
    const fx = new VfxSystem(new THREE.Scene());
    fx.lightPulse(1, 2, 0xffffff, 4, 300, true);
    const [light] = fx.pooledLights();
    expect(light!.decay).toBe(SPARING_DECAY);
    fx.lightPulse(1, 2, 0xffffff, 9, 300);
    expect(light!.decay).toBe(PULSE_DECAY);
    fx.timed.dispose();
  });

  it('marks every pulse of his spells', () => {
    const scene = new THREE.Scene();
    const fx = new VfxSystem(scene);
    const pulse = vi.spyOn(fx, 'lightPulse');
    wakeCrack(fx, 0, 0, 4, 0);
    openBarrow(fx, 20, 0, 4);
    grave(fx, 40, 0, false);
    boltImpact(fx, 60, 0);
    expect(pulse).toHaveBeenCalledTimes(4);
    expect(pulse.mock.calls.map((call) => call[5])).toEqual([true, true, true, true]);
    fx.timed.dispose();
  });

  // Also fails if a change of three moves the line the guard is put after.
  it.each([THREE.MeshLambertMaterial, THREE.MeshToonMaterial])(
    'guards a marked light in the shader of a spared %o',
    (Kind) => {
      const material = new Kind();
      const key = material.customProgramCacheKey();
      spareFromSpellLight(material);
      expect(built(material)).toContain(MARK);
      expect(material.customProgramCacheKey()).not.toBe(key);
      expect(built(new Kind())).not.toContain(MARK);
    },
  );

  it('stays with his body through the toon pass, rim and all', () => {
    expect(CHAMPION_VISUALS.sabran?.sparedBySpellLight).toBe(true);
    const worn = new THREE.MeshLambertMaterial();
    spareFromSpellLight(worn);
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), worn);
    toonifyMaterials(mesh, true);
    const toon = mesh.material as unknown as THREE.Material;
    expect(toon).toBeInstanceOf(THREE.MeshToonMaterial);
    expect(built(toon)).toContain(MARK);
    expect(toon.customProgramCacheKey()).toContain('champion-rim');
  });
});
