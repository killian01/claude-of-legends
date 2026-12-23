// Cinematic champion portraits: the rigged GLB frozen mid-clip (the pose is
// authored per champion in the manifest), lit with a warm key and an
// accent-colored rim, composed over a mood gradient with a glow and a
// vignette on a 2D canvas. Rendered offscreen once per (champion, skin,
// team) and cached as a data URL. Async because the GLBs load async; the
// menu shows the old figure portrait until this resolves.

import * as THREE from 'three';
import { skinOf } from '../../sim/content/skins';
import {
  type ChampionTemplate,
  instantiateChampion,
  preloadChampion,
  preloadChampionAssets,
  setPropsArmed,
  syncPropAnchors,
  whenChampionTemplateReady,
} from './assets';

const W = 300;
const H = 400;

interface PortraitRig {
  gl: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  mount: THREE.Group;
  rim: THREE.DirectionalLight;
  compose: HTMLCanvasElement;
}

let rig: PortraitRig | null = null;
const cache = new Map<string, string>();

function ensureRig(): PortraitRig {
  if (rig) return rig;
  const gl = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  gl.setSize(W, H);
  gl.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xe8f0ff, 0x2c3320, 0.9));
  const key = new THREE.DirectionalLight(0xffe8c0, 2.4);
  key.position.set(2.4, 3.2, 3.6);
  scene.add(key);
  // The rim wears the champion's accent color; re-tinted per render.
  const rim = new THREE.DirectionalLight(0xffffff, 3.2);
  rim.position.set(-2.6, 2.4, -3.2);
  scene.add(rim);
  const camera = new THREE.PerspectiveCamera(34, W / H, 0.1, 50);
  const mount = new THREE.Group();
  scene.add(mount);
  const compose = document.createElement('canvas');
  compose.width = W;
  compose.height = H;
  rig = { gl, scene, camera, mount, rim, compose };
  return rig;
}

// Kicks the champion GLB loads from the menu, before any game renderer
// exists; the game's later preload call is a no-op thanks to the guard.
export function ensurePortraitAssets(): void {
  preloadChampionAssets(ensureRig().gl);
}

const css = (c: THREE.Color, alpha: number): string =>
  `rgba(${Math.round(c.r * 255)}, ${Math.round(c.g * 255)}, ${Math.round(c.b * 255)}, ${alpha})`;

// The background mood is the accent pushed to a saturated mid tone, so even
// a muted steel accent (Korrath) still reads as an atmosphere, not as murk.
function moodColor(accent: number): THREE.Color {
  const c = new THREE.Color(accent);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, Math.max(hsl.s, 0.55), 0.42);
  return c;
}

// Per-instance materials and skeletons die with the portrait; geometry is
// the template's and survives.
function disposeInstance(root: THREE.Object3D): void {
  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.isMesh) {
      const mat = mesh.material as THREE.Material | THREE.Material[];
      if (Array.isArray(mat)) for (const m of mat) m.dispose();
      else mat.dispose();
      if (!mesh.userData.sharedGeo) mesh.geometry.dispose();
    }
    const skinned = child as THREE.SkinnedMesh;
    if (skinned.isSkinnedMesh) skinned.skeleton.dispose();
  });
}

function renderPortrait(
  championId: string,
  template: ChampionTemplate,
  skin: number,
  teamColor: number,
): string {
  const r = ensureRig();
  const def = template.def;
  const pose = def.portrait ?? {};
  const accent = skinOf(championId, skin).accent;

  const inst = instantiateChampion(championId, template, teamColor, skin, { ring: false });
  // Freeze the champion mid-clip: play the authored pose clip and step the
  // mixer to its time fraction once.
  const clipName = def.clips[pose.clip ?? 'idle'];
  const clip = clipName ? template.clips.get(clipName) : undefined;
  const mixer = new THREE.AnimationMixer(inst.rig);
  if (clip) {
    mixer.clipAction(clip).play();
    mixer.update(clip.duration * (pose.time ?? 0));
  }
  inst.root.rotation.y = pose.yaw ?? 0.55;
  r.mount.add(inst.root);
  inst.root.updateMatrixWorld(true);
  // Portraits are heroic: the weapon poses in hand, never stowed.
  setPropsArmed(inst.anchors, true);
  syncPropAnchors(inst.root, inst.anchors);

  // Heroic low-ish framing driven by the silhouette's height.
  const h = def.height;
  const dist = (1.5 * h) / (pose.zoom ?? 1);
  r.camera.position.set(0.1 * h, 0.52 * h, dist);
  r.camera.lookAt(0, 0.53 * h, 0);
  const mood = moodColor(accent);
  r.rim.color.copy(mood);
  r.gl.render(r.scene, r.camera);

  // 2D composition: mood gradient, glow behind the figure, the render,
  // then a vignette. The name scrim belongs to the card CSS, not the image.
  const ctx = r.compose.getContext('2d');
  if (!ctx) return r.gl.domElement.toDataURL();
  ctx.clearRect(0, 0, W, H);
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0b1108');
  bg.addColorStop(0.55, css(mood, 0.5));
  bg.addColorStop(1, '#050803');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.5, H * 0.42, 20, W * 0.5, H * 0.42, W * 0.62);
  glow.addColorStop(0, css(mood, 0.6));
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(r.gl.domElement, 0, 0, W, H);
  const vig = ctx.createRadialGradient(W * 0.5, H * 0.46, H * 0.32, W * 0.5, H * 0.5, H * 0.78);
  vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vig.addColorStop(1, 'rgba(0, 0, 0, 0.62)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);

  mixer.stopAllAction();
  mixer.uncacheRoot(inst.rig);
  r.mount.remove(inst.root);
  disposeInstance(inst.root);
  return r.compose.toDataURL('image/png');
}

// Resolves to the cinematic portrait data URL, or null when the champion has
// no rigged def or its asset failed to load (callers keep their fallback).
export async function cinematicPortraitUrl(
  championId: string,
  skin = 0,
  teamColor = 0x4a7dd6,
): Promise<string | null> {
  const key = `${championId}|${skin}|${teamColor}`;
  const hit = cache.get(key);
  if (hit) return hit;
  ensurePortraitAssets();
  const template = await whenChampionTemplateReady(championId);
  if (!template) return null;
  const url = renderPortrait(championId, template, skin, teamColor);
  cache.set(key, url);
  return url;
}

// Frame the posed silhouette, including the weapon. In camera space
// each vertex needs its depth plus enough distance to clear both edges.
// This is sampled once, after the final animation and grip updates.
function resultCamera(root: THREE.Object3D, won: boolean) {
  const camera = new THREE.PerspectiveCamera(26, 1.35, 0.05, 100);
  camera.rotation.x = won ? 0.053 : -0.17;
  const inverse = camera.quaternion.clone().invert();
  const bounds = new THREE.Box3();
  const p = new THREE.Vector3();
  const vertical = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 0.93;
  const horizontal = vertical * camera.aspect;
  // The maximum of each of the four frustum plane constraints.
  let left = -Infinity,
    right = -Infinity,
    top = -Infinity,
    bottom = -Infinity;
  root.updateMatrixWorld(true);
  root.traverseVisible((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (let i = 0; i < mesh.geometry.attributes.position!.count; i++) {
      mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld).applyQuaternion(inverse);
      bounds.expandByPoint(p);
      left = Math.max(left, p.z - p.x / horizontal);
      right = Math.max(right, p.z + p.x / horizontal);
      top = Math.max(top, p.z + p.y / vertical);
      bottom = Math.max(bottom, p.z - p.y / vertical);
    }
  });
  const center = bounds.getCenter(new THREE.Vector3());
  center.z = Math.max(
    left + center.x / horizontal,
    right - center.x / horizontal,
    top - center.y / vertical,
    bottom + center.y / vertical,
  );
  camera.position.copy(center.applyQuaternion(camera.quaternion));
  return camera;
}

// A single render from the played skin. Keep the final scoreboard cheap:
// no new frame loop, no terrain and no WebGL context per match.
export async function resultPortrait(
  id: string,
  skin: number,
  teamColor: number,
  won: boolean,
): Promise<string | null> {
  // A page with no match behind it (the Champions page) has loaded no model
  // yet: ask for this one.
  preloadChampion(id, ensureRig().gl);
  const template = await whenChampionTemplateReady(id);
  if (!template) return null;
  const r = ensureRig();
  const {
    root,
    rig: body,
    anchors,
  } = instantiateChampion(id, template, teamColor, skin, { ring: false });
  const mixer = new THREE.AnimationMixer(body);
  try {
    const idle = template.clips.get(template.def.clips.idle);
    if (idle) {
      mixer.clipAction(idle).play();
      mixer.update(idle.duration * 0.35);
    }
    // The local joint axes differ between rigs. Pitch in character space,
    // lifting the chin on a win or lowering head and shoulders on a loss.
    const tip = (names: string[], radians: number) => {
      const joint = names.map((name) => body.getObjectByName(name)).find((n) => n?.parent);
      if (!joint?.parent) return;
      const axis = new THREE.Vector3(1, 0, 0).applyQuaternion(
        joint.parent.getWorldQuaternion(new THREE.Quaternion()).invert(),
      );
      joint.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, radians));
    };
    tip(['chest', 'Spine02', 'DEF-spine003', 'Body', 'Neck'], won ? -0.07 : 0.15);
    tip(['head', 'Head', 'DEF-spine006'], won ? -0.1 : 0.32);
    syncPropAnchors(root, anchors);
    root.rotation.y =
      id === 'rhoka' ? (won ? -0.91 : -1.08) : (id === 'ysmer' ? 1 : -1) * (won ? 0.36 : 0.66);
    r.mount.add(root);
    r.rim.color.setHex(won ? 0xffcc79 : 0x91bcff);
    const camera = resultCamera(root, won);
    r.gl.setSize(Math.round(H * camera.aspect), H);
    r.gl.render(r.scene, camera);
    return r.gl.getContext().isContextLost() ? null : r.gl.domElement.toDataURL();
  } finally {
    r.gl.setSize(W, H);
    r.mount.remove(root);
    mixer.stopAllAction();
    mixer.uncacheRoot(body);
    disposeInstance(root);
  }
}
