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
// program relinks and no clip restarts. A body cut into parts that wear one
// material (Sylra, Elowen) has them joined in its light file: its largest
// part draws the whole, and the others step off the camera's layer meanwhile, so
// seven or eight draws become one. A light file loads the first time a
// match reaches the rung with its champion in it; a body whose light file has
// not arrived (or never does) keeps its full geometry. Presentation only.

import type * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { championTemplateNow, whenChampionTemplateReady } from './assets';
import { CHAMPION_VISUALS } from './manifest';

// The skinned meshes of a made body, the largest first: that one draws the
// light geometry. None when they wear different materials, which one mesh
// could not draw.
export function skinnedParts(root: THREE.Object3D): THREE.SkinnedMesh[] {
  const parts: THREE.SkinnedMesh[] = [];
  root.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) parts.push(o as THREE.SkinnedMesh);
  });
  const material = (m: THREE.SkinnedMesh): string =>
    Array.isArray(m.material) ? '' : m.material.name;
  if (parts.length > 1 && parts.some((m) => !material(m) || material(m) !== material(parts[0]!)))
    return [];
  const size = (m: THREE.SkinnedMesh): number => m.geometry.getAttribute('position').count;
  return parts.sort((a, b) => size(b) - size(a));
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

// How far past its rest pose a clip carries a joined body, over its radius
// (the widest is a fall; tests/caster_skin.test.ts).
const JOINED_REACH = 2.2;

export class BodyRung {
  private readonly liteOf = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
  private readonly fullOf = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
  // The parts whose light shape is drawn by their body's largest one, and
  // the light geometries that draw them.
  private readonly joined = new Set<THREE.BufferGeometry>();
  private readonly joins = new Set<THREE.BufferGeometry>();
  lite = false;

  // `rest`: the body's other parts, already in the light geometry.
  pair(
    full: THREE.BufferGeometry,
    lite: THREE.BufferGeometry,
    rest: readonly THREE.BufferGeometry[] = [],
  ): void {
    this.liteOf.set(full, lite);
    this.fullOf.set(lite, full);
    for (const part of rest) this.joined.add(part);
    if (rest.length > 0) this.joins.add(lite);
  }

  get pairs(): number {
    return this.liteOf.size;
  }

  // Every skinned body under `root` put on the rung's geometry; answers how
  // many bodies changed.
  apply(root: THREE.Object3D): number {
    let changed = 0;
    const from = this.lite ? this.liteOf : this.fullOf;
    root.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isSkinnedMesh) return;
      if (this.joined.has(mesh.geometry)) {
        if (this.lite) mesh.layers.disable(0);
        else mesh.layers.enable(0);
        return;
      }
      const next = from.get(mesh.geometry);
      if (!next) return;
      mesh.geometry = next;
      // One part's bounds do not hold the body it now draws, and bounds taken
      // from the pose of the moment (a fall) would not hold the next one: the
      // whole body's at rest, wide enough for every clip.
      if (this.joins.has(next)) {
        if (!next.boundingSphere) next.computeBoundingSphere();
        mesh.boundingSphere = next.boundingSphere!.clone();
        mesh.boundingSphere.radius *= JOINED_REACH;
      }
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
      const [full, ...rest] = template ? skinnedParts(template.scene) : [];
      const [lite, ...more] = skinnedParts(gltf.scene);
      if (!full || !lite || more.length > 0) return;
      if (!fitsSkeleton(full.geometry, lite.geometry, full.skeleton.bones.length)) {
        console.warn(`light body ${championId} does not fit its skeleton, keeping the full one`);
        return;
      }
      (lite.material as THREE.Material).dispose();
      rung.pair(
        full.geometry,
        lite.geometry,
        rest.map((m) => m.geometry),
      );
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
    const mesh = template ? skinnedParts(template.scene)[0] : undefined;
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
