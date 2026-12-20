import * as T from 'three';
import { expect, it } from 'vitest';
import { attackWindupSeconds } from '../src/sim/combat/auto_attack';
import { VESK } from '../src/sim/content/champions/vesk';
import { FAVOR_MAX_STACKS } from '../src/sim/content/rings';
import { INVENTORY_SLOTS } from '../src/sim/sim';
import { recalcChampion } from '../src/sim/stats';
import { createChampion } from '../src/sim/unit';
import { idle, pose } from './champion_pose';

const camera = new T.PerspectiveCamera(50, 1, 0.1, 500);
camera.position.set(0, 40, 24);
camera.lookAt(0, 0, 0);
camera.updateMatrixWorld();

// Median over eight facings of RMS joint displacement on the screen.
// Compare to armed idle so the draw itself cannot pass for a gesture.
it.each([
  ['A', 5],
  ['Q', 6.9],
  ['W', 6.65],
  ['E', 5],
  ['R', 6],
] as const)('reads %s at match pitch', async (key, min) => {
  const scene = new T.Scene();
  scene.scale.z = -1;
  const { root, rig, template, visual } = await pose('vesk', scene);
  const read = () => {
    scene.updateMatrixWorld(true);
    return ['Hips', 'Head', 'RightArm', 'LeftArm'].map((n) =>
      rig.getObjectByName(n)!.getWorldPosition(new T.Vector3()),
    );
  };
  visual.update(400, { ...idle, windingUp: true });
  const rest = read();
  const timing = template.def.authoredTiming!;
  const seconds =
    key === 'A' ? attackWindupSeconds(VESK.base.attackSpeed) : timing.spellRelease![key]!;
  if (key === 'A') visual.playAttack(seconds);
  else visual.playCast(key);
  for (let i = 0; i < 20; i++) visual.update(50 * seconds, idle);
  const now = read();
  const distances = Array.from({ length: 8 }, (_, i) => {
    const project = (point: T.Vector3) =>
      point
        .clone()
        .applyAxisAngle(root.up, (i * Math.PI) / 4)
        .project(camera)
        .setZ(0)
        .multiplyScalar(450);
    return Math.sqrt(
      now.reduce((sum, p, k) => sum + project(p).distanceToSquared(project(rest[k]!)), 0) /
        now.length,
    );
  }).sort((a, b) => a - b);
  expect((distances[3]! + distances[4]!) / 2).toBeGreaterThan(min);
  visual.dispose();
});

it('draws once and returns smoothly after repeated move and fire orders', async () => {
  const unit = createChampion(1, 0, { x: 0, z: 0 }, VESK);
  unit.items = Array(INVENTORY_SLOTS).fill('skyshear');
  unit.favors = { ...unit.favors, tempo: FAVOR_MAX_STACKS };
  recalcChampion(unit);
  const interval = Math.ceil(60 / unit.stats.attackSpeed);
  const { root, visual, anchors } = await pose('vesk');
  const rifle = anchors[0]!;
  let last: T.Vector3 | undefined,
    peak = 0;
  for (let f = 0; f < 320; f++) {
    const elapsed = f - 12;
    const firing = elapsed >= 0 && elapsed < interval * 3;
    const phase = elapsed % interval;
    if (firing && phase === 0) visual.playAttack(attackWindupSeconds(unit.stats.attackSpeed));
    visual.update(1000 / 60, { ...idle, moving: !firing || phase >= 7, speed: unit.moveSpeed });
    root.updateMatrixWorld(true);
    const muzzle = rifle.prop.localToWorld(rifle.tip!.clone());
    if (last) peak = Math.max(peak, last.distanceTo(muzzle));
    if (firing && phase >= 6)
      expect(new T.Vector3(0, 1, 0).transformDirection(rifle.prop.matrixWorld).z).toBeGreaterThan(
        0.999,
      );
    if (firing) expect(rifle.armed).toBe(true);
    last = muzzle;
  }
  expect(rifle.armed).toBe(false);
  expect(peak).toBeLessThan(1.3);
  visual.dispose();
});

it('returns from a hit after a long idle without skipping the sling', async () => {
  const { root, visual, anchors } = await pose('vesk');
  visual.update(5000, idle);
  visual.playHit();
  const rifle = anchors[0]!;
  let last = rifle.prop.localToWorld(rifle.tip!.clone());
  for (let f = 0; f < 50; f++) {
    visual.update(1000 / 60, idle);
    root.updateMatrixWorld(true);
    const tip = rifle.prop.localToWorld(rifle.tip!.clone());
    expect(last.distanceTo(tip)).toBeLessThan(1.3);
    last = tip;
  }
  expect(rifle.armed).toBe(false);
  visual.dispose();
});

it.each(['Carry', 'Stride'])('keeps the boot above the floor between %s keys', async (name) => {
  const { rig, template } = await pose('vesk');
  const mesh = rig.getObjectByProperty('isSkinnedMesh', true) as T.SkinnedMesh;
  const ids = mesh.geometry.getAttribute('skinIndex');
  const sole = Array.from({ length: ids.count }, (_, i) => i).filter((i) =>
    /Foot|Toe/.test(mesh.skeleton.bones[ids.getX(i)]!.name),
  );
  const mixer = new T.AnimationMixer(rig);
  const clip = template.clips.get(name)!;
  mixer.clipAction(clip).play();
  const point = new T.Vector3();
  let bottom = Infinity;
  for (let i = 0; i < 14 * 16; i++) {
    mixer.setTime((clip.duration * i) / (14 * 16));
    rig.updateMatrixWorld(true);
    let floor = Infinity;
    for (const k of sole)
      floor = Math.min(floor, mesh.getVertexPosition(k, point).applyMatrix4(mesh.matrixWorld).y);
    bottom = Math.min(bottom, floor);
    expect(floor).toBeLessThan(0.01);
  }
  expect(bottom).toBeGreaterThanOrEqual(0);
});
