// GLB loading for champion visuals: one template per champion (parsed scene,
// normalization transform, clips, Lambert-converted materials), cloned per
// on-screen champion. Loading is async and fail-soft: until a template is
// ready (or if it never loads) the caller keeps the procedural figure, so a
// missing file degrades the look and never the match. Presentation only.

import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { clone as cloneRig } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { skinOf } from '../../sim/content/skins';
import { paintOf } from '../dye';
import { dyeBodyMesh } from '../dye_object';
import { spareFromSpellLight } from '../spell_light';
import { teamTinted } from '../team_tint';
import { preloadDainEffects } from '../vfx/dain_fx';
import { preloadElowenEffects } from '../vfx/elowen_fx';
import { preloadSabranEffects } from '../vfx/sabran_fx';
import { preloadSylraEffects } from '../vfx/sylra_fx';
import { preloadYsmerEffects } from '../vfx/ysmer_fx';
import { adjustGrip } from './grips';
import {
  CHAMPION_VISUALS,
  type ChampionPropDef,
  type ChampionVisualDef,
  propMaterialRole,
} from './manifest';
import { pinTrackToFirstKey } from './tracks';

export interface ChampionTemplate {
  def: ChampionVisualDef;
  scene: THREE.Group;
  clips: ReadonlyMap<string, THREE.AnimationClip>;
  // Uniform scale that brings the model to def.height, and the lift that
  // puts its feet on y = 0 after scaling.
  scale: number;
  groundY: number;
  // GLB prop scenes by manifest url, normalized (centered, sized); cloned
  // per instance. A prop that fails to load is simply absent.
  props: ReadonlyMap<string, THREE.Group>;
}

const templates = new Map<string, ChampionTemplate>();
const pending = new Map<string, Promise<ChampionTemplate | null>>();

// True model bounds in scene space. Box3.setFromObject reads raw geometry
// bounds, and these GLBs are meshopt-quantized: every primitive lives in its
// own integer range, and only the skinning path (bind matrices) carries the
// dequantization. SkinnedMesh.computeBoundingBox applies the bone transform
// per vertex, which lands in the mesh's local space; regular meshes keep the
// plain expand.
export function measureScene(scene: THREE.Object3D): THREE.Box3 {
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const sub = new THREE.Box3();
  scene.traverse((child) => {
    const skinned = child as THREE.SkinnedMesh;
    if (skinned.isSkinnedMesh) {
      skinned.computeBoundingBox();
      if (skinned.boundingBox) {
        sub.copy(skinned.boundingBox).applyMatrix4(skinned.matrixWorld);
        box.union(sub);
      }
    } else if ((child as THREE.Mesh).isMesh) {
      box.expandByObject(child);
    }
  });
  return box;
}

// Rebuilds every material as MeshLambertMaterial: it matches the flat-lit
// map dressing, and the renderer's hit-flash path only drives Lambert
// emissives. Applies the def's recolor/tint/opacity while it walks.
export function toLambert(
  scene: THREE.Group,
  def: Pick<
    ChampionVisualDef,
    | 'recolor'
    | 'tint'
    | 'opacity'
    | 'fades'
    | 'solidMeshes'
    | 'doubleSidedMeshes'
    | 'ignoreVertexColors'
    | 'baseGlow'
  >,
): void {
  scene.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (
      !(mesh as { isMesh?: boolean }).isMesh &&
      !(mesh as { isSkinnedMesh?: boolean }).isSkinnedMesh
    )
      return;
    const convert = (mat: THREE.Material): THREE.Material => {
      const src = mat as THREE.MeshStandardMaterial;
      const out = new THREE.MeshLambertMaterial({
        color: src.color?.clone() ?? new THREE.Color(0xffffff),
        map: src.map ?? null,
        vertexColors: !def.ignoreVertexColors?.includes(mesh.name) && (src.vertexColors ?? false),
      });
      if (def.doubleSidedMeshes?.includes(mesh.name)) out.side = THREE.DoubleSide;
      // A lamp keeps the shading painted into its light.
      if (def.baseGlow?.[mesh.name] !== undefined) out.emissiveMap = src.emissiveMap;
      out.name = mat.name;
      const recolor = def.recolor?.[mat.name];
      if (recolor !== undefined) out.color.setHex(recolor);
      if (def.tint !== undefined) out.color.multiply(new THREE.Color(def.tint));
      if (def.opacity !== undefined && def.opacity < 1) {
        // A solid part stays in the translucent pass, so hiding it relinks no
        // shader, and its parts sort by their order in the file.
        out.transparent = true;
        out.opacity = def.solidMeshes?.includes(mesh.name) ? 1 : def.opacity;
      }
      if (def.fades) out.transparent = true;
      mat.dispose();
      return out;
    };
    mesh.material = Array.isArray(mesh.material)
      ? mesh.material.map(convert)
      : convert(mesh.material);
  });
}

// Every triangle of the named meshes a second time, wound the other way: seen
// from both sides without a double-sided material, whose shader would be one
// more to link.
export function drawBothSides(scene: THREE.Object3D, names: readonly string[]): void {
  for (const name of names) {
    const geometry = (scene.getObjectByName(name) as THREE.Mesh | undefined)?.geometry;
    const index = geometry?.getIndex();
    if (!geometry || !index) continue;
    const front = Array.from(index.array);
    const back = front.map((_, i) => front[i - (i % 3) + (2 - (i % 3))]!);
    geometry.setIndex([...front, ...back]);
  }
}

const ROOT_TRACK_NODES = new Set([
  'RootNode',
  'Root',
  'Armature',
  'CharacterArmature',
  'EnemyArmature',
]);

// Nodes that carry a clip's baked ground travel: the hip bone on Meshy's
// biped rigs, plus the root nodes of the library rigs.
const HIP_TRACK_NODES = new Set(['Hips', ...ROOT_TRACK_NODES]);

// Pins the hip position track of a def's inPlaceClips (see the manifest):
// the clip plays on the spot and the sim keeps sole authority on movement.
function toInPlace(clip: THREE.AnimationClip, def: ChampionVisualDef): THREE.AnimationClip {
  if (!def.inPlaceClips?.includes(clip.name)) return clip;
  for (const track of clip.tracks) {
    const dot = track.name.lastIndexOf('.');
    if (track.name.slice(dot + 1) !== 'position') continue;
    if (!HIP_TRACK_NODES.has(track.name.slice(0, dot))) continue;
    pinTrackToFirstKey(track.values);
  }
  return clip;
}

// Wraps a GLB prop scaled so its longest axis spans `size` world units; the
// anchor then poses it by the manifest's rot and pos. By default the
// bounding-box center sits on the origin; anchor 'origin' instead trusts the
// GLB's authored origin (placed on the bone point in Blender), so the file
// itself decides how the hand holds it and translation offsets in the
// manifest become unnecessary.
export function normalizeProp(scene: THREE.Group, size: number, anchor?: 'origin'): THREE.Group {
  const box = new THREE.Box3().setFromObject(scene);
  const span = box.getSize(new THREE.Vector3());
  const s = size / Math.max(span.x, span.y, span.z, 0.001);
  scene.scale.setScalar(s);
  if (anchor !== 'origin') {
    scene.position.copy(box.getCenter(new THREE.Vector3()).multiplyScalar(-s));
  }
  const holder = new THREE.Group();
  holder.add(scene);
  return holder;
}

// One file may give a body several props, each a node of its own.
const propKey = (p: ChampionPropDef): string => (p.node ? `${p.url}#${p.node}` : p.url);

// A prop the body's own file carries, off its bone and back at its authored origin.
export function takeNode(scene: THREE.Object3D, name: string): THREE.Group | null {
  const node = scene.getObjectByName(name);
  if (!node) return null;
  node.removeFromParent();
  node.position.set(0, 0, 0);
  node.quaternion.identity();
  node.scale.set(1, 1, 1);
  const own = new THREE.Group();
  own.add(node);
  return own;
}

let sharedLoader: GLTFLoader | undefined;
let rosterStarted = false;

// A pick can get ahead of match warm-up without building a second copy.
// KTX2 support is read off a live WebGL context. The renderer hands
// its own, and a host with none yet (the select screen, the loading card)
// lets a throwaway context answer and go.
function modelLoader(renderer?: THREE.WebGLRenderer) {
  if (sharedLoader) return sharedLoader;
  const ktx2 = new KTX2Loader().setTranscoderPath('/vendor/basis/');
  if (renderer) ktx2.detectSupport(renderer);
  else {
    try {
      const probe = new THREE.WebGLRenderer();
      ktx2.detectSupport(probe);
      probe.dispose();
      probe.forceContextLoss();
    } catch (err) {
      console.warn('champion assets: no WebGL context to probe, loading without KTX2:', err);
    }
  }
  sharedLoader = new GLTFLoader().setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
  return sharedLoader;
}

export function preloadChampionAssets(renderer?: THREE.WebGLRenderer): void {
  if (rosterStarted) return;
  rosterStarted = true;
  // The authored spell effects load beside the models: every champion
  // with a module of her own under src/render/vfx/ is named here, and
  // tests/champion_readiness.test.ts holds this list to that folder.
  void preloadSylraEffects();
  void preloadElowenEffects();
  void preloadDainEffects();
  void preloadSabranEffects();
  void preloadYsmerEffects();
  for (const id of Object.keys(CHAMPION_VISUALS)) preloadChampion(id, renderer);
}

export function preloadChampion(championId: string, renderer?: THREE.WebGLRenderer): void {
  const def = CHAMPION_VISUALS[championId];
  if (!def || pending.has(championId)) return;
  const loader = modelLoader(renderer);
  // GLB props load alongside the champion; one failing never blocks the
  // rig, the prop is just absent from the template.
  const propDefs = def.props ?? [];
  const propScenes = Promise.all(
    propDefs
      .filter((p) => !p.node)
      .map((p) =>
        loader
          .loadAsync(p.url)
          .then((g) => ({
            url: p.url,
            scene: g.scene,
            size: p.size ?? 1,
            anchor: p.anchor,
          }))
          .catch(() => null),
      ),
  );
  const promise = Promise.all([loader.loadAsync(def.url), propScenes])
    .then(([gltf, loadedProps]) => {
      const scene = gltf.scene;
      const held = propDefs.flatMap((p) => {
        const own = p.node ? takeNode(scene, p.node) : null;
        return own ? [{ url: propKey(p), scene: own, size: p.size ?? 1, anchor: p.anchor }] : [];
      });
      const box = measureScene(scene);
      const height = Math.max(0.001, box.max.y - box.min.y);
      const scale = def.height / height;
      toLambert(scene, def);
      drawBothSides(scene, def.twoSidedMeshes ?? []);
      const clips = new Map(gltf.animations.map((clip) => [clip.name, toInPlace(clip, def)]));
      const props = new Map<string, THREE.Group>();
      for (const p of [...loadedProps, ...held]) {
        if (!p) continue;
        // A prop keeps its authored colors (no body tint or recolor) and
        // fades with its champion.
        toLambert(p.scene, { fades: def.fades });
        props.set(p.url, normalizeProp(p.scene, p.size, p.anchor));
      }
      const template: ChampionTemplate = {
        def,
        scene,
        clips,
        scale,
        groundY: -box.min.y * scale,
        props,
      };
      templates.set(championId, template);
      return template;
    })
    .catch((err) => {
      console.warn(`champion visual ${championId} failed to load, keeping figure:`, err);
      return null;
    });
  pending.set(championId, promise);
}

// Whether preloadChampionAssets has begun: the cache warm-up from the
// landing (src/game/model_warmup.ts) stands down from then on.
export function championAssetsStarted(): boolean {
  return rosterStarted;
}

// The template when it is already loaded, else null: for a host that has
// waited for the models (readiness.ts) and builds its view in one go.
export function championTemplateNow(championId: string | null): ChampionTemplate | null {
  return championId ? (templates.get(championId) ?? null) : null;
}

// Resolves once the champion's template is loaded; null when there is no def
// for the champion or its asset failed. Safe to call before preload.
export function whenChampionTemplateReady(
  championId: string | null,
): Promise<ChampionTemplate | null> {
  if (!championId) return Promise.resolve(null);
  return pending.get(championId) ?? Promise.resolve(templates.get(championId) ?? null);
}

// GLTFLoader sanitizes node names ("handslot.r" arrives as "handslotr");
// resolve a manifest bone name against both spellings.
export function findBone(root: THREE.Object3D, name: string): THREE.Object3D | null {
  return root.getObjectByName(name) ?? root.getObjectByName(name.replace(/[^\w-]/g, '')) ?? null;
}

// One mount for a prop: the bone it rides plus the authored pose of the
// prop inside the anchor (the manifest's rot/pos semantics).
interface PropMount {
  arc?: readonly [number, number, number];
  bone: THREE.Object3D;
  rot?: readonly [number, number, number];
  pos?: readonly [number, number, number];
}

// A signature prop riding a rig bone. The prop lives OUTSIDE the bone
// hierarchy (a unit-scale holder under the visual root) and copies the
// bone's world pose every frame: these rigs bake quantization compensation
// into their bone scales, so a direct child would inherit arbitrary sizing.
// restInv is the inverse of the hand bone's root-space rest orientation,
// captured once the idle pose has settled; until then only position syncs.
// `hand` is the in-combat mount; `stowed`, when authored, is where the prop
// rests out of combat (a rifle slung on the back), toggled via `armed`.
export interface PropAnchor {
  holder: THREE.Group;
  prop: THREE.Object3D;
  hand: PropMount;
  stowed?: PropMount;
  armed: boolean;
  // Position-only follow: the prop never inherits the hand rotation delta
  // (see the manifest's fixedPose).
  fixedPose: boolean;
  grip?: ChampionPropDef['grip'];
  // Muzzle point in the prop's local space (the +Y tip of a GLB weapon),
  // for spawning projectiles at the barrel's actual end. Null for props
  // without a barrel, even those with a fixed pose such as a shield.
  tip: THREE.Vector3 | null;
  restInv: THREE.Quaternion | null;
}

// Applies the active mount's authored pose to the prop inside its holder.
function applyMountPose(a: PropAnchor): void {
  const m = a.armed || !a.stowed ? a.hand : a.stowed;
  const rot = m.rot ?? [0, 0, 0];
  const pos = m.pos ?? [0, 0, 0];
  a.prop.rotation.set(rot[0], rot[1], rot[2]);
  a.prop.position.set(pos[0], pos[1], pos[2]);
}

// Arms or stows every anchor that has a stowed mount. Armed rides the hand
// with the rotation-delta follow; stowed rides the alternate bone with its
// authored pose only (a back barely rotates through idle and run).
export function setPropsArmed(anchors: readonly PropAnchor[], armed: boolean): void {
  for (const a of anchors) {
    if (!a.stowed || a.armed === armed) continue;
    a.armed = armed;
    applyMountPose(a);
  }
}

// Snaps every prop anchor to its bone's current world pose, expressed in
// root space. Position always follows; rotation follows as a DELTA from the
// captured rest orientation, so the manifest's authored prop pose is exact
// at rest and the weapon swings with the hand during attack clips (before
// this, a horizontal slice dragged a still-vertical blade through the body).
// captureRest arms the one-time rest capture; portraits stay position-only.
const ANCHOR_POS = new THREE.Vector3();
const ROOT_QUAT_INV = new THREE.Quaternion();
const BONE_QUAT = new THREE.Quaternion();
const localGrip = new THREE.Matrix4();
const gripScale = new THREE.Vector3();

function readGripRotation(root: THREE.Object3D, anchor: PropAnchor) {
  const bone = anchor.hand.bone;
  if (anchor.grip === 'relative') {
    // Cancel the scene reflection before extracting a rotation. Decomposing
    // two reflected world matrices separately reverses the wrist turn.
    bone.updateWorldMatrix(true, false);
    localGrip.copy(root.matrixWorld).invert().multiply(bone.matrixWorld);
    localGrip.decompose(ANCHOR_POS, BONE_QUAT, gripScale);
  } else {
    bone.getWorldQuaternion(BONE_QUAT).premultiply(ROOT_QUAT_INV);
  }
}

// The rest orientation every authored grip is relative to, taken from ONE
// named frame of the idle rather than from whatever frame happened to be
// on screen. Sampling on a wall clock ("300 ms in") could not be right
// twice: dt varies, so the idle sat at a different frame at every capture,
// and a weapon fitted in the workshop was read against a different rest
// the next time it opened. The caller pins the clip to the reference frame
// and calls this; nothing about it depends on time.
export function captureRestPose(root: THREE.Object3D, anchors: readonly PropAnchor[]): void {
  root.updateMatrixWorld(true);
  root.getWorldQuaternion(ROOT_QUAT_INV).invert();
  for (const a of anchors) {
    readGripRotation(root, a);
    a.restInv = BONE_QUAT.clone().invert();
  }
}

export function syncPropAnchors(
  root: THREE.Object3D,
  anchors: readonly PropAnchor[],
  captureRest = false,
): void {
  root.getWorldQuaternion(ROOT_QUAT_INV).invert();
  for (const a of anchors) {
    // The hand rest orientation captures regardless of the active mount, so
    // a stowed weapon still learns its in-hand rest pose during idle.
    readGripRotation(root, a);
    if (a.restInv === null && captureRest) a.restInv = BONE_QUAT.clone().invert();
    const inHand = a.armed || !a.stowed;
    const mount = inHand ? a.hand : (a.stowed as PropMount);
    mount.bone.getWorldPosition(ANCHOR_POS);
    a.holder.position.copy(root.worldToLocal(ANCHOR_POS));
    if (inHand && !a.fixedPose && a.restInv !== null) {
      a.holder.quaternion.copy(BONE_QUAT).multiply(a.restInv);
    } else {
      a.holder.quaternion.identity();
    }
    if (inHand && a.grip) adjustGrip(a, a.grip);
  }
}

// One GLB prop material for one champion, by its authored role
// (propMaterialRole): the accent takes the skin's accent with a soft glow,
// like the procedural props' bands did; a light is drawn unlit, never dimmed by
// the scene or the tone mapping (the procedural lantern's flame did the
// same); any other is a plain per-instance copy.
function propMaterial(mat: THREE.Material, accent: number): THREE.Material {
  const role = propMaterialRole(mat.name);
  if (role === 'light') {
    const lambert = mat as THREE.MeshLambertMaterial;
    const color = lambert.color?.clone() ?? new THREE.Color(0xffc76a);
    // A painted light (a lantern's glass) keeps its picture.
    const lit = new THREE.MeshBasicMaterial({ color, map: lambert.map ?? null });
    lit.name = mat.name;
    lit.toneMapped = false;
    return lit;
  }
  const out = mat.clone();
  if (role === 'accent') {
    const lambert = out as THREE.MeshLambertMaterial;
    if (lambert.isMeshLambertMaterial) {
      lambert.color.setHex(accent);
      // A painted accent keeps its wear: a strong glow would lay it flat.
      lambert.emissive.setHex(accent).multiplyScalar(lambert.map ? 0.04 : 0.35);
    }
  }
  return out;
}

// Clones the template into a ready-to-mount rig: grounded, scaled, skinned
// with per-instance materials (team cape tint, accent glows), props on their
// bone anchors. The returned root carries the clone the mixer should bind to.
export function instantiateChampion(
  championId: string,
  template: ChampionTemplate,
  teamColor: number,
  skin: number,
  options?: { ring?: boolean },
): { root: THREE.Group; rig: THREE.Object3D; anchors: PropAnchor[] } {
  const def = template.def;
  const palette = skinOf(championId, skin);
  // The earned skin also repaints the body itself (render/dye_object.ts).
  const paint = paintOf(championId, skin);
  const bodyTint = palette.body ?? teamColor;
  const rig = cloneRig(template.scene);
  rig.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!(mesh as { isMesh?: boolean }).isMesh) return;
    // Geometry is the template's, shared across every clone; materials are
    // per-instance so hit flashes and tints never leak between champions.
    mesh.userData.sharedGeo = true;
    const own = (mat: THREE.Material): THREE.Material => mat.clone();
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(own) : own(mesh.material);
    if (def.hide?.includes(mesh.name)) mesh.visible = false;
    const mat = mesh.material as THREE.MeshLambertMaterial;
    if (def.teamMeshes?.includes(mesh.name) && mat.isMeshLambertMaterial) {
      mat.color.setHex(bodyTint);
      if (palette.body === null) teamTinted(mat);
    } else if (paint && !def.accentGlowMeshes?.includes(mesh.name)) {
      dyeBodyMesh(mesh, paint, true);
    }
    if (def.accentGlowMeshes?.includes(mesh.name) && mat.isMeshLambertMaterial) {
      const glow = skin === 0 ? def.baseGlow?.[mesh.name] : undefined;
      mat.emissive.setHex(glow ?? palette.accent);
      mat.emissiveIntensity = 0.9;
    }
    if (def.matteMeshes?.includes(mesh.name)) {
      for (const worn of [mesh.material].flat()) worn.userData.matte = true;
    }
    if (def.sparedBySpellLight) {
      for (const worn of [mesh.material].flat()) spareFromSpellLight(worn);
    }
  });
  rig.scale.setScalar(template.scale);
  rig.position.y = template.groundY + (def.yOffset ?? 0);
  const root = new THREE.Group();
  // The yaw correction wraps the rig instead of touching rig.rotation:
  // several GLB scene roots carry their own authored rotation that a plain
  // assignment would silently overwrite.
  const yawed = new THREE.Group();
  yawed.rotation.y = def.yawOffset ?? 0;
  yawed.add(rig);
  root.add(yawed);
  const anchors: PropAnchor[] = [];
  for (const propDef of def.props ?? []) {
    const bone = findBone(rig, propDef.bone);
    if (!bone) continue;
    const holder = new THREE.Group();
    // A prop clones from the template with per-instance materials, so a hit
    // flash on one champion never lights another's weapon.
    const source = template.props.get(propKey(propDef));
    if (!source) continue;
    const prop = source.clone(true);
    prop.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!(mesh as { isMesh?: boolean }).isMesh) return;
      mesh.userData.sharedGeo = true;
      const own = (mat: THREE.Material): THREE.Material => propMaterial(mat, palette.accent);
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(own) : own(mesh.material);
      const worn = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      if (paint && !worn.some((m) => propMaterialRole(m.name) === 'accent')) {
        dyeBodyMesh(mesh, paint, true);
      }
    });
    // The pose is authored in the manifest, relative to the champion's
    // facing; the anchor follows the bone's position, plus its rotation
    // delta once syncPropAnchors has captured the rest orientation.
    holder.add(prop);
    root.add(holder);
    const stowedBone = propDef.stowed ? findBone(rig, propDef.stowed.bone) : null;
    const anchor: PropAnchor = {
      holder,
      prop,
      hand: { bone, rot: propDef.rot, pos: propDef.pos },
      stowed: stowedBone && propDef.stowed ? { ...propDef.stowed, bone: stowedBone } : undefined,
      // Champions spawn at rest: a prop with a stowed mount starts on it.
      armed: false,
      fixedPose: propDef.fixedPose ?? false,
      grip: propDef.grip,
      tip:
        propDef.muzzleY === undefined
          ? null
          : new THREE.Vector3(propDef.muzzleX ?? 0, propDef.muzzleY, 0),
      restInv: null,
    };
    applyMountPose(anchor);
    anchors.push(anchor);
  }
  // Team allegiance survives any skin or model: a colored ring at the feet,
  // sized to the silhouette so a colossus is claimed as loudly as a goblin.
  // Portraits opt out; there is no team to read there.
  if (options?.ring !== false) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.35 * def.height, 0.07, 6, 24),
      teamTinted(new THREE.MeshLambertMaterial({ color: teamColor })),
    );
    ring.position.y = 0.12;
    ring.rotation.x = Math.PI / 2;
    // Named so a picture of the champion alone can hide it (src/dev/present.ts).
    ring.name = 'teamRing';
    root.add(ring);
  }
  return { root, rig, anchors };
}
