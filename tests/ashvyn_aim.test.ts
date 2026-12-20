import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { PROJECTILE_Y } from '../src/render/muzzle_spawn';
import { Renderer } from '../src/render/renderer';
import { DUEL_SPELLS, DuelMotion } from '../src/render/vfx/duel';
import type { VfxSystem } from '../src/render/vfx/system';
import { ASHVYN } from '../src/sim/content/champions/ashvyn';
import { createChampion } from '../src/sim/unit';
import { idle, pose } from './champion_pose';

it('aims the draw at the visible volley and fires an instant pin down its own line', () => {
  const archer = {
    id: 7,
    kind: 'champion',
    championId: 'ashvyn',
    pos: { x: 3, z: 5 },
    pendingSpell: { key: 'Q', aim: { x: 1, z: 5 } },
  };
  const pin = { vfx: 'ashvyn_E', sourceId: 7, pos: { x: 3, z: 6.3 } };
  const projectiles = new Map([
    [1, pin],
    [2, { ...pin, sourceId: 9, pos: { x: 1, z: 1 } }],
  ]);
  const tracked = { yaw: 0, bowAimUntil: 0, prev: { x: 2.2, z: 5 }, curr: archer.pos };
  const playCast = vi.fn();
  const muzzleWorld = vi.fn();
  const renderer = Object.assign(Object.create(Renderer.prototype), {
    vfx: { sparkBurst: vi.fn(), reducedEffects: true },
    followId: 7,
    viewerTeam: 0,
    tracked: new Map([[7, tracked]]),
    championVisuals: new Map([[7, { playCast, muzzleWorld }]]),
    world: {
      units: new Map([[7, archer]]),
      projectiles,
      championDef: () => ASHVYN,
      isVisible: () => true,
    },
  });
  const cast = (key: 'Q' | 'E' | 'W') =>
    Renderer.prototype.onCombatNotes.call(renderer, {
      golds: [],
      hits: [],
      attacks: [],
      casts: [{ unitId: 7, key }],
    });
  const start = performance.now();
  cast('Q');
  expect(tracked.yaw).toBeCloseTo(-Math.PI / 2);
  expect(tracked.bowAimUntil).toBeGreaterThanOrEqual(start + 250);
  // The projectile appears before the E cast note. The previous Q grip still
  // points left and cannot supply its starting position.
  const spawn = renderer.muzzleOffset(pin);
  expect(muzzleWorld).not.toHaveBeenCalled();
  expect(spawn.x).toBeCloseTo(-0.48);
  expect(spawn.y + PROJECTILE_Y).toBeCloseTo(2.87);
  expect(spawn.z + pin.pos.z).toBeCloseTo(archer.pos.z + 1.71);
  cast('E');
  expect(tracked.yaw).toBeCloseTo(0);
  expect(playCast.mock.calls).toEqual([['Q'], ['E']]);
  projectiles.clear();
  tracked.yaw = 1;
  cast('E');
  expect(tracked.yaw).toBe(1);
  cast('W');
  expect(tracked.yaw).toBeCloseTo(Math.PI / 2);
});

it('stands between Ysmer and Dain and plants the scaled stride', async () => {
  const { rig, template } = await pose('ashvyn');
  const box = new THREE.Box3().setFromObject(rig, true);
  expect(box.max.y - box.min.y).toBeCloseTo(4, 1);
  expect(template.def.barY - box.max.y).toBeGreaterThan(0.65);
  expect(template.def.runSpeed).toBeCloseTo((3.7 * 4) / 2.25, 2);
});

it('fits the hood, raised bow and feet in the cinematic portrait', async () => {
  const { rig, root, template } = await pose('ashvyn');
  const { height: h, portrait } = template.def;
  const mixer = new THREE.AnimationMixer(rig);
  const clip = template.clips.get(template.def.clips.attack)!;
  mixer.clipAction(clip).play();
  mixer.update(clip.duration * portrait!.time!);
  root.rotation.y = portrait!.yaw!;
  root.updateMatrixWorld(true);
  const camera = new THREE.PerspectiveCamera(34, 3 / 4, 0.1, 50);
  camera.position.set(0.1 * h, 0.52 * h, (1.5 * h) / (portrait!.zoom ?? 1));
  camera.lookAt(0, 0.53 * h, 0);
  camera.updateMatrixWorld();
  const bounds = new THREE.Box3();
  const point = new THREE.Vector3();
  root.traverseVisible((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    for (let i = 0; i < node.geometry.attributes.position.count; i++)
      bounds.expandByPoint(
        node.getVertexPosition(i, point).applyMatrix4(node.matrixWorld).project(camera),
      );
  });
  expect(Math.max(-bounds.min.x, bounds.max.x, -bounds.min.y, bounds.max.y)).toBeLessThan(1);
});

it.each([false, true])(
  'shows the moving Hunter clip throughout W, reduced effects %s',
  async (reduced) => {
    const { root, rig, visual, template } = await pose('ashvyn');
    const holder = new THREE.Group();
    holder.add(root);
    const motion = new DuelMotion(holder);
    const fx = { reducedEffects: reduced, particles: { roomForTrails: false } };
    const u = createChampion(7, 0, { x: 0, z: 0 }, ASHVYN);
    const sync = (z: number) =>
      motion.sync(
        { ...u, pos: { x: 0, z }, trail: z ? 'ashvyn_W' : undefined },
        { x: 0, z: Math.max(0, z - 0.32) },
        0,
        fx as VfxSystem,
        true,
      );
    const point = (name: string) =>
      rig.getObjectByName(name)!.getWorldPosition(new THREE.Vector3());
    const lead = () => point('Head').z - point('Pelvis').z;
    const neutral = lead();
    const hips = point('Pelvis');
    const dash = ASHVYN.abilities.W.spec;
    if (dash.kind !== 'dash' || !dash.speed) throw Error('dash');
    expect(Math.abs(template.clips.get('Cast_W')!.duration - dash.range / dash.speed)).toBeLessThan(
      0.02,
    );
    sync(0);
    visual.playCast('W');
    for (let i = 1; i <= 15; i++) {
      visual.update(20, { ...idle, moving: true, speed: dash.speed });
      sync(i * 0.32);
      motion.tick(i * 20, i * 0.02, 1, root);
      let visible = false;
      root.traverseVisible((node) => {
        if (node === rig) visible = true;
      });
      expect(visible).toBe(true);
      if (i === 4) visual.playHit();
      if (i === 8) {
        expect(lead() - neutral).toBeGreaterThan(0.42);
        expect(hips.y - point('Pelvis').y).toBeGreaterThan(0.3);
      }
      if (i === 15) expect(Math.abs(lead() - neutral)).toBeLessThan(0.1);
    }
    motion.clear();
  },
);

it('takes the first drawn shot from the visible bow after the turn and mixer, once', async () => {
  for (const tag of ['ashvyn_E', 'ashvyn_A'])
    for (const state of ['still', 'moving', 'turn'])
      for (const yaw of [0, Math.PI / 2, Math.PI, -0.71]) {
        const { root, rig, visual } = await pose('ashvyn');
        const scene = new THREE.Scene();
        scene.scale.z = -1;
        scene.position.z = 150;
        const holder = new THREE.Group();
        scene.add(holder);
        holder.add(root);
        holder.position.set(3, 0.6, 5);
        const moving = state === 'moving';
        holder.rotation.y = state === 'turn' ? yaw - 1.6 : yaw;
        if (moving) visual.update(260, { ...idle, moving });
        const src = { id: 7, kind: 'champion', championId: 'ashvyn', pos: { x: 3, z: 5 } };
        const pos = { x: 3 + 1.3 * Math.sin(yaw), z: 5 + 1.3 * Math.cos(yaw) };
        const p = { sourceId: 7, vfx: tag, pos };
        const vis = DUEL_SPELLS[tag]!;
        const mesh = vis.projectile!(0.35, vis.projectilePalette!);
        mesh.rotation.y = yaw - Math.PI / 2;
        scene.add(mesh);
        const tracked = { yaw: 0 };
        const renderer = Object.assign(Object.create(Renderer.prototype), {
          scene,
          vfx: { sparkBurst: vi.fn(), reducedEffects: true },
          followId: 7,
          viewerTeam: 0,
          tracked: new Map([[7, tracked]]),
          groundHeight: () => 0.6,
          championVisuals: new Map([[7, visual]]),
          world: {
            units: new Map([[7, src]]),
            championDef: () => ASHVYN,
            isVisible: () => true,
            projectiles: new Map([[1, p]]),
          },
        });
        if (tag === 'ashvyn_A') {
          visual.playAttack(0.21);
          visual.update(194, { ...idle, moving });
        }
        const shot = {
          prev: pos,
          curr: pos,
          tag,
          mesh,
          vis,
          colors: vis.projectilePalette,
          spawnOfs: renderer.muzzleOffset(p),
          bornAt: 10,
        };
        renderer.trackedProjectiles = new Map([[1, shot]]);
        if (tag === 'ashvyn_E')
          renderer.onCombatNotes({
            golds: [],
            hits: [],
            attacks: [],
            casts: [{ unitId: 7, key: 'E' }],
          });
        holder.rotation.y = tag === 'ashvyn_E' ? tracked.yaw : yaw;
        expect(Math.cos(holder.rotation.y - yaw)).toBeCloseTo(1);
        if (moving) holder.position.x -= 0.13;
        visual.update(16, { ...idle, moving });
        renderer.drawProjectiles(26, 1, 16);
        const exit = scene.worldToLocal(
          rig.getObjectByName('BowGrip')!.localToWorld(new THREE.Vector3(0, 0.1, 0.076)),
        );
        expect(mesh.position.distanceTo(exit)).toBeLessThan(0.01);
        // The modeled point extends a little beyond its flight pivot.
        const shaft = mesh as THREE.Mesh;
        shaft.geometry.computeBoundingBox();
        const tip = scene.worldToLocal(
          mesh.localToWorld(new THREE.Vector3(shaft.geometry.boundingBox!.max.x, 0, 0)),
        );
        expect(tip.distanceTo(exit)).toBeLessThan(0.1);
        expect(rig.getObjectByName('Eclipse')!.scale.x).toBeLessThan(0.001);
        const origin = mesh.position.clone();
        renderer.drawProjectiles(42, 1, 16);
        expect(mesh.position.distanceTo(origin)).toBeLessThan(0.01);
        holder.position.x += 4;
        shot.curr = { x: 3 + 2.6 * Math.sin(yaw), z: 5 + 2.6 * Math.cos(yaw) };
        renderer.drawProjectiles(107, 1, 16);
        const flight = new THREE.Vector3(shot.curr.x, 0.6 + PROJECTILE_Y, shot.curr.z);
        const expected = flight
          .clone()
          .addScaledVector(origin.sub(new THREE.Vector3(pos.x, 0.6 + PROJECTILE_Y, pos.z)), 0.5);
        expect(mesh.position.distanceTo(expected)).toBeLessThan(0.01);
        renderer.drawProjectiles(180, 1, 16);
        expect(mesh.position.distanceTo(flight)).toBeLessThan(0.01);
      }
});

it('keeps both soles above ground between Run keys and planted at pace', async () => {
  const { rig, template, root } = await pose('ashvyn');
  const mixer = new THREE.AnimationMixer(rig);
  mixer.clipAction(template.clips.get('Run')!).play();
  const mesh = rig.getObjectByName('Ashvyn') as THREE.SkinnedMesh;
  const point = new THREE.Vector3();
  for (const [side, start] of [
    ['L', 9],
    ['R', -1],
  ] as const) {
    const foot = rig.getObjectByName(`Foot${side}`)!;
    const joint = mesh.skeleton.bones.indexOf(foot as THREE.Bone);
    const ids = mesh.geometry.getAttribute('skinIndex');
    const vertices = Array.from({ length: ids.count }, (_, i) => i).filter(
      (i) => ids.getX(i) === joint,
    );
    expect(vertices.length).toBeGreaterThan(0);
    // Track a fixed point under the boot. The ankle rolls forward over it.
    mixer.setTime((start + 21) / 24);
    root.updateMatrixWorld(true);
    const height = (k: number) => mesh.getVertexPosition(k, point).applyMatrix4(mesh.matrixWorld).y;
    const contact = vertices.reduce((a, b) => (height(a) < height(b) ? a : b));
    const plant: number[] = [];
    let low = Infinity,
      high = -Infinity;
    for (let i = 0; i < 320; i++) {
      const frame = start + i / 16;
      mixer.setTime((frame + 20) / 24);
      root.updateMatrixWorld(true);
      let sole = Infinity;
      for (const k of vertices)
        sole = Math.min(sole, mesh.getVertexPosition(k, point).applyMatrix4(mesh.matrixWorld).y);
      low = Math.min(low, sole);
      if (i <= 32) {
        high = Math.max(high, sole);
        plant.push(
          mesh.getVertexPosition(contact, point).applyMatrix4(mesh.matrixWorld).z +
            ((i / 16) * template.def.runSpeed!) / 24,
        );
      }
    }
    expect.soft(low, side).toBeGreaterThanOrEqual(0);
    expect.soft(high, side).toBeLessThan(0.005);
    expect.soft(Math.max(...plant) - Math.min(...plant), side).toBeLessThan(0.002);
  }
});
