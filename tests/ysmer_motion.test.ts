import * as THREE from 'three';
import { expect, it } from 'vitest';
import { syncPropAnchors } from '../src/render/champions/assets';
import { launchExit } from '../src/render/champions/launch';
import { attackWindupSeconds } from '../src/sim/combat/auto_attack';
import { YSMER } from '../src/sim/content/champions/ysmer';
import { boots } from './boot_contact';
import { idle, pose } from './champion_pose';

const wind = attackWindupSeconds(YSMER.base.attackSpeed);
const keys = ['A', 'Q', 'W', 'E', 'R'] as const;
it('keys the lantern fingers, the four casts and the recoil', async () => {
  const { template: t, rig } = await pose('ysmer');
  expect(rig.getObjectByName('R_Hand_Finger3')).toBeDefined();
  expect(t.def.runSpeed).toBe(YSMER.base.moveSpeed);
  expect(new Set(Object.values(t.def.spellClips ?? {})).size).toBe(4);
  expect(t.def.authoredTiming?.attackRelease).toBeCloseTo(8 / 24);
  for (const [name, frames] of Object.entries({
    Idle: 48,
    Walk: 20,
    Attack: 18,
    Cast_Q: 14,
    Cast_W: 20,
    Cast_E: 17,
    Cast_R: 22,
    Hit: 9,
    Death: 13,
  })) {
    const clip = t.clips.get(name)!;
    expect(clip.duration).toBeCloseTo(frames / 24);
    expect(clip.tracks.some((c) => c.name === 'R_Hand_Finger2.quaternion')).toBe(true);
  }
});
it.each(keys)('%s moves the weight and the staff through a hit and turn', async (key) => {
  for (const moving of [false, true]) {
    const { template: t, rig, root, visual, anchors } = await pose('ysmer');
    const joint = (name: string) =>
      rig.getObjectByName(name)!.getWorldPosition(new THREE.Vector3());
    const hip = joint('Hip'),
      lead = joint('Head').z - hip.z,
      hand = joint('R_Hand');
    const step = (s: number, move = moving) => {
      visual.update(1000 * s, { ...idle, moving: move, speed: YSMER.base.moveSpeed });
      root.updateMatrixWorld(true);
    };
    if (moving) step(0.24);
    if (key === 'A') visual.playAttack(wind);
    else {
      expect(t.def.authoredTiming?.spellRelease?.[key]).toBeCloseTo(2 / 24);
      expect(YSMER.abilities[key].windup ?? 0).toBe(0);
      visual.playCast(key);
    }
    for (let i = 0; i < 6; i++) {
      root.rotation.y = (5 - i) * 0.3;
      if (i === 2) visual.playHit();
      step((key === 'A' ? wind : 2 / 24) / 6);
    }
    const h = joint('Hip');
    if (key === 'A') expect(joint('R_Hand').z).toBeGreaterThan(1.3);
    expect(h.distanceTo(hip)).toBeGreaterThan(0.1);
    expect((joint('Head').z - h.z - lead) * (key === 'W' ? -1 : 1)).toBeGreaterThan(0.07);
    expect(joint('R_Hand').distanceTo(hand)).toBeGreaterThan(0.23);
    expect(Math.abs(joint('R_Upperarm').z - joint('L_Upperarm').z)).toBeGreaterThan(0.09);
    expect(new THREE.Box3().setFromObject(anchors[0]!.prop, true).min.y).toBeGreaterThan(-0.005);
    for (let i = 0; i < 75; i++) step(1 / 60, false);
    expect(joint('Hip').distanceTo(hip)).toBeLessThan(0.08);
  }
});

it.each([1, -1])('keeps the shaft in the lantern palm at scene scale %i', async (mirror) => {
  const { root, rig, template, anchors, visual } = await pose('ysmer');
  const scene = new THREE.Scene();
  scene.scale.z = mirror;
  scene.add(root);
  root.rotation.y = 1.3;
  const mixer = new THREE.AnimationMixer(rig);
  const prop = anchors[0]!.prop;
  for (const clip of template.clips.values()) {
    const action = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1).play();
    action.clampWhenFinished = true;
    let gap = 0,
      floor = 10;
    for (let f = 0; f <= Math.round(clip.duration * 24); f++) {
      mixer.setTime(f / 24);
      scene.updateMatrixWorld(true);
      syncPropAnchors(root, anchors);
      scene.updateMatrixWorld(true);
      const palm = new THREE.Vector3();
      visual.muzzleWorld(palm);
      const grip = prop.getWorldPosition(new THREE.Vector3());
      gap = Math.max(gap, grip.distanceTo(palm));
      floor = Math.min(floor, new THREE.Box3().setFromObject(prop, true).min.y);
    }
    expect.soft(gap, clip.name).toBeLessThan(0.015);
    expect.soft(floor, clip.name).toBeGreaterThan(-0.005);
    action.stop();
  }
});

// How far the lantern leans from hanging straight down, in degrees, and its lean ahead.
function lean(prop: THREE.Object3D): [number, number] {
  const down = new THREE.Vector3(0, -1, 0).applyQuaternion(
    prop.getWorldQuaternion(new THREE.Quaternion()),
  );
  const deg = THREE.MathUtils.radToDeg;
  return [deg(down.angleTo(new THREE.Vector3(0, -1, 0))), deg(Math.atan2(down.z, -down.y))];
}

it('hangs the lantern from its hook whatever the staff does, and lets it swing', async () => {
  const { root, rig, template, anchors } = await pose('ysmer');
  const [staff, lantern] = anchors;
  const size = new THREE.Box3().setFromObject(lantern!.prop, true).getSize(new THREE.Vector3());
  expect(Math.abs(size.y - template.def.props![1]!.size!)).toBeLessThan(0.05);
  const mixer = new THREE.AnimationMixer(rig);
  for (const clip of template.clips.values()) {
    const action = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1).play();
    action.clampWhenFinished = true;
    const ahead: number[] = [];
    const last = Math.round(clip.duration * 24);
    let tilted = 0;
    for (let f = 0; f <= last; f++) {
      mixer.setTime(f / 24);
      root.updateMatrixWorld(true);
      syncPropAnchors(root, anchors);
      root.updateMatrixWorld(true);
      const [off, z] = lean(lantern!.prop);
      ahead.push(z);
      tilted = Math.max(tilted, lean(staff!.prop)[0]);
      if (clip.name !== 'Death') expect(off, `${clip.name} ${f}`).toBeLessThan(20);
      // The hook is one point of both.
      const hook = staff!.prop.localToWorld(new THREE.Vector3(0, 1.255, 0.5));
      const top = lantern!.prop.getWorldPosition(new THREE.Vector3());
      expect(hook.distanceTo(top), `${clip.name} ${f}`).toBeLessThan(0.02);
      const low = new THREE.Box3().setFromObject(lantern!.prop, true).min.y;
      expect(low, `${clip.name} ${f}`).toBeGreaterThan(-0.005);
    }
    const swing = Math.max(...ahead) - Math.min(...ahead);
    expect(swing, clip.name).toBeGreaterThan(clip.name === 'Idle' ? 4 : 8);
    if (clip.name === 'Attack') expect(tilted).toBeGreaterThan(40);
    // Every gesture opens and closes on the lantern at rest, and the walk closes its loop.
    if (clip.name !== 'Death') expect(Math.abs(ahead[0]! - ahead[last]!)).toBeLessThan(1);
    action.stop();
  }
});

it('sets the staff down with the left boot, and leaves its foot there until she has passed', async () => {
  const { root, rig, template, anchors } = await pose('ysmer');
  const mixer = new THREE.AnimationMixer(rig);
  mixer
    .clipAction(template.clips.get('Walk')!)
    .setLoop(THREE.LoopOnce, 1)
    .play().clampWhenFinished = true;
  const foot = (f: number) => {
    mixer.setTime(f / 24);
    root.updateMatrixWorld(true);
    syncPropAnchors(root, anchors);
    root.updateMatrixWorld(true);
    return anchors[0]!.prop.localToWorld(new THREE.Vector3(0, -2.42, 0));
  };
  const carried = foot(5).y;
  const set = foot(10);
  for (let i = 0; i <= 10; i += 0.5) {
    const p = foot(10 + i);
    p.z += (i * YSMER.base.moveSpeed) / 24;
    expect(p.distanceTo(set), `${i}`).toBeLessThan(0.05);
    expect(p.y).toBeLessThan(0.05);
  }
  expect(carried).toBeGreaterThan(0.1);
});

it('plants each toe at match speed and closes the stride', async () => {
  const { rig, template } = await pose('ysmer');
  const mixer = new THREE.AnimationMixer(rig);
  const action = mixer.clipAction(template.clips.get('Walk')!).setLoop(THREE.LoopOnce, 1).play();
  action.clampWhenFinished = true;
  for (const [side, start] of [
    ['R', 0],
    ['L', 10],
  ] as const) {
    const toe = rig.getObjectByName(`${side}_ToeBase`)!;
    mixer.setTime(start / 24);
    const origin = toe.getWorldPosition(new THREE.Vector3());
    for (let i = 1; i <= 10; i++) {
      mixer.setTime((start + i) / 24);
      const p = toe.getWorldPosition(new THREE.Vector3());
      p.z += (i * YSMER.base.moveSpeed) / 24;
      expect(p.distanceTo(origin)).toBeLessThan(0.005);
    }
  }
});

it.each(['A', 'Q', 'E'] as const)('hands %s to the effect on the extended staff', async (key) => {
  const { root, rig, visual, anchors, template } = await pose('ysmer');
  const scene = new THREE.Scene();
  scene.scale.z = -1;
  scene.add(root);
  visual.update(130, { ...idle, moving: true });
  if (key === 'A') visual.playAttack(wind);
  else visual.playCast(key);
  visual.update(16, { ...idle, moving: true });
  const tip = launchExit(scene, visual, `ysmer_${key}`)!;
  const grip = scene.worldToLocal(anchors[0]!.prop.getWorldPosition(new THREE.Vector3()));
  expect(tip.distanceTo(grip)).toBeLessThan(0.015);
  const estimate = template.def.launches?.[key]?.estimate ?? template.def.muzzle!;
  expect(
    tip.distanceTo(new THREE.Vector3(estimate.side, estimate.y, estimate.forward)),
  ).toBeLessThan(0.01);
  expect(tip.z).toBeGreaterThan(key === 'E' ? 0.98 : 1.35);
  expect(rig.getObjectByName('R_Hand')!.position.length()).toBeGreaterThan(0.1);
});

it('keeps the cuffs on their own twists and bends the elbows as hinges', async () => {
  const { rig, template } = await pose('ysmer');
  const mesh = rig.getObjectByProperty('isSkinnedMesh', true) as THREE.SkinnedMesh;
  const { skinIndex, skinWeight, position } = mesh.geometry.attributes;
  let vertices = 0;
  for (let i = 0; i < position!.count; i++) {
    const x = position!.getX(i);
    if (Math.abs(x) < 0.245 || Math.abs(x) > 0.3 || position!.getY(i) < 0.6) continue;
    vertices++;
    for (let j = 0; j < 4; j++) {
      if (skinWeight!.getComponent(i, j) < 0.001) continue;
      expect(mesh.skeleton.bones[skinIndex!.getComponent(i, j)]!.name).toMatch(
        x > 0 ? /^L_ForearmTwist/ : /^R_ForearmTwist/,
      );
    }
  }
  expect(vertices).toBeGreaterThan(50);
  const mixer = new THREE.AnimationMixer(rig);
  for (const side of ['L_', 'R_']) {
    const joint = rig.getObjectByName(`${side}Forearm`)!;
    const axis = rig.getObjectByName(`${side}Hand`)!.position.clone().normalize();
    const inverse = template.scene.getObjectByName(joint.name)!.quaternion.clone().invert();
    for (const clip of template.clips.values()) {
      mixer.stopAllAction();
      mixer.clipAction(clip).play();
      for (let f = 0; f < clip.duration * 24; f++) {
        mixer.setTime(f / 24);
        const q = inverse.clone().multiply(joint.quaternion);
        expect(Math.abs(axis.dot(new THREE.Vector3(q.x, q.y, q.z)))).toBeLessThan(0.001);
      }
    }
  }
});

it('recoils, then falls and stays down when interrupted', async () => {
  const { rig, visual } = await pose('ysmer');
  const head = () => rig.getObjectByName('Head')!.getWorldPosition(new THREE.Vector3());
  const base = head();
  visual.playHit();
  visual.update(100, idle);
  expect(head().z).toBeLessThan(base.z - 0.12);
  visual.update(370, idle);
  visual.playCast('W');
  visual.update(90, idle);
  visual.update(550, { ...idle, dead: true });
  const fallen = head();
  expect(fallen.y).toBeLessThan(base.y - 1);
  visual.update(700, { ...idle, dead: true });
  expect(head().distanceTo(fallen)).toBeLessThan(0.01);
});
it('grounds the boots through every beat and closes both loops', () =>
  boots('ysmer', undefined, 'Death'));

it('falls on her knees, never into a squat', async () => {
  const { root, rig, template } = await pose('ysmer');
  const mixer = new THREE.AnimationMixer(rig);
  const clip = template.clips.get('Death')!;
  mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1).play().clampWhenFinished = true;
  mixer.setTime(clip.duration);
  root.updateMatrixWorld(true);
  for (const side of ['L', 'R']) {
    const at = (name: string) =>
      rig.getObjectByName(`${side}_${name}`)!.getWorldPosition(new THREE.Vector3());
    expect(at('Calf').y, `${side} knee`).toBeLessThan(0.45);
    expect(at('Foot').z, `${side} foot behind the knee`).toBeLessThan(at('Calf').z - 0.6);
  }
});

it('walks with both arms alive, and plants an upright staff when it stands', async () => {
  const { root, rig, template, anchors } = await pose('ysmer');
  const tall = template.def.height;
  const mixer = new THREE.AnimationMixer(rig);
  const joint = (name: string) => rig.getObjectByName(name)!.getWorldPosition(new THREE.Vector3());
  for (const name of ['Idle', 'Walk']) {
    const clip = template.clips.get(name)!;
    const action = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1).play();
    action.clampWhenFinished = true;
    const reach = { L: [9, -9], R: [9, -9] };
    for (let f = 0; f <= Math.round(clip.duration * 24); f++) {
      mixer.setTime(f / 24);
      root.updateMatrixWorld(true);
      syncPropAnchors(root, anchors);
      root.updateMatrixWorld(true);
      for (const side of ['L', 'R'] as const) {
        const arm = joint(`${side}_Forearm`).sub(joint(`${side}_Upperarm`));
        const out = THREE.MathUtils.radToDeg(Math.atan2(Math.abs(arm.x), -arm.y));
        // An elbow near the ribs, never held out like a wing.
        expect(out, `${name} ${f} ${side}`).toBeLessThan(42);
        const z = joint(`${side}_Hand`).z - joint('Hip').z;
        reach[side][0] = Math.min(reach[side][0]!, z);
        reach[side][1] = Math.max(reach[side][1]!, z);
      }
      const prop = anchors[0]!.prop;
      const shaft = new THREE.Vector3(0, 1, 0).applyQuaternion(
        prop.getWorldQuaternion(new THREE.Quaternion()),
      );
      expect(THREE.MathUtils.radToDeg(shaft.angleTo(new THREE.Vector3(0, 1, 0)))).toBeLessThan(
        name === 'Idle' ? 10 : 16,
      );
      const floor = new THREE.Box3().setFromObject(prop, true).min.y;
      if (name === 'Idle') expect(floor).toBeLessThan(0.06);
    }
    if (name === 'Walk') {
      expect((reach.L[1]! - reach.L[0]!) / tall).toBeGreaterThan(0.15);
      expect((reach.R[1]! - reach.R[0]!) / tall).toBeGreaterThan(0.1);
    }
    action.stop();
  }
});
