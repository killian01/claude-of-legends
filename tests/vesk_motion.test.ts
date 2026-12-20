import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { buildSnapshot } from '../server/snapshot';
import { ClientWorld } from '../src/net/client_world';
import { setPropsArmed, syncPropAnchors } from '../src/render/champions/assets';
import { fitCharge, traveling, vaultDuration } from '../src/render/champions/heavy_melee';
import { launchExit, weaponPoint } from '../src/render/champions/launch';
import { SPELL_VFX } from '../src/render/vfx/catalog';
import type { VfxSystem } from '../src/render/vfx/system';
import { attackWindupSeconds } from '../src/sim/combat/auto_attack';
import { VESK } from '../src/sim/content/champions/vesk';
import { Sim } from '../src/sim/sim';
import { boots } from './boot_contact';
import { idle, pose } from './champion_pose';

const { base, abilities } = VESK;
const dash = abilities.E.spec;
if (dash.kind !== 'dash' || !dash.speed) throw Error('Backstep');
const vaultSpeed = dash.speed;
const travel = dash.range / vaultSpeed;
const attack = attackWindupSeconds(base.attackSpeed);
const beats = { A: attack, Q: abilities.Q.windup!, W: 2 / 24, E: travel, R: abilities.R.windup! };
async function gunner() {
  const p = await pose('vesk');
  const joint = (n: string) => p.rig.getObjectByName(n)!.getWorldPosition(new THREE.Vector3());
  const hip = () => joint('Hips');
  const lead = () => joint('Head').z - hip().z;
  const yaw = () => {
    const line = joint('LeftArm').sub(joint('RightArm'));
    return Math.atan2(-line.z, line.x);
  };
  const step = (ms: number, moving = false) => {
    p.visual.update(ms, { ...idle, moving, speed: base.moveSpeed });
    p.root.updateMatrixWorld(true);
  };
  return { ...p, joint, hip, lead, yaw, step };
}

it('separates the sling, stride, aim and trigger clocks', async () => {
  const { template: t } = await gunner();
  expect(t.def.runSpeed).toBe(base.moveSpeed);
  expect(t.def.authoredTiming?.attackRelease).toBeCloseTo(attack);
  expect(t.def.armedRun).toBe('Stride');
  for (const [key, seconds] of Object.entries({
    Idle: 2,
    Aim: 32 / 24,
    Stride: 14 / 24,
    Carry: 14 / 24,
    Hit: 9 / 24,
    Death: 13 / 24,
    Attack: attack + 8 / 24,
    Cast_Q: beats.Q + 11 / 24,
    Cast_W: 15 / 24,
    Cast_E: travel + 9 / 24,
    Cast_R: beats.R + 16 / 24,
  })) {
    expect(t.clips.get(key)?.duration, key).toBeCloseTo(seconds, 5);
  }
  for (const key of ['Q', 'W', 'E', 'R'] as const) {
    expect(t.def.spellClips?.[key]).toBe(`Cast_${key}`);
    expect(t.def.authoredTiming?.spellRelease?.[key]).toBeCloseTo(beats[key]);
  }
});

it.each(['A', 'Q', 'W', 'R'] as const)(
  'sets the weight and sight on %s through a turn and hit',
  async (key) => {
    for (const moving of [false, true]) {
      const { hip, lead, yaw, visual, root, step, joint, template } = await gunner();
      const rest = hip(),
        angle = yaw(),
        lean = lead();
      if (moving) step(170, true);
      if (key === 'A') visual.playAttack(attack);
      else visual.playCast(key);
      for (let i = 0; i < 8; i++) {
        root.rotation.y = (7 - i) * 0.32;
        if (i === 3) visual.playHit();
        step((1000 * beats[key]) / 8, moving);
      }
      const delta = hip().sub(rest);
      expect(delta.length()).toBeGreaterThan(0.065);
      if (key !== 'A' || !moving)
        expect(key === 'R' ? -delta.x : key === 'W' ? delta.x : delta.z).toBeGreaterThan(0.075);
      expect(lead() - lean).toBeGreaterThan(0.045);
      expect((yaw() - angle) * (key === 'W' ? 1 : -1)).toBeGreaterThan(0.065);
      if (key !== 'W') {
        const exit = launchExit(root, visual, `vesk_${key}`)!;
        if (!moving) {
          const estimate = template.def.launches?.[key]?.estimate ?? template.def.muzzle!;
          expect(
            exit.distanceTo(new THREE.Vector3(estimate.side, estimate.y, estimate.forward)),
          ).toBeLessThan(0.01);
        }
        expect(exit.z - joint('RightHand').z).toBeCloseTo(2.98, 2);
        expect(exit.y - joint('RightHand').y).toBeCloseTo(0.126, 2);
      }
      for (let i = 0; i < 95; i++) step(16);
      expect(hip().distanceTo(rest)).toBeLessThan(0.055);
    }
  },
);

it.each([1, 0.75, 0.5, 0.25])('tucks into a vault and plants at %s travel', async (fraction) => {
  const { hip, lead, visual, step, root, joint } = await gunner();
  const rest = hip(),
    lean = lead();
  step(165, true);
  visual.playCast('E');
  fitCharge(visual, 'vesk_E', fraction * dash.range);
  for (let f = 1; f <= 12; f++) {
    if (f === 3) visual.playHit();
    root.rotation.y = f <= 6 ? 1 - f / 6 : 0;
    step((travel * 1000 * fraction) / 12, true);
    if (f === 1) {
      const along = new THREE.Vector3(0, 0, 1).applyQuaternion(root.quaternion);
      expect(joint('Head').sub(hip()).dot(along) - lean).toBeGreaterThan(0.045);
    }
    if (f === 6) {
      expect(hip().y - rest.y).toBeGreaterThan(0.19);
      expect(lead() - lean).toBeGreaterThan(0.14);
    }
  }
  expect(hip().y - rest.y).toBeLessThan(-0.15);
  expect(lead() - lean).toBeGreaterThan(0.09);
  for (let i = 0; i < 55; i++) step(16);
  expect(hip().distanceTo(rest)).toBeLessThan(0.055);
});

it('takes a blocked landing immediately', async () => {
  const { visual, step, hip } = await gunner();
  visual.playCast('E', travel);
  step(90, true);
  visual.update(16, { ...idle, travelEnded: true });
  expect(hip().y).toBeLessThan(0.87);
});

it('holds the stock, sight and fore-end through every armed clip', async () => {
  const { root, rig, template, anchors, joint } = await gunner();
  const mixer = new THREE.AnimationMixer(rig);
  const prop = anchors[0]!.prop;
  const axis = new THREE.Vector3(0, 1, 0);
  setPropsArmed(anchors, true);
  for (const clip of template.clips.values()) {
    if (clip.name === 'Idle' || clip.name === 'Carry') continue;
    const action = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1).play();
    action.clampWhenFinished = true;
    for (const t of clip.tracks[0]!.times) {
      mixer.setTime(t);
      root.updateMatrixWorld(true);
      syncPropAnchors(root, anchors);
      root.updateMatrixWorld(true);
      expect(axis.clone().transformDirection(prop.matrixWorld).z).toBeGreaterThan(0.999);
      const point = (x: number, y: number) => prop.localToWorld(new THREE.Vector3(x, y, 0));
      const eye = joint('Head').add(new THREE.Vector3(-0.175, 0.135, 0.29));
      const scope = point(0.305, -0.72);
      expect(Math.hypot(scope.x - eye.x, scope.y - eye.y), clip.name).toBeLessThan(0.06);
      const shoulder = joint('RightArm');
      const stock = point(0.11, -1.34);
      expect(Math.hypot(stock.x - shoulder.x, stock.y - shoulder.y), clip.name).toBeLessThan(0.17);
      expect(Math.abs(stock.z - shoulder.z)).toBeLessThan(0.25);
      const support = joint('LeftHand').sub(joint('RightHand'));
      expect(support.z).toBeGreaterThan(0.24);
      expect(support.y).toBeLessThan(-0.04);
      expect(support.x).toBeLessThan(0.225);
      expect(new THREE.Box3().setFromObject(prop, true).min.y).toBeGreaterThan(0);
    }
    action.stop();
  }
});

it.each(['Carry', 'Stride'])('plants both boots through %s at base pace', async (name) => {
  const { template, rig, joint } = await gunner();
  const mixer = new THREE.AnimationMixer(rig);
  const action = mixer.clipAction(template.clips.get(name)!).setLoop(THREE.LoopOnce, 1).play();
  action.clampWhenFinished = true;
  for (const [side, start] of [
    ['Right', 0],
    ['Left', 7],
  ] as const) {
    mixer.setTime(start / 24);
    const toe = () => joint(`${side}ToeBase`);
    const planted = toe();
    for (let i = 1; i <= 7; i++) {
      mixer.setTime((start + i) / 24);
      const boot = toe();
      boot.z += (i * base.moveSpeed) / 24;
      expect(boot.distanceTo(planted)).toBeLessThan(0.005);
    }
  }
});

it('charges at the moving bore without firing early', async () => {
  const { visual, step, root } = await gunner();
  visual.playCast('R');
  step(240);
  const point = weaponPoint(root, visual)!;
  const glowFlash = vi.fn();
  const fx = {
    glowFlash,
    groundAt: () => 0,
    particles: { spawn: vi.fn() },
  } as unknown as VfxSystem;
  const shot = SPELL_VFX.vesk_R!;
  expect(shot.chargeAtMuzzle).toBe(true);
  shot.windupTick!(fx, 0, 0, 0.4, shot.projectilePalette!, 16, point);
  expect(glowFlash.mock.calls[0]!.slice(0, 3)).toEqual(point.toArray());
  step(360);
  expect(weaponPoint(root, visual)!.distanceTo(point)).toBeGreaterThan(0.12);
});

it('matches the armed gait on the first frame and keeps walking through the shot', async () => {
  const { visual, step, joint } = await gunner();
  step(180, true);
  visual.playAttack(attack);
  const boot = () => joint('LeftToeBase').z - joint('RightToeBase').z;
  const distance = boot();
  for (let i = 0; i < 20; i++) {
    step(16, true);
    const gap = joint('LeftHand').sub(joint('RightHand'));
    expect(gap.x).toBeLessThan(0.23);
    expect(gap.z).toBeGreaterThan(0.23);
  }
  expect(Math.abs(boot() - distance)).toBeGreaterThan(0.35);
});

it('catches a hit, then keeps the gun and body clear during an interrupted fall', async () => {
  const { lead, visual, step, anchors, joint, root } = await gunner();
  const rest = lead(),
    head = joint('Head').y;
  visual.playHit();
  step(80);
  expect(lead()).toBeLessThan(rest - 0.04);
  visual.playCast('R');
  step(225);
  for (let i = 0; i < 36; i++) {
    visual.update(16, { ...idle, dead: true });
    root.updateMatrixWorld(true);
    expect(new THREE.Box3().setFromObject(anchors[0]!.prop, true).min.y).toBeGreaterThan(0);
  }
  expect(joint('Head').y).toBeLessThan(head - 0.57);
});
it('grounds the boots and closes both travel loops', () => boots('vesk', 'Cast_E'));

it('keeps the knee blend out of the shins when the boots tuck', async () => {
  const { rig, template } = await gunner();
  const mixer = new THREE.AnimationMixer(rig);
  const mesh = rig.getObjectByProperty('isSkinnedMesh', true) as THREE.SkinnedMesh;
  const { bones, boneInverses } = mesh.skeleton;
  const geo = mesh.geometry;
  const skin = geo.getAttribute('skinIndex'),
    weights = geo.getAttribute('skinWeight');
  mixer
    .clipAction(template.clips.get(template.def.spellClips?.E ?? template.def.clips.cast)!)
    .play();
  mixer.setTime(travel / 2);
  rig.updateMatrixWorld(true);
  for (const side of ['Left', 'Right']) {
    const leg = bones.findIndex((b) => b.name === `${side}Leg`);
    const ankle = bones.findIndex((b) => b.name === `${side}Foot`);
    const joint = (i: number, rest: boolean) =>
      new THREE.Vector3()
        .setFromMatrixPosition(rest ? boneInverses[i]!.clone().invert() : bones[i]!.matrixWorld)
        .applyMatrix4(rest ? mesh.bindMatrix.clone().invert() : mesh.bindMatrixInverse);
    const a = joint(leg, true),
      b = joint(ankle, true),
      axis = b.clone().sub(a);
    const bind = new THREE.Line3(a, b);
    const posed = new THREE.Line3(joint(leg, false), joint(ankle, false));
    const radius = (link: THREE.Line3, p: THREE.Vector3) =>
      p.distanceTo(link.closestPointToPoint(p, false, new THREE.Vector3()));
    let points = 0;
    for (let i = 0; i < skin.count; i++) {
      let own = 0;
      for (let j = 0; j < 4; j++)
        if (skin.getComponent(i, j) === leg) own += weights.getComponent(i, j);
      if (own < 0.6) continue;
      const p = new THREE.Vector3().fromBufferAttribute(geo.getAttribute('position'), i);
      const t = p.clone().sub(a).dot(axis) / axis.lengthSq();
      if (t < 0.23 || t > 0.71) continue;
      expect(own).toBeGreaterThan(0.99);
      const rest = radius(bind, p);
      const live = radius(posed, mesh.applyBoneTransform(i, p));
      expect(live).toBeGreaterThan(rest * 0.94);
      points++;
    }
    expect(points).toBeGreaterThan(20);
  }
});

it('carries the vault through visible snapshots until the landing', async () => {
  const sim = new Sim(43);
  const u = sim.addChampion(0, { x: 75, z: 75 }, 'vesk');
  u.abilityRanks.E = 1;
  const client = new ClientWorld(() => undefined, sim.map);
  const known = new Set<number>();
  const { visual, hip } = await gunner();
  const start = hip().y;
  const snap = () => {
    const frame = buildSnapshot(sim, 0, u.id, known, []);
    if (frame.t !== 'snap') throw Error('missing snapshot');
    client.applyServer(frame);
    return client.units.get(u.id)!;
  };
  expect(snap().trail).toBeUndefined();
  expect(sim.castAbility(u.id, 'E', { x: 78, z: 75 })).toBe(true);
  visual.playCast('E');
  for (let i = 1; i <= 4; i++) {
    sim.tick();
    const mirror = snap();
    expect(mirror.activeDash).toBeNull();
    expect(mirror.trail).toBe(i < 4 ? 'vesk_E' : undefined);
    visual.update(50, { ...idle, moving: true, travelEnded: !traveling(mirror) });
    if (i === 2) expect(hip().y - start).toBeGreaterThan(0.19);
  }
  expect(hip().y - start).toBeLessThan(-0.15);
});

it('fits a complete vault between snapshots to the visible step', async () => {
  const sim = new Sim(47);
  const u = sim.addChampion(0, { x: 75, z: 75 }, 'vesk');
  u.abilityRanks.E = 1;
  const prev = { ...u.pos };
  expect(sim.castAbility(u.id, 'E', { x: 75.75, z: 75 })).toBe(true);
  sim.tick();
  expect(traveling(u)).toBe(false);
  const { visual, hip } = await gunner();
  const start = hip().y;
  const duration = vaultDuration(u, vaultSpeed, { prev, curr: u.pos });
  expect(duration).toBeCloseTo(travel / 4);
  visual.playCast('E', duration);
  for (let i = 1; i <= 4; i++) {
    visual.update((travel * 1000) / 16, { ...idle, moving: true, travelEnded: true });
    if (i === 2) expect(hip().y - start).toBeGreaterThan(0.19);
  }
  expect(hip().y - start).toBeLessThan(-0.15);
});
