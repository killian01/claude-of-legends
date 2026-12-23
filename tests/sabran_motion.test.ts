import * as THREE from 'three';
import { expect, it } from 'vitest';
import { plateScale } from '../src/render/champion_plate';
import { SABRAN_VISUAL as def } from '../src/render/champions/sabran';
import { attackWindupSeconds } from '../src/sim/combat/auto_attack';
import { championDef } from '../src/sim/content/champions';
import { sabranPose } from './sabran_pose';

const kit = championDef('sabran');
const walk = { moving: true, dead: false, windingUp: false, speed: kit?.base.moveSpeed ?? 3.65 };
const timing = def.authoredTiming!;
const wind = attackWindupSeconds(kit?.base.attackSpeed ?? 0.62);
it('names all twelve gestures and their contacts', async () => {
  const { template } = await sabranPose();
  const frames = {
    Idle: 72,
    Walk: 24,
    Attack: 22,
    Knock: 16,
    Knock_2: 16,
    Knock_3: 16,
    Cast_Q: 20,
    Cast_W: 18,
    Cast_E: 24,
    Cast_R: 0.55 * 24 + 28,
    Hit: 10,
    Death: 32,
  };
  expect(template.clips.size).toBe(12);
  for (const [name, n] of Object.entries(frames))
    expect(template.clips.get(name)?.duration).toBeCloseTo(n / 24, 5);
  expect(Object.values(def.spellClips!)).toEqual(['Cast_Q', 'Cast_W', 'Cast_E', 'Cast_R']);
  expect(timing.attackRelease).toBe(8 / 24);
  expect(timing.knockRelease).toBe(2 / 24);
  expect(timing.spellRelease).toEqual({
    Q: kit?.abilities.Q.windup ?? 0.25,
    W: 2 / 24,
    E: 2 / 24,
    R: 0.55,
  });
  expect(timing.castFade?.R).toBeUndefined();
  expect(def.runSpeed).toBe(walk.speed);
  expect(wind).toBe(0.35);
});

function soleVertices(mesh: THREE.SkinnedMesh) {
  const index = mesh.geometry.getAttribute('skinIndex');
  const soles = Array.from({ length: index.count }, (_, i) => i).filter((i) =>
    mesh.skeleton.bones[index.getX(i)]!.name.endsWith('_Foot'),
  );
  expect(soles.length).toBeGreaterThan(100);
  return soles;
}

it.each([false, true])(
  'plants each sole and carries the shoe at ground speed, lite %s',
  async (lite) => {
    const { rig, template, point, root } = await sabranPose(lite);
    const mesh = rig.getObjectByName('Sexton') as THREE.SkinnedMesh;
    const soles = soleVertices(mesh);
    const mixer = new THREE.AnimationMixer(rig);
    const action = mixer.clipAction(template.clips.get('Walk')!).setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    const v = new THREE.Vector3();
    let min = Infinity;
    for (let f = 0; f <= 144; f++) {
      const t = f / 144;
      mixer.setTime(t);
      root.updateMatrixWorld(true);
      for (const i of soles)
        min = Math.min(min, mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).y);
      const foot = point(t < 0.5 ? 'L_Foot' : 'R_Foot');
      expect(foot.y).toBeCloseTo(0.279, 2);
      expect(foot.z + walk.speed * (t < 0.5 ? t : t - 0.5)).toBeCloseTo(0.768, 2);
      if (f <= 42) {
        const shoe = point('Rod', 0, -0.655);
        expect(Math.abs(shoe.z + walk.speed * t - 1.757)).toBeLessThan(0.009);
        expect(Math.abs(shoe.y)).toBeLessThan(0.005);
      }
    }
    expect(min).toBeGreaterThan(0);
    expect(min).toBeLessThan(0.003);
  },
);

it.each([false, true])('plants and leans on release, moving %s', async (moving) => {
  for (const key of ['A', 'Q', 'W', 'E', 'R'] as const) {
    const { root, visual, point } = await sabranPose();
    const input = { ...walk, moving };
    visual.update(300, input);
    const hip = point('Pelvis');
    const beat = key === 'A' ? wind : timing.spellRelease![key]!;
    if (key === 'A') visual.playAttack(wind);
    else visual.playCast(key);
    for (let i = 0; i < 20; i++) {
      if (i === 3 && moving) {
        root.rotation.y = 1.9;
        visual.playHit();
      }
      visual.update(beat * 50, input);
    }
    expect(point('Pelvis').z, key).toBeGreaterThan(hip.z + 0.1);
    expect(point('Pelvis').y, key).toBeLessThan(hip.y - 0.05);
    expect(point('Head').z, key).toBeGreaterThan(point('Chest').z);
    expect(point('Chest').z, key).toBeGreaterThan(point('Pelvis').z);
    for (const s of ['L_', 'R_']) expect(point(`${s}Foot`).y).toBeCloseTo(0.274, 2);
    const shoe = point('Rod', 0, -0.655);
    if (key === 'A' || key === 'W') {
      const estimate = key === 'A' ? def.muzzle! : def.launches!.W!.estimate!;
      const exit = new THREE.Vector3();
      expect(visual.muzzleWorld(exit)).toBe(true);
      expect(
        root
          .worldToLocal(exit)
          .distanceTo(new THREE.Vector3(estimate.side, estimate.y, estimate.forward)),
      ).toBeLessThan(0.002);
      expect(shoe.y).toBeGreaterThan(1.6);
    } else expect(Math.abs(shoe.y)).toBeLessThan(0.002);
    if (key === 'E') {
      visual.update(250, input);
      expect(point('GraveGlass').y).toBeLessThan(0);
      visual.update(375, input);
      expect(point('Head').y).toBeGreaterThan(3);
    }
    visual.dispose();
  }
});

it('cycles three different knocks over the same continuing stride', async () => {
  const a = await sabranPose();
  const b = await sabranPose();
  const advance = (dt: number) => {
    for (const actor of [a, b]) actor.visual.update(dt, walk);
    for (const n of ['Pelvis', 'L_Foot', 'R_Foot', 'L_Rags', 'R_Coat'])
      expect(a.point(n).distanceTo(b.point(n)), n).toBeLessThan(0.00001);
  };
  advance(300);
  const lifts = [];
  for (let i = 0; i < 4; i++) {
    a.visual.playKnock();
    advance(1000 / 24);
    lifts.push(a.point('Rod', 0, -0.655).y);
    advance(1000 / 24);
    const shoe = a.point('Rod', 0, -0.655);
    expect(Math.abs(shoe.y)).toBeLessThan(0.003);
    expect(shoe.z).toBeCloseTo(1.47, 2);
    for (let f = 0; f < 21; f++) advance(1000 / 24);
  }
  expect(lifts[0]!).toBeGreaterThan(0.95);
  expect(lifts[1]!).toBeGreaterThan(lifts[0]! + 0.09);
  expect(lifts[2]!).toBeGreaterThan(lifts[1]! + 0.09);
  expect(lifts[3]).toBeCloseTo(lifts[0]!, 4);
});

it('seats both mixers on the first draw of the instant shot', async () => {
  const { visual, point } = await sabranPose();
  visual.update(300, walk);
  visual.playCast('W');
  visual.update(16, walk);
  visual.releasePose('W');
  expect(point('Pelvis').y).toBeCloseTo(2.091, 3);
  expect(point('GraveGlass').y).toBeCloseTo(2.988, 3);
  expect(point('R_Foot').y).toBeCloseTo(0.274, 3);
});

it('keeps the actual shoe and cage clear between keys, except during Hollow Step', async () => {
  const { rig, template, root } = await sabranPose();
  const rod = rig.getObjectByName('SoundingRod') as THREE.Mesh;
  const vertices = rod.geometry.getAttribute('position');
  const mixer = new THREE.AnimationMixer(rig);
  const point = new THREE.Vector3();
  for (const clip of template.clips.values()) {
    mixer.stopAllAction();
    const action = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    let radius = 0;
    let lowest = Infinity;
    for (let i = 0; i <= Math.round(clip.duration * 144); i++) {
      if (clip.name === 'Cast_E' && i > 2 * 6 && i < 17 * 6) continue;
      mixer.setTime(i / 144);
      root.updateMatrixWorld(true);
      for (let j = 0; j < vertices.count; j++) {
        point.fromBufferAttribute(vertices, j).applyMatrix4(rod.matrixWorld);
        radius = Math.max(radius, Math.hypot(point.x, point.z));
        lowest = Math.min(lowest, point.y);
      }
    }
    expect(lowest, clip.name).toBeGreaterThan(0);
    if (clip.name === 'Attack') {
      expect(radius).toBeGreaterThan(3);
      expect(radius).toBeLessThan(kit?.base.attackRange ?? 5);
    }
  }
});

it.each([false, true])(
  'gathers, lifts, holds and plants on the R beat, moving %s',
  async (moving) => {
    const { visual, point } = await sabranPose();
    const input = { ...walk, moving };
    visual.update(300, input);
    visual.playCast('R');
    const shoe = () => point('Rod', 0, -0.655).y;
    let low = 0;
    let raised = 0;
    for (let i = 1; i <= 33; i++) {
      visual.update(1000 / 60, input);
      if (i === 7) {
        low = point('Pelvis').y;
        expect(shoe()).toBeLessThan(0.2);
      }
      if (i === 14) expect(shoe()).toBeGreaterThan(1.5);
      if (i >= 20 && i <= 25) {
        raised = point('Pelvis').y;
        expect(raised).toBeGreaterThan(low + 0.3);
        for (const hand of ['L_Hand', 'R_Hand']) expect(point(hand).y).toBeGreaterThan(4.8);
        expect(shoe()).toBeGreaterThan(4.6);
      }
      if (i === 32) expect(shoe()).toBeGreaterThan(0.05);
    }
    expect(point('Pelvis').y).toBeLessThan(raised - 0.6);
    expect(Math.abs(shoe())).toBeLessThan(0.002);
    visual.dispose();
  },
);

it('starts the casts at rest and lifts straight into the two quick releases', async () => {
  const { rig, template, point } = await sabranPose();
  const mixer = new THREE.AnimationMixer(rig);
  const start = (name: string) => {
    mixer.stopAllAction();
    mixer.clipAction(template.clips.get(name)!).play();
    mixer.setTime(0);
    return ['Pelvis', 'L_Hand', 'R_Hand', 'Rod', 'GraveGlass'].map((node) => point(node));
  };
  const idle = start('Idle');
  for (const name of ['Cast_R', 'Cast_E', 'Cast_W']) {
    for (const [i, p] of start(name).entries())
      expect(p.distanceTo(idle[i]!), name).toBeLessThan(0.001);
    if (name === 'Cast_R') continue;
    let height = 0;
    for (let i = 1; i <= 12; i++) {
      mixer.setTime(i / (12 * 24));
      const shoe = point('Rod', 0, -0.655);
      expect(shoe.y, name).toBeGreaterThan(height);
      expect(Math.abs(shoe.x), name).toBeLessThan(1.1);
      height = shoe.y;
    }
  }
});

it('keeps the cage below the health strip even facing straight away', async () => {
  const { rig, template, root } = await sabranPose();
  const mixer = new THREE.AnimationMixer(rig);
  const rod = rig.getObjectByName('SoundingRod') as THREE.Mesh;
  const vertices = rod.geometry.getAttribute('position');
  const v = new THREE.Vector3();
  // Centered match camera. For each vertex the highest projection over
  // all facings is at the far end of its horizontal circle.
  const d = Math.hypot(40, 24);
  let peak = 0;
  for (const name of ['Idle', 'Walk']) {
    mixer.stopAllAction();
    const clip = template.clips.get(name)!;
    mixer.clipAction(clip).play();
    for (let i = 0; i < Math.round(clip.duration * 144); i++) {
      mixer.setTime(i / 144);
      root.updateMatrixWorld(true);
      for (let j = 0; j < vertices.count; j++) {
        v.fromBufferAttribute(vertices, j).applyMatrix4(rod.matrixWorld);
        const r = Math.hypot(v.x, v.z);
        peak = Math.max(peak, (24 * v.y + 40 * r) / (d * d - 40 * v.y + 24 * r));
      }
    }
  }
  for (const height of [390, 900]) {
    // Main strip bottom is row 34, sprite anchor at 72% of 36.
    const bottom = ((34 - 0.72 * 36) * plateScale(height)) / 24;
    expect(peak).toBeLessThan((24 * def.barY - d * bottom) / (d * d - 40 * def.barY));
  }
});

it.each([false, true])(
  'pins the supporting palm and both soles through R, lite %s',
  async (lite) => {
    const { rig, template, root, visual } = await sabranPose(lite);
    const mesh = rig.getObjectByName('Sexton') as THREE.SkinnedMesh;
    const soles = soleVertices(mesh);
    const vertex = new THREE.Vector3();
    let lowest = Infinity;
    const hand = rig.getObjectByName('L_Hand')!;
    const rod = rig.getObjectByName('Rod')!;
    const mixer = new THREE.AnimationMixer(rig);
    const clip = template.clips.get('Cast_R')!;
    mixer.clipAction(clip).play();
    const seat = (frame: number) => {
      mixer.setTime(frame / 24);
      root.updateMatrixWorld(true);
      return hand.worldToLocal(rod.localToWorld(new THREE.Vector3(0, -0.084, 0)));
    };
    const palm = seat(13.2);
    const feet = ['L_Foot', 'R_Foot'].map((n) => rig.getObjectByName(n)!);
    const planted = feet.map((foot) => foot.getWorldPosition(new THREE.Vector3()));
    for (let i = 0; i < clip.duration * 24 * 24; i++) {
      const frame = i / 24;
      const grip = seat(frame);
      if (frame >= 3 && frame <= 30.2) expect(grip.distanceTo(palm)).toBeLessThan(0.003);
      for (const j of soles)
        lowest = Math.min(
          lowest,
          mesh.getVertexPosition(j, vertex).applyMatrix4(mesh.matrixWorld).y,
        );
      for (const [j, foot] of feet.entries())
        expect(foot.getWorldPosition(new THREE.Vector3()).distanceTo(planted[j]!)).toBeLessThan(
          0.001,
        );
    }
    expect(lowest).toBeGreaterThan(0);
    visual.dispose();
  },
);
