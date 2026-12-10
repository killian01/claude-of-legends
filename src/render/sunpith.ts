// The things a bout's carrier goal is drawn as (ADR 0035 gives a carrier's
// look to the engine; a kind may name a body of its own here): Seedwrest's
// Sunpith, modelled in Blender by scripts/build_sunpith.py, and
// Wreathfall's Gildwreath, by scripts/build_gildwreath.py. Loaded once,
// its materials made the planet's: 'light*' unlit in its authored color,
// the rest lit. Until it lands (or if it fails) the carrier mark keeps the
// engine's column alone. Not on the match warm-up list (warm_files.ts):
// it is asked for at the bout's start, whose Lull covers a file this small.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export const SUNPITH_MODEL_URL = '/models/effects/sunpith.glb';
export const GILDWREATH_MODEL_URL = '/models/effects/gildwreath.glb';

// The bout kinds whose carrier goal has a body of its own, by kind id.
export const CARRIED_MODELS: Readonly<Record<string, string>> = {
  seedwrest: SUNPITH_MODEL_URL,
  wreathfall: GILDWREATH_MODEL_URL,
};

export const CAIRN_MODEL_URL = '/models/effects/cairn.glb';

// The bout kinds whose circle goals have a body of their own, standing at
// each ring's heart: Cairnhold's cairn, modelled in Blender by
// scripts/build_cairn.py. Its crown ('light_crown') takes the goal's
// holder color.
export const STANDING_MODELS: Readonly<Record<string, string>> = {
  cairnhold: CAIRN_MODEL_URL,
};
export const STANDING_SCALE = 2.5;
// The column over a standing body rises from inside its crown, so the
// stones under it stay in sight.
export const STANDING_COLUMN_LIFT_M = 2.8;
export const STANDING_CROWN = 'light_crown';

export function standingModelFor(kindId: string | null): string | null {
  return kindId !== null && Object.hasOwn(STANDING_MODELS, kindId)
    ? (STANDING_MODELS[kindId] ?? null)
    : null;
}

export function carriedModelFor(kindId: string | null): string | null {
  return kindId !== null && Object.hasOwn(CARRIED_MODELS, kindId)
    ? (CARRIED_MODELS[kindId] ?? null)
    : null;
}

// How the carried body stands: over the carrier's head, or lying loose a
// hand off the ground and bobbing, turning slowly either way; scaled to
// read at match distance. Pure, so a test pins both poses.
export const CARRIED_SCALE = 2;
export const CARRIED_HELD_LIFT_M = 2.7;
export const CARRIED_LOOSE_LIFT_M = 0.35;

export interface CarriedPose {
  lift: number;
  spin: number;
}

export function carriedPose(held: boolean, nowMs: number): CarriedPose {
  const t = nowMs / 1000;
  const bob = 0.12 * Math.sin(t * 2.4);
  return {
    lift: (held ? CARRIED_HELD_LIFT_M : CARRIED_LOOSE_LIFT_M) + bob,
    spin: (t * 0.9) % (2 * Math.PI),
  };
}

// The planet's materials for a loaded body: light unlit, the rest lit.
export function planetMaterial(m: THREE.Material): THREE.Material {
  const color = (m as THREE.MeshStandardMaterial).color?.clone() ?? new THREE.Color(0xffffff);
  if (m.name.startsWith('light')) {
    return new THREE.MeshBasicMaterial({ color, fog: false, name: m.name });
  }
  return new THREE.MeshLambertMaterial({ color, name: m.name });
}

const loading = new Map<string, Promise<THREE.Object3D | null>>();

export function loadCarried(url: string): Promise<THREE.Object3D | null> {
  let p = loading.get(url);
  if (!p) {
    p = new GLTFLoader()
      .loadAsync(url)
      .then((gltf) => {
        gltf.scene.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          const made = mats.map(planetMaterial);
          for (const old of mats) old.dispose();
          mesh.material = Array.isArray(mesh.material) ? made : made[0]!;
          mesh.frustumCulled = false;
        });
        return gltf.scene as THREE.Object3D;
      })
      .catch((error: unknown) => {
        console.warn('Carried model failed to load:', error);
        return null;
      });
    loading.set(url, p);
  }
  return p;
}
