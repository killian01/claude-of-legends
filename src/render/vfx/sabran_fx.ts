// The two objects that leave the cage. A and W share the glass, never
// a clock or a mesh instance. Both poses are in scripts/sabran_shots.py.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { SpellVisual } from './catalog';

let source: THREE.Group | undefined;
let loading: Promise<void> | undefined;
export function preloadSabranEffects(): Promise<void> {
  loading ??= new GLTFLoader()
    .loadAsync('/models/effects/sabran_shots.glb')
    .then(({ scene }) => {
      source = scene;
    })
    .catch((error) => console.warn('Sounding Rod releases unavailable', error));
  return loading;
}

const colors: Record<string, number> = {
  EarthClod: 0x815635,
  EarthSeam: 0x54c4ff,
  GlassCore: 0xd9fcff,
  GlassRays: 0x45baff,
};

function release(earth: boolean): THREE.Group {
  const root = new THREE.Group();
  root.userData.stretch = false;
  const names = earth ? ['EarthClod', 'EarthSeam'] : ['GlassCore', 'GlassRays'];
  for (const name of names) {
    const part = source?.getObjectByName(name);
    if (!(part instanceof THREE.Mesh)) continue;
    const color = colors[name]!;
    const mesh = new THREE.Mesh(
      part.geometry,
      name === 'EarthClod'
        ? new THREE.MeshLambertMaterial({ color, flatShading: true })
        : new THREE.MeshBasicMaterial({ color }),
    );
    mesh.name = name;
    mesh.userData.sharedGeo = true;
    // glTF +Z becomes the renderer's +X.
    mesh.rotation.y = Math.PI / 2;
    root.add(mesh);
  }
  if (!root.children.length) {
    void preloadSabranEffects();
    root.add(
      new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.22),
        new THREE.MeshBasicMaterial({ color: earth ? 0x815635 : 0x73cfff }),
      ),
    );
  }
  return root;
}

function shot(earth: boolean): SpellVisual {
  return {
    projectilePalette: earth
      ? { main: 0x855d42, glow: 0x80ccff }
      : { main: 0x47aaff, glow: 0xbfefff },
    projectile: () => release(earth),
    projectileTick: (_fx, x, z, _dt, _colors, _now, holder) => {
      // Grow with visible travel. A repeated first snapshot leaves the
      // seed tucked in the cage. Never attach a tail behind the caster.
      const state = holder.userData;
      state.exit ??= new THREE.Vector2(x, z);
      const distance = Math.hypot(x - state.exit.x, z - state.exit.y);
      for (const child of holder.children) {
        if (!(child instanceof THREE.Mesh)) continue;
        if (child.morphTargetInfluences)
          child.morphTargetInfluences[0] = Math.min(1, distance / 0.6);
        if (earth) child.rotation.z = distance * 1.6;
      }
    },
  };
}

export const graveClod = shot(true);
export const graveLight = shot(false);
