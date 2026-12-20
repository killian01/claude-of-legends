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
  const { def } = template;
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
});

it.each(['korrath', 'rhoka', 'ostrand', 'torv', 'sylra', 'elowen'])(
  '%s keeps the card in frame',
  async (id) => {
    preloadChampion(id, {} as THREE.WebGLRenderer);
    const template = await whenChampionTemplateReady(id);
    if (!template) throw Error(id);
    const { def, clips } = template;
    const h = def.height;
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
  },
);

// The lineup faces three quarters towards the camera. The match mirrors
// scene Z. Keep the same pitch, lens and resolution for every silhouette.
const height = 900;
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 500);
camera.position.set(0, 40, 24);
camera.lookAt(0, 0, 0);
camera.updateMatrixWorld();

// The level badge is wider on the left. Only the named part at the
// listed facing may cross, up to its measured depth rounded out in pixels.
type Limits = Record<number, readonly [part: string, depth: number]>;
const crossings: Record<string, { idle?: Limits; run?: Limits }> = {
  korrath: { run: { 45: ['korrath_maul', 7] } },
  dain: { run: { 0: ['R_Hand', 4], 45: ['R_Hand', 5], 315: ['L_Hand', 5] } },
  sylra: {
    idle: { 45: ['Sylra_Staff', 7], 90: ['Sylra_Staff', 11] },
    run: { 0: ['Sylra_Staff', 6], 45: ['Sylra_Staff', 14], 90: ['Sylra_Staff', 12] },
  },
  elowen: { run: { 0: ['Halo', 9], 45: ['Halo', 4], 315: ['Halo', 4] } },
  vesk: {
    idle: { 45: ['vesk_rifle', 2], 90: ['vesk_rifle', 13], 135: ['vesk_rifle', 12] },
    run: { 45: ['vesk_rifle', 2], 90: ['vesk_rifle', 13], 135: ['vesk_rifle', 11] },
  },
  ashvyn: { run: { 0: ['ashvyn_bow', 3], 315: ['ashvyn_bow', 7] } },
  rhoka: {
    idle: { 0: ['Head', 8], 180: ['Tail5', 19] },
    run: { 0: ['Head', 6], 180: ['Tail5', 18] },
  },
  nisk: { run: { 0: ['nisk_blowgun', 10], 45: ['nisk_blowgun', 12] } },
  ostrand: {
    idle: { 0: ['ostrand_blade', 15], 45: ['ostrand_blade', 16] },
    run: { 0: ['ostrand_blade', 19], 45: ['ostrand_blade', 20] },
  },
  ysmer: {
    idle: { 0: ['ysmer_lantern', 12], 45: ['ysmer_lantern', 20], 90: ['ysmer_lantern', 14] },
    run: { 0: ['ysmer_lantern', 19], 45: ['ysmer_lantern', 25], 90: ['ysmer_lantern', 12] },
  },
};
const turns = Array.from(
  { length: 8 },
  (_, i) => [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)] as const,
);
function scan(root: THREE.Object3D, barY: number, gaps: number[], parts: string[]) {
  const bar = new THREE.Vector3(0, barY, 0).project(camera);
  const depth = -new THREE.Vector3(0, barY, 0).applyMatrix4(camera.matrixWorldInverse).z;
  const pixels = ((height / 2) * camera.projectionMatrix.elements[5]!) / depth;
  const half = plateHalfWidth(height) * pixels;
  const unit = (plateScale(height) * pixels) / 24;
  const edge = (height / 2) * bar.y - 0.28 * 36 * unit;
  const point = new THREE.Vector3();
  const view = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse).elements;
  let floor = Infinity;
  root.updateMatrixWorld(true);
  root.traverseVisible((mesh) => {
    if (!(mesh instanceof THREE.Mesh)) return;
    for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
      mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
      if (mesh instanceof THREE.SkinnedMesh) floor = Math.min(floor, point.y);
      for (let j = 0; j < 8; j++) {
        const [c, s] = turns[j]!;
        // World Z is already mirrored. Rotate the model before that reflection.
        const z = point.z * c + point.x * s;
        const k = height / 2 / (view[7]! * point.y + view[11]! * z + view[15]!);
        const x = (point.x * c - point.z * s) * view[0]! * k;
        if (Math.abs(x) > half) continue;
        const y = (view[5]! * point.y + view[9]! * z + view[13]!) * k;
        const gap = edge + (x >= -48 * unit && x < -30 * unit ? 0 : 2 * unit) - y;
        if (gap < gaps[j]!) {
          gaps[j] = gap;
          let part = mesh.name;
          let parent = mesh.parent;
          while (parent) {
            if (parent.name) part = `${parent.name}/${part}`;
            parent = parent.parent;
          }
          if (mesh instanceof THREE.SkinnedMesh) {
            const weights = mesh.geometry.getAttribute('skinWeight');
            let best = 0;
            for (let b = 1; b < 4; b++)
              if (weights.getComponent(i, b) > weights.getComponent(i, best)) best = b;
            part +=
              '.' +
              mesh.skeleton.bones[mesh.geometry.getAttribute('skinIndex').getComponent(i, best)]!
                .name;
          }
          parts[j] = part;
        }
      }
    }
  });
  return floor;
}
// Fenn waits for its own body.
it.each(Object.keys(CHAMPIONS).filter((id) => id !== 'fenn'))(
  '%s clears the stance and keeps the plate close at eight facings',
  async (id) => {
    preloadChampion(id, {} as THREE.WebGLRenderer);
    const template = await whenChampionTemplateReady(id);
    if (!template) throw Error(id);
    const { root, rig, anchors } = instantiateChampion(id, template, 0xffffff, 0, { ring: false });
    anchors.forEach((anchor, i) => {
      anchor.holder.name = template.def.props![i]!.url;
    });
    const visual = new ChampionVisual(template, root, rig, anchors);
    const scene = new THREE.Scene();
    scene.scale.z = -1;
    scene.add(root);
    scene.updateMatrixWorld(true);
    for (const state of ['idle', 'run'] as const) {
      const duration = template.clips.get(template.def.clips[state])!.duration;
      const gaps = Array(8).fill(Infinity),
        parts = Array(8).fill('');
      const floors = [];
      const samples = Math.max(24, Math.ceil(duration * 24));
      for (let i = 0; i < samples; i++) {
        visual.update(i === 0 ? 180 : (duration * 1000) / samples, {
          moving: state === 'run',
          dead: false,
          windingUp: false,
        });
        floors.push(scan(root, template.def.barY, gaps, parts));
      }
      // Compare the worst point of each loop for the eight headings, starting at +Z.
      const sorted = [...gaps].sort((a, b) => a - b);
      const median = (sorted[3]! + sorted[4]!) / 2;
      expect.soft(median, state).toBeGreaterThan(3);
      expect.soft(median, state).toBeLessThan(12.6);
      expect.soft(sorted[7], state).toBeLessThan(id === 'rhoka' ? 27 : 24);
      const allowed = crossings[id]?.[state];
      gaps.forEach((gap, i) => {
        if (gap >= 0) return;
        const exception = allowed?.[i * 45];
        expect.soft(exception, [id, state, i * 45, parts[i], gap].join(' ')).toBeDefined();
        if (exception) {
          expect.soft(parts[i]).toContain(exception[0]);
          expect.soft(gap).toBeGreaterThan(-exception[1]);
        }
      });
      if (state === 'idle') {
        const low = Math.min(...floors),
          high = Math.max(...floors);
        if (id === 'maera' || id === 'elowen') {
          expect(low).toBeGreaterThan(id === 'elowen' ? 0 : 0.15);
          expect(high).toBeLessThan(0.65);
        } else {
          expect(low).toBeGreaterThan(-0.01);
          expect(high).toBeLessThan(0.045);
        }
      }
    }
    visual.dispose();
  },
  25000,
);
