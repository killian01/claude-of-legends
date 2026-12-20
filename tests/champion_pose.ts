import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { afterAll, beforeAll, expect, vi } from 'vitest';
import {
  instantiateChampion,
  preloadChampion,
  whenChampionTemplateReady,
} from '../src/render/champions/assets';
import { ChampionVisual } from '../src/render/champions/visual';

// Load the shipped rigs, clips and weapons through the production loader,
// substituting only file IO and untextured materials for the GPU paths.
beforeAll(() => {
  vi.spyOn(KTX2Loader.prototype, 'detectSupport').mockReturnThis();
  const reader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).register(() => ({
    name: 'untextured',
    loadMaterial: async () => new THREE.MeshStandardMaterial(),
  }));
  vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation((url) => {
    const data = readFileSync(new URL(`../public${url}`, import.meta.url));
    return reader.parseAsync(Uint8Array.from(data).buffer, '');
  });
});
afterAll(() => vi.restoreAllMocks());

export const idle = { moving: false, dead: false, windingUp: false };
export async function pose(id: string, parent?: THREE.Object3D) {
  preloadChampion(id, {} as THREE.WebGLRenderer);
  const template = await whenChampionTemplateReady(id);
  if (!template) throw new Error(id);
  const { root, rig, anchors } = instantiateChampion(id, template, 0xffffff, 0, { ring: false });
  expect(anchors.length).toBe(template.def.props?.length ?? 0);
  if (id !== 'ashvyn' && id !== 'dain' && id !== 'maera' && id !== 'rhoka')
    expect(anchors.length).toBeGreaterThan(0);
  const visual = new ChampionVisual(template, root, rig, anchors);
  // Capture the idle grip under the same parent that will draw the shot.
  parent?.add(root);
  visual.update(180, idle);
  root.updateMatrixWorld(true);
  return { root, rig, anchors, visual, template };
}
