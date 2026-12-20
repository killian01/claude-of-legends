import * as THREE from 'three';
import { expect, it } from 'vitest';
import {
  fitCharge,
  heavyCastYaw,
  strikePoint,
  wallContact,
} from '../src/render/champions/heavy_melee';
import { attackWindupSeconds } from '../src/sim/combat/auto_attack';
import { KORRATH } from '../src/sim/content/champions/korrath';
import { createChampion } from '../src/sim/unit';
import type { IWorld } from '../src/world_api';
import { idle, pose } from './champion_pose';

const { base, abilities } = KORRATH;
const windup = attackWindupSeconds(base.attackSpeed);
const range = base.radius + base.attackRange;
const dash = abilities.R.spec;
if (dash.kind !== 'dash') throw Error('Earthbreak');
const landing = abilities.R.windup! + dash.range / dash.speed!;
const beats = { A: windup, Q: abilities.Q.windup!, W: 2 / 24, E: 2 / 24, R: landing };
async function knight() {
  const { visual, rig, root, anchors, template } = await pose('korrath');
  const joint = (name: string) => rig.getObjectByName(name)!.getWorldPosition(new THREE.Vector3());
  const attack = (key: keyof typeof beats) =>
    key === 'A' ? visual.playAttack(windup) : visual.playCast(key);
  function step(seconds: number, moving = false) {
    visual.update(1000 * seconds, { ...idle, moving, speed: base.moveSpeed });
    root.updateMatrixWorld(true);
  }
  const maul = () => new THREE.Box3().setFromObject(anchors[0]!.prop, true);
  return { visual, rig, root, anchors, template, joint, attack, step, maul };
}
it('has a separate action on every beat of the kit', async () => {
  const { template: t } = await knight();
  const { clips, spellClips, authoredTiming } = t.def;
  const durations = {
    idle: 2,
    run: 1,
    attack: 21 / 24,
    windup: 18 / 24,
    hit: 8 / 24,
    death: 13 / 24,
  };
  for (const key of Object.keys(durations) as (keyof typeof durations)[]) {
    expect(t.clips.get(clips[key]!)!.duration).toBeCloseTo(durations[key]);
  }
  const totals = { Q: 18, W: 15, E: 18, R: 33 };
  expect(authoredTiming?.attackRelease).toBe(windup);
  const names = [
    clips.attack,
    ...Object.values(spellClips ?? {}),
    clips.hit,
    clips.death,
    clips.idle,
    clips.run,
    clips.windup,
  ];
  expect(new Set(names).size).toBe(10);
  for (const key of ['Q', 'W', 'E', 'R'] as const) {
    expect(authoredTiming?.spellRelease?.[key]).toBeCloseTo(beats[key]);
    expect(t.clips.get(spellClips![key]!)!.duration).toBeCloseTo(totals[key] / 24);
  }
});
it('hits at the edge on the windup and keeps the entire maul inside the swing', async () => {
  const { attack, step, maul, anchors } = await knight();
  const flash = strikePoint('korrath', new THREE.Group())!;
  expect(flash.z).toBeCloseTo(range);
  attack('A');
  let far = 0,
    contact = Infinity;
  const p = new THREE.Vector3();
  for (let i = 1; i <= 50; i++) {
    step(windup / 20);
    if (i === 20) expect(maul().max.z).toBeCloseTo(range, 1);
    anchors[0]!.prop.traverse((o) => {
      if (o instanceof THREE.Mesh)
        for (let j = 0; j < o.geometry.attributes.position.count; j++) {
          o.getVertexPosition(j, p).applyMatrix4(o.matrixWorld);
          if (i === 20) contact = Math.min(contact, p.distanceTo(flash));
          far = Math.max(far, Math.hypot(p.x, p.z));
        }
    });
  }
  expect(contact).toBeLessThan(0.02);
  expect(far).toBeLessThan(range + 0.1);
});
it.each(Object.keys(beats) as (keyof typeof beats)[])(
  '%s transfers weight through a hit, a turn and a move order',
  async (key) => {
    for (const moving of [false, true]) {
      const { joint, root, visual, step, attack, maul } = await knight();
      const start = joint('Hips'),
        lead = joint('Head').sub(start).z;
      if (moving) step(0.22, true);
      attack(key);
      for (let i = 0; i < 12; i++) {
        if (i === 4) visual.playHit();
        root.rotation.y = i * 0.2;
        step(beats[key] / 12, moving);
      }
      root.rotation.y = 0;
      root.updateMatrixWorld(true);
      const h = joint('Hips');
      const shoulder = joint('LeftArm').sub(joint('RightArm'));
      const sign = key === 'Q' || key === 'W' ? -1 : 1;
      expect(-sign * shoulder.z).toBeGreaterThan(0.18);
      expect(h.distanceTo(start)).toBeGreaterThan(0.1);
      expect(joint('Head').sub(h).z - lead).toBeGreaterThan(0.1);
      if (key === 'Q') expect(joint('LeftHand').z).toBeGreaterThan(1.3);
      if (key === 'W' || key === 'E') expect(maul().min.y).toBeCloseTo(0, 1);
      if (key === 'R') expect(h.y).toBeLessThan(start.y - 0.35);
      for (let i = 0; i < 80; i++) step(1 / 60);
      expect(joint('Hips').distanceTo(start)).toBeLessThan(0.12);
    }
  },
);
it('grounds the stance, carries the leap and reacts to a hit', async () => {
  const { rig, visual, step, joint } = await knight();
  const head = joint('Head');
  const floor = () => new THREE.Box3().setFromObject(rig, true).min.y;
  expect(Math.abs(floor())).toBeLessThan(0.015);
  visual.playHit();
  step(0.105);
  expect(joint('Head').z).toBeLessThan(head.z - 0.2);
  step(0.36);
  visual.playCast('R');
  step(0.4);
  step(0.25, true);
  expect(floor()).toBeGreaterThan(0.55);
  step(0.25, true);
  expect(Math.abs(floor())).toBeLessThan(0.02);
});

it('plants both soles for half a cycle and closes the loops', async () => {
  const { rig, joint, template: t } = await knight();
  const mixer = new THREE.AnimationMixer(rig);
  for (const key of ['idle', 'windup', 'run'] as const) {
    const clip = t.clips.get(t.def.clips[key])!;
    const action = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    mixer.setTime(0);
    const bones = ['Hips', 'Head', 'LeftHand', 'RightHand', 'LeftFoot', 'RightFoot'];
    const start = bones.map(joint);
    if (key === 'run') {
      expect(clip.duration).toBe(1);
      for (const [side, offset] of [
        ['Left', 0],
        ['Right', 12],
      ] as const) {
        mixer.setTime(offset / 24);
        const plants = ['Foot', 'ToeBase'].map((name) => joint(side + name));
        for (let i = 0; i <= 12; i++) {
          mixer.setTime((offset + i) / 24);
          for (const [j, end] of ['Foot', 'ToeBase'].entries()) {
            const at = joint(side + end);
            at.z += (i * base.moveSpeed) / 24;
            expect(at.distanceTo(plants[j]!)).toBeLessThan(0.002);
          }
          const floor = new THREE.Box3().setFromObject(rig, true).min.y;
          expect(floor).toBeGreaterThanOrEqual(0);
          expect(floor).toBeLessThan(0.01);
        }
      }
    }
    mixer.setTime(clip.duration);
    for (const [i, name] of bones.entries())
      expect(joint(name).distanceTo(start[i]!)).toBeLessThan(0.001);
    mixer.stopAllAction();
  }
});

it('compresses only the flight for a half-range Earthbreak', async () => {
  const { joint, step, visual, rig } = await knight();
  const lead = () => joint('Head').z - joint('Hips').z;
  const rest = lead();
  visual.playCast('R');
  step(abilities.R.windup!);
  expect(lead()).toBeGreaterThan(rest + 0.1);
  fitCharge(visual, 'korrath_R', 3.5);
  step(0.125, true);
  expect(lead()).toBeGreaterThan(rest + 0.2);
  expect(new THREE.Box3().setFromObject(rig, true).min.y).toBeGreaterThan(0.8);
  step(0.125, true);
  expect(joint('Hips').y).toBeLessThan(2);
  expect(lead()).toBeGreaterThan(rest + 0.2);
  step(0.04);
  expect(joint('Hips').y).toBeLessThan(2);
});

it.each([1, -1])('places wall dust under the maul at scene scale %i', async (mirror) => {
  const caster = createChampion(5, 0, { x: 1, z: 1 }, KORRATH);
  const walls = new Map([[1, { sourceId: 5, a: { x: 6, z: -1 }, b: { x: 6, z: 3 } }]]);
  const projectiles = new Map([[2, { sourceId: 5, vfx: 'korrath_E', pos: { x: 1, z: -1 } }]]);
  const world = { walls, projectiles } as unknown as IWorld;
  expect(heavyCastYaw(world, caster, 'W')).toBeCloseTo(Math.PI / 2);
  expect(heavyCastYaw(world, caster, 'E')).toBeCloseTo(Math.PI);
  const { root, attack, step, anchors } = await knight();
  const scene = new THREE.Scene();
  scene.scale.z = mirror;
  scene.add(root);
  scene.updateMatrixWorld(true);
  anchors[0]!.restInv = null;
  step(0.18);
  const yaw = 1.2;
  root.rotation.y = yaw;
  attack('W');
  step(beats.W);
  const lowest = new THREE.Vector3(0, Infinity, 0);
  const point = new THREE.Vector3();
  anchors[0]!.prop.traverse((o) => {
    if (o instanceof THREE.Mesh)
      for (let i = 0; i < o.geometry.attributes.position.count; i++) {
        o.getVertexPosition(i, point).applyMatrix4(o.matrixWorld);
        if (point.y < lowest.y) lowest.copy(point);
      }
  });
  const hit = wallContact(0, 0, Math.sin(yaw), Math.cos(yaw));
  expect(Math.hypot(hit.x - lowest.x, hit.z - mirror * lowest.z)).toBeLessThan(0.02);
});

it('settles the maul beside the folded armor at the end of the fall', async () => {
  const { root, visual, maul, joint } = await knight();
  for (let i = 0; i < 36; i++) {
    visual.update(1000 / 60, { ...idle, dead: true });
    root.updateMatrixWorld(true);
    expect(maul().min.y).toBeGreaterThanOrEqual(0);
  }
  expect(joint('Hips').y).toBeLessThan(1);
  expect(joint('Head').y).toBeLessThan(2);
  expect(maul().min.y).toBeLessThan(0.015);
});
