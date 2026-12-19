import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { WEAPON_STOW_DELAY_MS } from '../src/render/champions/anim';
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

const idle = { moving: false, dead: false, windingUp: false };
async function pose(id: string) {
  preloadChampion(id, {} as THREE.WebGLRenderer);
  const template = await whenChampionTemplateReady(id);
  if (!template) throw new Error(id);
  const { root, rig, anchors } = instantiateChampion(id, template, 0xffffff, 0, { ring: false });
  expect(anchors.length).toBeGreaterThan(0);
  expect(anchors.length).toBe(template.def.props?.length);
  const visual = new ChampionVisual(template, root, rig, anchors);
  visual.update(180, idle);
  root.updateMatrixWorld(true);
  return { root, rig, anchors, visual };
}

describe('champion weapon grips', () => {
  it('slings the bow across the cape at rest, while running and after a preview', async () => {
    const { rig, anchors, visual, root } = await pose('ashvyn');
    const bow = anchors[0]!;
    const preview = { ...idle, stowAfterShot: true };
    function checkBack() {
      root.updateMatrixWorld(true);
      expect(bow.armed).toBe(false);
      const spine = rig.getObjectByName('spine')!.getWorldPosition(new THREE.Vector3());
      expect(bow.holder.position.distanceTo(spine)).toBeLessThan(0.001);
      const bounds = new THREE.Box3().setFromObject(bow.prop, true);
      expect(bounds.max.z).toBeLessThan(spine.z - 0.24);
      expect(bounds.min.y).toBeGreaterThan(0);
    }
    checkBack();
    for (let i = 0; i < 32; i++) {
      visual.update(40, { ...preview, moving: true });
      checkBack();
    }
    for (const move of ['attack', 'Q', 'W', 'E', 'R'] as const) {
      if (move === 'attack') visual.playAttack();
      else visual.playCast(move);
      visual.update(180, preview);
      expect(bow.armed).toBe(true);
      for (let i = 0; i < 40; i++) visual.update(16, preview);
      checkBack();
    }
  });

  it('seats the bow wrap in the left hand and draws the string to the right fist', async () => {
    const { rig, anchors, visual, root } = await pose('ashvyn');
    for (const name of ['Skeleton_Dagger_R', 'Skeleton_Dagger_L'])
      expect(rig.getObjectByName(name)).toBeUndefined();
    const bow = anchors[0]!.prop;
    const hand = (side: string) =>
      rig.getObjectByName(`handslot${side}`)!.getWorldPosition(new THREE.Vector3());
    const wrap = () => bow.localToWorld(new THREE.Vector3(0, 0.535, 0));
    visual.update(180, { ...idle, windingUp: true });
    expect(wrap().distanceTo(hand('l'))).toBeLessThan(0.01);
    visual.playAttack();
    visual.update(180, idle);
    root.updateMatrixWorld(true);
    expect(wrap().distanceTo(hand('l'))).toBeLessThan(0.01);
    const string = bow.localToWorld(new THREE.Vector3(0, -0.09, 0));
    expect(string.distanceTo(hand('r'))).toBeLessThan(0.11);
    // Keep the upper nock beside the hood, the lower one outside the tunic.
    const nock = (x: number) => bow.localToWorld(new THREE.Vector3(x, -0.09, 0));
    expect(nock(0.72).x).toBeLessThan(-0.65);
    expect(nock(-0.72).x).toBeLessThan(-0.28);
    // In a match the bow stays drawn between consecutive shots.
    visual.update(600, idle);
    visual.update(800, idle);
    expect(anchors[0]!.armed).toBe(true);
    visual.update(WEAPON_STOW_DELAY_MS, idle);
    visual.update(16, idle);
    expect(anchors[0]!.armed).toBe(false);
  });

  it('raises the blowgun from the hand to the mouth and shoots forward', async () => {
    const { visual, anchors, root } = await pose('nisk');
    const gun = anchors[0]!;
    expect(gun.hand.bone.name).toBe('ArmR_end');
    expect(gun.holder.position.y).toBeLessThan(0.4);
    visual.playAttack();
    visual.update(180, idle);
    root.updateMatrixWorld(true);
    const mouth = gun.prop.localToWorld(new THREE.Vector3(0, -0.22, 0));
    expect(mouth.distanceTo(new THREE.Vector3(0, 1, 0.36))).toBeLessThan(0.12);
    const tip = new THREE.Vector3();
    expect(visual.muzzleWorld(tip)).toBe(true);
    expect(tip.z - mouth.z).toBeCloseTo(1.35, 2);
  });

  it.each(['fenn', 'ostrand'])('%s carries the blades forward, clear of the face', async (id) => {
    const { anchors } = await pose(id);
    for (const a of anchors) {
      const blade = new THREE.Vector3(0, 1, 0).transformDirection(a.prop.matrixWorld);
      expect(blade.z).toBeGreaterThan(0.85);
      expect(blade.x * a.holder.position.x).toBeGreaterThan(0);
    }
  });

  it.each(['ashvyn', 'fenn', 'ostrand', 'nisk', 'vesk', 'korrath', 'ysmer'])(
    '%s keeps weapons above the floor through a stride and strike',
    async (id) => {
      const { root, anchors, visual } = await pose(id);
      const box = new THREE.Box3();
      let lowest = Infinity;
      for (let i = 0; i < 48; i++) {
        if (i === 32) visual.playAttack();
        visual.update(40, { ...idle, moving: i < 32 });
        root.updateMatrixWorld(true);
        for (const a of anchors) lowest = Math.min(lowest, box.setFromObject(a.prop, true).min.y);
      }
      expect(lowest).toBeGreaterThanOrEqual(0);
    },
  );
});

describe('vertex-painted roster', () => {
  it.each(['fenn', 'ashvyn', 'ostrand', 'torv', 'nisk', 'maera', 'rhoka'])(
    '%s keeps its feet and fall on the ground',
    async (id) => {
      preloadChampion(id, {} as THREE.WebGLRenderer);
      const template = await whenChampionTemplateReady(id);
      if (!template) throw new Error(id);
      const { rig, root } = instantiateChampion(id, template, 0x3377cc, 0, { ring: false });
      let triangles = 0;
      for (const name of ['BodyPaint', 'Mantle']) {
        const mesh = rig.getObjectByName(name) as THREE.SkinnedMesh;
        expect(mesh.isSkinnedMesh).toBe(true);
        expect(mesh.geometry.hasAttribute('color')).toBe(true);
        triangles += mesh.geometry.index!.count / 3;
        if (name === 'Mantle')
          expect((mesh.material as THREE.MeshLambertMaterial).color.getHex()).toBe(0x3377cc);
      }
      expect(triangles).toBeLessThan(8000);
      const mixer = new THREE.AnimationMixer(rig);
      for (const state of ['idle', 'death'] as const) {
        const clip = template.clips.get(template.def.clips[state])!;
        const action = mixer.clipAction(clip);
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
        action.play();
        for (const phase of [0, 0.5, 1]) {
          mixer.setTime(phase * clip.duration);
          root.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(rig, true);
          const floor = template.def.yOffset ?? 0;
          expect(box.min.y).toBeGreaterThan(floor - 0.06);
          if (state === 'idle' || phase === 1) expect(box.min.y).toBeLessThan(floor + 0.06);
          expect(box.max.y).toBeLessThan(template.def.barY + 0.1);
        }
        mixer.stopAllAction();
      }
    },
  );
});
