import * as THREE from 'three';
import { expect, it } from 'vitest';
import { plateHalfWidth, plateScale } from '../src/render/champion_plate';
import {
  instantiateChampion,
  preloadChampion,
  setPropsArmed,
  syncPropAnchors,
  whenChampionTemplateReady,
} from '../src/render/champions/assets';
import { ChampionVisual } from '../src/render/champions/visual';
import { footprint } from '../src/render/contact_shadows';
import { CHAMPIONS } from '../src/sim/content/champions';
import './champion_pose';

it.each([
  ['korrath', 3.6, 3.65 / 4.7],
  ['rhoka', 1.6, 3.8 / 2.45],
  ['ostrand', 2.6, 3.7 / 4],
  ['torv', 3.3, 3.7 / 4.25],
] as const)('%s keeps the stride, shadow and portrait at body scale', async (id, source, pace) => {
  preloadChampion(id, {} as THREE.WebGLRenderer);
  const template = await whenChampionTemplateReady(id);
  if (!template) throw Error(id);
  const { def, clips } = template;
  const h = def.height;
  const scale = h / source;
  // Both gaits are authored at base speed. Their motion tests measure the plants.
  expect(def.runSpeed).toBeCloseTo(pace * h);
  const radius = CHAMPIONS[id]!.base.radius;
  expect(footprint({ kind: 'champion', championId: id, radius })).toBeCloseTo(
    2.25 * radius * scale,
  );
  if (id === 'korrath') {
    expect(def.props![0]!.size).toBeCloseTo(2.91 * scale);
    expect(def.props![1]!.size).toBeCloseTo(2.35 * scale);
  }
  // The card freezes the hands without capturing a rest delta.
  const card = instantiateChampion(id, template, 0xffffff, 0, { ring: false });
  if (id === 'rhoka') {
    card.root.updateMatrixWorld(true);
    const span = new THREE.Box3().setFromObject(card.root, true).getSize(new THREE.Vector3());
    expect(span.z).toBeCloseTo(5.77, 2);
  }
  const pose = def.portrait!;
  const clip = clips.get(def.clips[pose.clip!]!)!;
  const still = new THREE.AnimationMixer(card.rig);
  still.clipAction(clip).play();
  still.update(clip.duration * pose.time!);
  card.root.rotation.y = pose.yaw!;
  setPropsArmed(card.anchors, true);
  syncPropAnchors(card.root, card.anchors);
  card.root.updateMatrixWorld(true);
  const camera = new THREE.PerspectiveCamera(34, 0.75, 0.1, 50);
  camera.position.set(0.1 * h, 0.52 * h, (1.5 * h) / (pose.zoom ?? 1));
  camera.lookAt(0, 0.53 * h, 0);
  camera.updateMatrixWorld();
  const point = new THREE.Vector3();
  let extent = 0;
  card.root.traverseVisible((mesh) => {
    if (!(mesh instanceof THREE.Mesh)) return;
    for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
      mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld).project(camera);
      extent = Math.max(extent, Math.abs(point.x), Math.abs(point.y));
    }
  });
  expect(extent).toBeLessThan(1);
  expect(extent).toBeGreaterThan(0.8);
});

// The lineup faces three quarters towards the camera. The match mirrors
// scene Z. Keep the same pitch, lens and resolution for every silhouette.
const height = 900;
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 500);
camera.position.set(0, 40, 24);
camera.lookAt(0, 0, 0);
camera.updateMatrixWorld();

function plateGap(root: THREE.Object3D, barY: number) {
  const bar = new THREE.Vector3(0, barY, 0).project(camera);
  const depth = -new THREE.Vector3(0, barY, 0).applyMatrix4(camera.matrixWorldInverse).z;
  const pixels = ((height / 2) * camera.projectionMatrix.elements[5]!) / depth;
  const half = plateHalfWidth(height) * pixels;
  // ChampionPlate draws on 144 x 36 at 24 texels per meter. Its level
  // badge ends at row 36 and the health and resource strip at row 34.
  const unit = (plateScale(height) * pixels) / 24;
  const edge = (height / 2) * bar.y - 0.28 * 36 * unit;
  const point = new THREE.Vector3();
  let gap = Infinity;
  root.updateMatrixWorld(true);
  root.traverseVisible((mesh) => {
    if (!(mesh instanceof THREE.Mesh)) return;
    for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
      mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld).project(camera);
      const x = (point.x * height) / 2;
      if (Math.abs(x) > half) continue;
      const badge = x >= -48 * unit && x < -30 * unit;
      gap = Math.min(gap, edge + (badge ? 0 : 2 * unit) - (point.y * height) / 2);
    }
  });
  return gap;
}

// Existing overlaps at this projection, rounded out to the next pixel.
// Keep their current settings and reject any new or deeper overlap.
const overlap: Readonly<Record<string, number>> = {
  sylra: 3,
  fenn: 2,
  elowen: 8,
  vesk: 24,
};

it.each(Object.keys(CHAMPIONS))(
  '%s keeps its plate within the roster margins at match pitch',
  async (id) => {
    preloadChampion(id, {} as THREE.WebGLRenderer);
    const template = await whenChampionTemplateReady(id);
    if (!template) throw Error(id);
    const { root, rig, anchors } = instantiateChampion(id, template, 0xffffff, 0, { ring: false });
    expect(anchors.length).toBe(template.def.props?.length ?? 0);
    const visual = new ChampionVisual(template, root, rig, anchors);
    const holder = new THREE.Group();
    holder.rotation.y = (3 * Math.PI) / 4;
    holder.add(root);
    const scene = new THREE.Scene();
    scene.scale.z = -1;
    scene.add(holder);
    scene.updateMatrixWorld(true);
    for (const state of ['idle', 'run'] as const) {
      const duration = template.clips.get(template.def.clips[state])!.duration;
      const gaps = [];
      // Settle the blend, then sample a cycle at the clip's native speed.
      const samples =
        id === 'korrath' ||
        id === 'torv' ||
        id === 'ostrand' ||
        id === 'nisk' ||
        id === 'maera' ||
        id === 'rhoka'
          ? 32
          : 8;
      for (let i = 0; i < samples; i++) {
        visual.update(i === 0 ? 180 : (duration * 1000) / samples, {
          moving: state === 'run',
          dead: false,
          windingUp: false,
        });
        gaps.push(plateGap(root, template.def.barY));
      }
      expect.soft(Math.min(...gaps), state).toBeGreaterThanOrEqual(-(overlap[id] ?? 0));
      // Ysmer has the widest gaps in the reference lineup at 900p.
      expect.soft(Math.max(...gaps), state).toBeLessThanOrEqual(state === 'idle' ? 12.6 : 19.9);
    }
    visual.dispose();
  },
);
