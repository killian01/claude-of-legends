import * as THREE from 'three';
import { expect, it } from 'vitest';
import {
  instantiateChampion,
  preloadChampion,
  whenChampionTemplateReady,
} from '../src/render/champions/assets';
import { fitCharge, stompPoint, strikePoint } from '../src/render/champions/heavy_melee';
import { ChampionVisual } from '../src/render/champions/visual';
import { attackWindupSeconds } from '../src/sim/combat/auto_attack';
import { TORV } from '../src/sim/content/champions/torv';
import { idle } from './champion_pose';

const { base, abilities } = TORV;
const dash = abilities.Q.spec;
if (dash.kind !== 'dash') throw Error('Horn Charge');
const travel = dash.range / dash.speed!;
const wind = abilities.Q.windup!;
const beats = {
  A: attackWindupSeconds(base.attackSpeed),
  Q: wind + travel,
  W: abilities.W.windup!,
  E: abilities.E.windup!,
  R: 2 / 24,
};
async function stone() {
  preloadChampion('torv', {} as THREE.WebGLRenderer);
  const t = await whenChampionTemplateReady('torv');
  if (!t) throw Error('Torv');
  const { rig, root } = instantiateChampion('torv', t, 0x3377cc, 0, { ring: false });
  const visual = new ChampionVisual(t, root, rig);
  const step = (s: number, moving = false) => {
    visual.update(1000 * s, { ...idle, moving, speed: base.moveSpeed });
    root.updateMatrixWorld(true);
  };
  step(0.18);
  const at = (joint: string) => rig.getObjectByName(joint)!.getWorldPosition(new THREE.Vector3());
  const floor = () => new THREE.Box3().setFromObject(rig, true).min.y;
  const mesh = rig.getObjectByName('BodyPaint') as THREE.SkinnedMesh;
  return { rig, root, mesh, visual, step, at, t, floor };
}

it('keeps the copper wings on the torso and the crown on the head', async () => {
  const { mesh } = await stone();
  const pos = mesh.geometry.attributes.position!;
  const owners = mesh.geometry.attributes.skinIndex!;
  for (let i = 0; i < pos.count; i++) {
    const owner = mesh.skeleton.bones[owners.getX(i)]!.name;
    if (pos.getY(i) > 1.65 && Math.abs(pos.getX(i)) > 1.12 && pos.getZ(i) < -0.45)
      expect(owner).toBe('Torso');
    if (pos.getY(i) > 2.58) expect(owner).toBe('Head');
  }
});
it('maps five different gestures to the simulation beats', async () => {
  const { t } = await stone();
  const names = [t.def.clips.attack, ...Object.values(t.def.spellClips ?? {})];
  expect(new Set(names).size).toBe(5);
  const durations = {
    idle: 2,
    run: 16 / 24,
    attack: 0.75,
    windup: 0.75,
    hit: 8 / 24,
    death: 13 / 24,
  };
  for (const key of Object.keys(durations) as (keyof typeof durations)[]) {
    expect(t.clips.get(t.def.clips[key]!)!.duration).toBeCloseTo(durations[key]);
  }
  expect(t.def.authoredTiming?.attackRelease).toBeCloseTo(beats.A);
  for (const key of ['Q', 'W', 'E', 'R'] as const) {
    expect(t.def.authoredTiming?.spellRelease?.[key]).toBeCloseTo(beats[key]);
    expect(t.clips.get(t.def.spellClips![key]!)!.duration).toBeCloseTo(key === 'Q' ? 1 : 0.75);
  }
});
it('puts a knuckle at the target edge at contact and bounds the sweep', async () => {
  const { visual, step, mesh } = await stone();
  const flash = strikePoint('torv', new THREE.Group())!;
  const reach = base.attackRange + base.radius;
  expect(flash.z).toBeCloseTo(reach);
  const ids = mesh.geometry.attributes.skinIndex!;
  const fist = Array.from({ length: ids.count }, (_, i) => i).filter((i) =>
    /^(LowerArm|Middle|Pinky|Thumb|Index).*R$/.test(mesh.skeleton.bones[ids.getX(i)]!.name),
  );
  const point = new THREE.Vector3();
  visual.playAttack(beats.A);
  let gap = Infinity,
    far = 0;
  for (let f = 1; f <= 42; f++) {
    step(beats.A / 20);
    for (const i of fist) {
      mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
      if (f === 20) gap = Math.min(gap, point.distanceTo(flash));
      far = Math.max(far, Math.hypot(point.x, point.z));
    }
  }
  expect(gap).toBeLessThan(0.05);
  expect(far).toBeLessThan(reach + 0.15);
});
it.each(['A', 'Q', 'W', 'E', 'R'] as const)(
  '%s keeps its weight through movement, a turn and a hit',
  async (key) => {
    for (const moving of [false, true]) {
      const { visual, root, step, at } = await stone();
      const start = at('Body');
      const lead = () => at('Head').z - at('Body').z;
      const rest = lead();
      if (moving) step(0.2, true);
      if (key === 'A') visual.playAttack(beats.A);
      else visual.playCast(key);
      for (let i = 0; i < 12; i++) {
        root.rotation.y = Math.sin((i * Math.PI) / 11) * 1.6;
        if (i === 4) visual.playHit();
        step(beats[key] / 12, moving);
      }
      expect(at('Body').distanceTo(start)).toBeGreaterThan(0.1);
      expect((lead() - rest) * (key === 'W' ? -1 : 1)).toBeGreaterThan(0.1);
      const sign = key === 'W' || key === 'E' ? -1 : 1;
      expect((at('UpperArmR').z - at('UpperArmL').z) * sign).toBeGreaterThan(0.08);
      if (key === 'W') expect(at('Middle1L').x - at('Middle1R').x).toBeGreaterThan(4);
      if (key === 'R') expect(at('Middle1L').y).toBeLessThan(0.75);
      for (let i = 0; i < 70; i++) step(1 / 60);
      expect(at('Body').distanceTo(start)).toBeLessThan(0.1);
    }
  },
);
it.each([1, 0.5])(
  'leans through a charge at %s range and settles after a hit',
  async (fraction) => {
    const { visual, step, at } = await stone();
    const lead = () => at('Head').z - at('Body').z;
    const rest = lead();
    visual.playCast('Q');
    step(wind);
    expect(lead() - rest).toBeGreaterThan(0.35);
    fitCharge(visual, 'torv_Q', dash.range * fraction);
    for (const dt of [(travel * fraction) / 2, (travel * fraction) / 2]) {
      step(dt, true);
      expect(lead() - rest).toBeGreaterThan(0.35);
    }
    step(0.48);
    visual.playHit();
    step(0.105);
    expect(lead() - rest).toBeLessThan(-0.2);
    step(0.45);
    expect(Math.abs(lead() - rest)).toBeLessThan(0.06);
  },
);
it('plants the moving feet, lifts the stamping boot and keeps the fall grounded', async () => {
  const { t, rig, step, visual, at, floor, mesh } = await stone();
  expect(t.def.runSpeed).toBe(base.moveSpeed);
  visual.playCast('E');
  step(0.17);
  expect(at('FootL').y - at('FootR').y).toBeGreaterThan(0.45);
  step(0.13);
  expect(Math.abs(at('FootL').y - at('FootR').y)).toBeLessThan(0.015);
  const dust = stompPoint(new THREE.Group());
  let error = Infinity;
  const point = new THREE.Vector3();
  for (let i = 0; i < mesh.geometry.attributes.position!.count; i++) {
    mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
    error = Math.min(error, point.distanceTo(dust));
  }
  expect(error).toBeLessThan(0.012);
  const mixer = new THREE.AnimationMixer(rig);
  for (const key of ['idle', 'run', 'windup', 'death'] as const) {
    const clip = t.clips.get(t.def.clips[key])!;
    const action = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    const frames = Math.round(clip.duration * 24);
    const joints = ['Body', 'Head', 'Middle1L', 'Middle1R', 'FootL', 'FootR'];
    mixer.setTime(0);
    const start = joints.map(at);
    let mark = new THREE.Vector3();
    for (let i = 0; i <= frames; i++) {
      mixer.setTime(i / 24);
      rig.updateMatrixWorld(true);
      expect(floor()).toBeGreaterThanOrEqual(-0.001);
      expect(floor()).toBeLessThan(0.02);
      if (key === 'run') {
        const k = i % (frames / 2);
        const p = at(i < frames / 2 ? 'FootL' : 'FootR');
        if (k === 0) mark = p.clone();
        p.z += (k * base.moveSpeed) / 24;
        expect(p.distanceTo(mark)).toBeLessThan(0.005);
      }
    }
    if (key !== 'death') {
      mixer.setTime(clip.duration);
      for (const [i, name] of joints.entries())
        expect(at(name).distanceTo(start[i]!)).toBeLessThan(0.001);
    }
    mixer.stopAllAction();
  }
});

// A stone plate has one owner. Cut the plate in bind space, then take
// the area scale of the two axes of the cut through the skin matrix.
// This is exact for every section of a rigid part. A shared vertex or
// a face across a hinge would require cutting the posed triangles again.
it('keeps the limb sections rigid and the soles grounded on every key', async () => {
  const { rig, t, mesh, floor } = await stone();
  const { bones, boneInverses } = mesh.skeleton;
  const planes: { i: number; u: THREE.Vector3; v: THREE.Vector3 }[] = [];
  for (const name of ['BodyPaint', 'Mantle']) {
    const part = rig.getObjectByName(name) as THREE.SkinnedMesh;
    const { skinIndex, skinWeight } = part.geometry.attributes;
    const faces = part.geometry.index!;
    for (let i = 0; i < faces.count; i++) {
      const vertex = faces.getX(i);
      if (
        skinWeight!.getX(vertex) !== 1 ||
        skinIndex!.getX(vertex) !== skinIndex!.getX(faces.getX(i - (i % 3)))
      )
        throw Error(`${name} has a flexible face at ${i}`);
    }
  }
  const bone = (name: string) => bones.findIndex((b) => b.name === name);
  const pivot = (i: number) =>
    new THREE.Vector3().setFromMatrixPosition(boneInverses[i]!.clone().invert());
  const { position, skinIndex } = mesh.geometry.attributes;
  for (const side of ['L', 'R']) {
    for (const [a, b] of [
      ['UpperArm', 'LowerArm'],
      ['LowerArm', 'Middle1'],
      ['UpperLeg', 'LowerLeg'],
      ['LowerLeg', 'Foot'],
    ] as const) {
      const i = bone(a + side);
      const start = pivot(i);
      const axis = pivot(bone(b + side)).sub(start);
      const len = axis.length();
      axis.normalize();
      const u = new THREE.Vector3(0, 0, 1).cross(axis).normalize();
      const v = axis.clone().cross(u);
      const depth: number[] = [];
      for (let j = 0; j < position!.count; j++) {
        const point = new THREE.Vector3()
          .fromBufferAttribute(position!, j)
          .applyMatrix4(mesh.bindMatrix);
        depth.push(point.sub(start).dot(axis) / len);
      }
      const indices = mesh.geometry.index!;
      for (const station of [0.25, 0.5, 0.75]) {
        let crossings = 0;
        for (let j = 0; j < indices.count; j += 3) {
          if (skinIndex!.getX(indices.getX(j)) !== i) continue;
          const values = [0, 1, 2].map((k) => depth[indices.getX(j + k)]!);
          if (Math.min(...values) < station && Math.max(...values) >= station) crossings++;
        }
        expect(crossings, a + side + station).toBeGreaterThan(2);
      }
      planes.push({ i, u, v });
    }
  }
  const mixer = new THREE.AnimationMixer(rig);
  for (const clip of t.clips.values()) {
    const action = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    for (const time of clip.tracks[0]!.times) {
      mixer.setTime(time);
      rig.updateMatrixWorld(true);
      const low = floor();
      expect(low, clip.name).toBeGreaterThanOrEqual(0);
      expect(low, clip.name).toBeLessThan(0.02);
      for (const { i, u, v } of planes) {
        const delta = mesh.bindMatrix
          .clone()
          .multiply(mesh.bindMatrixInverse)
          .multiply(bones[i]!.matrixWorld)
          .multiply(boneInverses[i]!);
        const linear = new THREE.Matrix3().setFromMatrix4(delta);
        const ratio = u.clone().applyMatrix3(linear).cross(v.clone().applyMatrix3(linear)).length();
        expect(ratio, clip.name + bones[i]!.name).toBeCloseTo(1, 4);
      }
    }
    mixer.stopAllAction();
  }
});

it.each([1, 0.75, 0.5, 0.25])(
  'plants five times at %s charge distance without skating',
  async (fraction) => {
    const { at, step, visual, floor } = await stone();
    visual.playCast('Q');
    step(wind);
    fitCharge(visual, 'torv_Q', dash.range * fraction);
    let frame = 0;
    for (const [leg, end] of [
      ['L', 2],
      ['R', 4],
      ['L', 7],
      ['R', 9],
      ['L', 11],
    ] as const) {
      const foot = () =>
        at(`Foot${leg}`).add(new THREE.Vector3(0, 0, (dash.range * fraction * frame) / 11));
      const mark = foot();
      while (frame < end) {
        step((travel * fraction) / 11, true);
        frame++;
        expect(floor()).toBeGreaterThanOrEqual(0);
        expect(foot().distanceTo(mark)).toBeLessThan(0.005);
      }
    }
  },
);
