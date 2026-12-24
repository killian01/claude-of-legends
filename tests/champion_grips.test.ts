import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { describe, expect, it } from 'vitest';
import {
  instantiateChampion,
  preloadChampion,
  whenChampionTemplateReady,
} from '../src/render/champions/assets';
import { BodyRung, soleSkinnedMesh } from '../src/render/champions/body_rung';
import { idle, pose } from './champion_pose';

describe('champion weapon grips', () => {
  it('carries a single flexing Nightbow and keeps the grip in the palm through the stride and shots', async () => {
    const { rig, anchors, root, template } = await pose('ashvyn');
    expect(anchors).toHaveLength(0);
    const bow = rig.getObjectByName('ashvyn_bow') as THREE.Mesh;
    const hand = rig.getObjectByName('HandL')!;
    const grip = rig.getObjectByName('BowGrip')!;
    const mantle = rig.getObjectByName('Mantle') as THREE.SkinnedMesh;
    expect(mantle.isSkinnedMesh).toBe(true);
    expect((mantle.material as THREE.MeshLambertMaterial).color.getHex()).toBe(0xffffff);
    const mixer = new THREE.AnimationMixer(rig);
    for (const clip of template.clips.values()) {
      const action = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.play();
      for (let i = 0; i <= 12; i++) {
        mixer.setTime((clip.duration * i) / 12);
        root.updateMatrixWorld(true);
        // Measure the wrist-space grip in master units. The fall lets go after frame 8.
        if (clip.name !== 'Death' || i <= 1) {
          const palm = hand.localToWorld(new THREE.Vector3(-0.035273, 0.076, -0.02149));
          expect(
            palm.distanceTo(grip.getWorldPosition(new THREE.Vector3())) / template.scale,
            clip.name,
          ).toBeLessThan(0.018);
        }
        expect(new THREE.Box3().setFromObject(bow, true).min.y, clip.name).toBeGreaterThan(-0.01);
        if (clip.name === 'Death' || clip.name === 'Idle') {
          const box = new THREE.Box3().setFromObject(rig, true);
          expect(Math.abs(box.min.y)).toBeLessThan(0.025);
          expect(box.max.y).toBeLessThan(template.def.barY);
        }
      }
      mixer.stopAllAction();
    }
  });

  it.each([
    ['attack', 0.21],
    ['Q', 0.25],
    ['E', 0.08],
    ['R', 0.43],
  ] as const)(
    'aligns the nock, drawing fingers and aim at the %s release',
    async (move, release) => {
      const { rig, root, visual } = await pose('ashvyn');
      const pos = (name: string, x = 0, y = 0, z = 0) =>
        rig.getObjectByName(name)!.localToWorld(new THREE.Vector3(x, y, z));
      const start = pos('Pelvis');
      if (move === 'attack') visual.playAttack(release);
      else visual.playCast(move);
      for (let i = 0; i < 8; i++) visual.update(release * 125, { ...idle, moving: true });
      root.updateMatrixWorld(true);
      const middle = pos('StringUpper', 0, -0.5);
      expect(middle.distanceTo(pos('StringLower', 0, -0.5))).toBeLessThan(0.003);
      expect(middle.distanceTo(pos('HandR', 0.023434, 0.111, -0.01612))).toBeLessThan(0.005);
      expect(middle.distanceTo(pos('Eclipse'))).toBeLessThan(0.003);
      const bow = rig.getObjectByName('ashvyn_bow') as THREE.Mesh;
      expect(bow.morphTargetInfluences?.[0]).toBeGreaterThan(0.4);
      const aim = pos('Eclipse', 0, 1).sub(middle).normalize();
      expect(Math.abs(aim.x)).toBeLessThan(0.015);
      const muzzle = new THREE.Vector3();
      expect(visual.muzzleWorld(muzzle)).toBe(true);
      expect(muzzle.distanceTo(middle)).toBeGreaterThan(0.7);
      if (move === 'R') {
        expect(aim.y).toBeGreaterThan(0.8);
        expect(pos('Pelvis').y).toBeLessThan(start.y - 0.23);
      } else {
        expect(aim.z).toBeGreaterThan(0.99);
        expect(muzzle.z).toBeGreaterThan(0.8);
      }
      for (const name of ['VolleyLeft', 'VolleyRight']) {
        expect(rig.getObjectByName(name)!.scale.x > 0.5).toBe(move === 'Q');
      }
      visual.update(65, idle);
      expect(rig.getObjectByName('Eclipse')!.scale.length()).toBeLessThan(0.002);
      expect(bow.morphTargetInfluences?.[0]).toBeLessThan(0.01);
    },
  );

  it.each([false, true])(
    'keeps the rifle upright on the sling and in both hands (lite %s)',
    async (lite) => {
      const { root, rig, visual, anchors, template } = await pose('vesk');
      if (lite) {
        const rung = new BodyRung();
        const light = await new GLTFLoader().loadAsync(template.def.lite!);
        rung.pair(soleSkinnedMesh(rig)!.geometry, soleSkinnedMesh(light.scene)!.geometry);
        rung.lite = true;
        expect(rung.apply(root)).toBe(1);
      }
      const a = anchors[0]!;
      // Sample the shipped rifle itself. The scope turret, magazine base,
      // bore and trigger guard are vertices on the one rigid mesh.
      const mesh = a.prop.getObjectByProperty('isMesh', true) as THREE.Mesh;
      const point = (index: number) =>
        mesh.localToWorld(mesh.getVertexPosition(index, new THREE.Vector3()));
      const check = (armed: boolean) => {
        root.updateMatrixWorld(true);
        expect(a.armed).toBe(armed);
        const scope = point(2928);
        const magazine = point(842);
        const muzzle = point(2465);
        expect(scope.y).toBeGreaterThan(magazine.y + 0.4);
        if (!armed) {
          expect(muzzle.y).toBeGreaterThan(scope.y);
          expect(muzzle.z).toBeLessThan(0);
          return;
        }
        const wrist = a.hand.bone.getWorldPosition(new THREE.Vector3());
        expect(point(2010).distanceTo(wrist)).toBeLessThan(0.2);
        expect(muzzle.z).toBeGreaterThan(wrist.z + 2.6);
        const barrel = new THREE.Vector3(0, 1, 0).transformDirection(a.prop.matrixWorld);
        expect(barrel.z).toBeGreaterThan(0.999);
        const tip = new THREE.Vector3();
        expect(visual.muzzleWorld(tip)).toBe(true);
        expect(tip.distanceTo(muzzle)).toBeLessThan(0.02);
        const support = rig.getObjectByName('LeftHand')!.getWorldPosition(new THREE.Vector3());
        expect(support.z).toBeGreaterThan(wrist.z + 0.15);
        expect(Math.abs(support.x - wrist.x)).toBeLessThan(0.35);
      };
      check(false);
      visual.update(300, { ...idle, moving: true });
      check(false);
      for (let i = 0; i < 20; i++) {
        visual.update(250, { ...idle, windingUp: true });
        check(true);
      }
      visual.playAttack();
      visual.update(210, idle);
      check(true);
      for (let i = 0; i < 12; i++) {
        visual.update(100, { ...idle, moving: true });
        check(true);
      }
      visual.update(4000, idle);
      visual.update(16, idle);
      check(false);
    },
  );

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

  it.each(['fenn', 'ostrand', 'nisk', 'vesk', 'korrath', 'ysmer'])(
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
  it.each(['fenn', 'ostrand', 'torv', 'nisk', 'maera', 'rhoka'])(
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
          // A flyer settles on the terrain at death, below its hover offset.
          const floor = state === 'death' ? 0 : (template.def.yOffset ?? 0);
          expect(box.min.y).toBeGreaterThan(floor - 0.06);
          if (state === 'idle' || phase === 1) expect(box.min.y).toBeLessThan(floor + 0.06);
          expect(box.max.y).toBeLessThan(template.def.barY + 0.1);
        }
        mixer.stopAllAction();
      }
    },
  );
});

it('keeps the Sounding Rod in the right fist and levels its glass on W', async () => {
  const { sabranPose } = await import('./sabran_pose');
  const { rig, root, point, template } = await sabranPose();
  const scene = new THREE.Scene();
  scene.add(root);
  const mixer = new THREE.AnimationMixer(rig);
  const hand = rig.getObjectByName('R_Hand')!;
  let grip: THREE.Vector3 | undefined;
  for (const clip of template.clips.values()) {
    const action = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    for (let i = 0; i <= Math.round(clip.duration * 24); i++) {
      scene.scale.z = i % 2 ? -1 : 1;
      mixer.setTime(i / 24);
      scene.updateMatrixWorld(true);
      const local = hand.worldToLocal(
        rig.getObjectByName('Rod')!.getWorldPosition(new THREE.Vector3()),
      );
      grip ??= local;
      if (clip.name !== 'Death' || i <= 6) {
        // The hand slides along the rod for leverage. Measure separation
        // perpendicular to the iron, in the mirrored palm's own space.
        const axis = hand
          .worldToLocal(rig.getObjectByName('GraveGlass')!.getWorldPosition(new THREE.Vector3()))
          .sub(local)
          .normalize();
        const slide = local.clone().sub(grip);
        const travel = slide.dot(axis);
        expect(slide.cross(axis).length(), clip.name + i).toBeLessThan(0.00001);
        expect(travel).toBeGreaterThan(clip.name === 'Cast_Q' ? -0.073 : -0.00001);
        expect(travel).toBeLessThan(0.302);
        // The front hand works down the shaft for the blow, holds, and returns.
        if (clip.name === 'Attack') {
          expect(travel).toBeLessThan(0.164);
          if (i >= 8 && i <= 13) expect(travel).toBeCloseTo(0.163, 5);
          if (i <= 6 || i >= 16) expect(travel).toBeCloseTo(0, 5);
        }
        // No sliding inside the closed fist while the body drops.
        for (const [name, first, last, station] of [
          ['Knock_3', 1, 9, 0.091],
          ['Cast_E', 2, 15, 0.119],
          ['Cast_R', 3, 25, 0.122],
        ] as const) {
          if (clip.name === name && i >= first && i <= last) expect(travel).toBeCloseTo(station, 5);
        }
        if (clip.name === 'Cast_W' && i === 6) expect(travel).toBeCloseTo(0.289, 4);
        if (clip.name === 'Death' && i === 5) expect(travel).toBeCloseTo(0.092, 4);
      } else if (i >= 18) expect(local.distanceTo(grip)).toBeGreaterThan(0.07);
      const shoe = point('SoundingRod', 0, -0.655);
      const glass = point('GraveGlass');
      expect(glass.distanceTo(point('Rod', 0, 0.345))).toBeLessThan(0.00001);
      expect(shoe.y).toBeGreaterThanOrEqual(0);
      if (clip.name === 'Cast_W' && i === 6) {
        expect(Math.abs(glass.y - shoe.y)).toBeLessThan(0.2); // 2 degrees from level
        expect(glass.z - shoe.z).toBeGreaterThan(2.2);
        expect(glass.x - shoe.x).toBeGreaterThan(3.5);
      }
      if (clip.name === 'Walk' && i <= 7) expect(shoe.y).toBeLessThan(0.005);
      if (clip.name === 'Idle') expect(glass.y).toBeGreaterThan(point('Head').y);
    }
    action.stop();
  }
});
