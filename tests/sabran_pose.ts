// The review stage can load a local file before the hidden roster entry is present.
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { instantiateChampion, measureScene, toLambert } from '../src/render/champions/assets';
import { SABRAN_VISUAL as def } from '../src/render/champions/sabran';
import { ChampionVisual } from '../src/render/champions/visual';

export async function sabranPose(lite = false) {
  const read = (url: string) => {
    const bytes = readFileSync(new URL(`../public${url}`, import.meta.url));
    return new GLTFLoader()
      .register(() => ({
        name: 'untextured',
        loadMaterial: async () => new THREE.MeshStandardMaterial(),
      }))
      .parseAsync(Uint8Array.from(bytes).buffer, '');
  };
  const { scene, animations } = await read(def.url);
  const box = measureScene(scene);
  const scale = def.height / (box.max.y - box.min.y);
  toLambert(scene, def);
  const template = {
    scene,
    def,
    scale,
    groundY: -box.min.y * scale,
    props: new Map(),
    clips: new Map(animations.map((a) => [a.name, a])),
  };
  const { rig, root, anchors } = instantiateChampion('sabran', template, 0x437fea, 0, {
    ring: false,
  });
  if (lite) {
    const light = await read(def.lite!);
    const geometry = (light.scene.getObjectByName('Sexton') as THREE.SkinnedMesh).geometry;
    (rig.getObjectByName('Sexton') as THREE.SkinnedMesh).geometry = geometry;
  }
  const visual = new ChampionVisual(template, root, rig, anchors);
  const point = (node: string, x = 0, y = 0, z = 0) =>
    root.worldToLocal(rig.getObjectByName(node)!.localToWorld(new THREE.Vector3(x, y, z)));
  return { root, rig, visual, template, point };
}
