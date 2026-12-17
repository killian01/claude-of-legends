// The light rung of the made bodies. A page that draws a match a few frames a
// second spends them on triangles, and a made body (26,000 of them, skinned)
// is the heaviest thing on a champion. Once the quality dial has stepped down
// to its shadowless rungs (quality_dial.ts), every body with a `lite` file in
// the manifest is drawn on that file's geometry instead: the same skeleton,
// clips, texture and material, half the triangles or fewer
// (scripts/build_body_rungs.py). Stepping back up gives the full body back.
//
// Only the geometry changes hands, on the SkinnedMesh the clone already has:
// the bones, the bind matrices and the per-instance material stay, so no
// program relinks and no clip restarts. A light file loads the first time a
// match reaches the rung with its champion in it; a body whose light file has
// not arrived (or never does) keeps its full geometry. Presentation only.

import type * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { championTemplateNow, whenChampionTemplateReady } from './assets';
import { CHAMPION_VISUALS } from './manifest';

// The one skinned mesh of a made body, or null when it has none or several.
export function soleSkinnedMesh(root: THREE.Object3D): THREE.SkinnedMesh | null {
  let found: THREE.SkinnedMesh | null = null;
  let count = 0;
  root.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) {
      found = o as THREE.SkinnedMesh;
      count++;
    }
  });
  return count === 1 ? found : null;
}

// Whether a light geometry can stand in for a full one on the full one's
// skeleton: the attributes a program is built for, and joints within the
// skeleton's count.
export function fitsSkeleton(
  full: THREE.BufferGeometry,
  lite: THREE.BufferGeometry,
  bones: number,
): boolean {
  const names = (g: THREE.BufferGeometry): string =>
    Object.keys(g.attributes)
      .filter((n) => !n.startsWith('color'))
      .sort()
      .join(',');
  if (names(full) !== names(lite)) return false;
  const joints = lite.getAttribute('skinIndex');
  if (!joints) return false;
  for (let i = 0; i < joints.count; i++) {
    for (let c = 0; c < joints.itemSize; c++) {
      if (joints.getComponent(i, c) >= bones) return false;
    }
  }
  return true;
}

export class BodyRung {
  private readonly liteOf = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
  private readonly fullOf = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
  lite = false;

  pair(full: THREE.BufferGeometry, lite: THREE.BufferGeometry): void {
    this.liteOf.set(full, lite);
    this.fullOf.set(lite, full);
  }

  get pairs(): number {
    return this.liteOf.size;
  }

  // Every skinned body under `root` put on the rung's geometry; answers how
  // many changed.
  apply(root: THREE.Object3D): number {
    let changed = 0;
    const from = this.lite ? this.liteOf : this.fullOf;
    root.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isSkinnedMesh) return;
      const next = from.get(mesh.geometry);
      if (!next) return;
      mesh.geometry = next;
      changed++;
    });
    return changed;
  }
}

const rung = new BodyRung();
let drawn: THREE.Object3D | null = null;
const loads = new Map<string, Promise<void>>();
let loader: GLTFLoader | null = null;

// One champion's light file, paired with its template's geometry, then the
// bodies drawn put on it. Fail-soft: a file that does not load or does not
// fit keeps the full body.
function loadLiteBody(championId: string): Promise<void> {
  const known = loads.get(championId);
  if (known) return known;
  const url = CHAMPION_VISUALS[championId]?.lite;
  if (!url) return Promise.resolve();
  loader ??= new GLTFLoader();
  const load = Promise.all([whenChampionTemplateReady(championId), loader.loadAsync(url)])
    .then(([template, gltf]) => {
      const full = template ? soleSkinnedMesh(template.scene) : null;
      const lite = soleSkinnedMesh(gltf.scene);
      if (!full || !lite) return;
      if (!fitsSkeleton(full.geometry, lite.geometry, full.skeleton.bones.length)) {
        console.warn(`light body ${championId} does not fit its skeleton, keeping the full one`);
        return;
      }
      (lite.material as THREE.Material).dispose();
      rung.pair(full.geometry, lite.geometry);
      if (drawn && rung.lite) rung.apply(drawn);
    })
    .catch((err) => {
      // Asked again the next time the rung is reached.
      loads.delete(championId);
      console.warn(`light body ${championId} failed to load, keeping the full one:`, err);
    });
  loads.set(championId, load);
  return load;
}

// The champions with a light file whose full body is drawn under `root`:
// only theirs are fetched.
function drawnChampions(root: THREE.Object3D): string[] {
  const byGeometry = new Map<THREE.BufferGeometry, string>();
  for (const [championId, def] of Object.entries(CHAMPION_VISUALS)) {
    if (!def.lite) continue;
    const template = championTemplateNow(championId);
    const mesh = template ? soleSkinnedMesh(template.scene) : null;
    if (mesh) byGeometry.set(mesh.geometry, championId);
  }
  const ids = new Set<string>();
  root.traverse((o) => {
    const id = (o as THREE.SkinnedMesh).isSkinnedMesh
      ? byGeometry.get((o as THREE.SkinnedMesh).geometry)
      : undefined;
    if (id) ids.add(id);
  });
  return [...ids];
}

// The dial stepped onto (true) or off (false) its shadowless rungs: the
// bodies drawn under `scene` follow, now or once their light files arrive.
export function setLightBodies(on: boolean, scene: THREE.Object3D): void {
  rung.lite = on;
  drawn = scene;
  if (on) for (const championId of drawnChampions(scene)) void loadLiteBody(championId);
  rung.apply(scene);
}

// A champion cloned, or taken back out of a pool, is put on the rung that
// holds now (the light body at once, or once its light file arrives; the
// full one when the dial has stepped back up since it was pooled).
export function onBodyRung(rig: THREE.Object3D, championId: string): void {
  rung.apply(rig);
  if (rung.lite) void loadLiteBody(championId);
}

// The match is over: the bodies built after it (a showcase, the next match)
// start full.
export function releaseLightBodies(): void {
  if (drawn) {
    rung.lite = false;
    rung.apply(drawn);
  }
  drawn = null;
}
