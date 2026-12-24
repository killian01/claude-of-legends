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
    // Locate the two bearing edges of each welt in bind space.
    const bearing = (side: string, heel: boolean) => {
      const index = mesh.geometry.getAttribute('skinIndex');
      const candidates = soles.filter(
        (i) => mesh.skeleton.bones[index.getX(i)]!.name === `${side}_Foot`,
      );
      const pos = mesh.geometry.getAttribute('position');
      const cost = (i: number) =>
        Math.abs(pos.getY(i)) + Math.abs(pos.getZ(i) - (heel ? -0.064 : 0.08));
      return candidates.sort((a, b) => cost(a) - cost(b))[0]!;
    };
    const pivots = ['L', 'R'].map((s) => [bearing(s, true), bearing(s, false)]);
    let min = Infinity;
    for (let f = 0; f <= 144; f++) {
      const t = f / 144;
      mixer.setTime(t);
      root.updateMatrixWorld(true);
      for (const i of soles)
        min = Math.min(min, mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).y);
      const phase = f <= 72 ? f : f - 72;
      const heel = phase <= 36;
      const pivot = pivots[f <= 72 ? 0 : 1]![heel ? 0 : 1]!;
      mesh.getVertexPosition(pivot, v).applyMatrix4(mesh.matrixWorld);
      expect(Math.abs(v.y)).toBeLessThan(0.005);
      expect(
        Math.abs(v.z + (walk.speed * phase) / 144 - (heel ? 0.096 : 0.24) * template.scale),
      ).toBeLessThan(0.004);
      const shoe = point('Rod', 0, -0.655);
      const axis = point('GraveGlass').sub(shoe);
      const pitch = THREE.MathUtils.radToDeg(Math.atan2(axis.z, axis.y));
      expect(Math.abs(THREE.MathUtils.radToDeg(Math.atan2(axis.x, axis.y)))).toBeLessThanOrEqual(6);
      expect(Math.abs(pitch)).toBeLessThanOrEqual(15);
      expect(point('R_Fore').x).toBeGreaterThan(point('R_Hand').x);
      expect(shoe.x).toBeLessThan(point('R_Foot').x);
      expect(Math.abs(point('Rod').y - point('Chest').y)).toBeLessThan(0.41);
      if (f === 0) expect(pitch).toBeLessThan(-7);
      if (f === 48) expect(Math.abs(pitch)).toBeLessThan(1.5);
      if (f === 60) expect(pitch).toBeGreaterThan(2);
      if (f <= 60) {
        expect(Math.abs(shoe.z + walk.speed * t - 1.557)).toBeLessThan(0.003);
        expect(Math.abs(shoe.x + 1.0085)).toBeLessThan(0.003);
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
    if (key !== 'W') expect(point('Pelvis').z, key).toBeGreaterThan(hip.z + 0.1);
    expect(point('Pelvis').y, key).toBeLessThan(hip.y - 0.05);
    if (key === 'W') {
      // At the release the lantern already points at the target, the wearer behind it.
      expect(point('GraveGlass').z).toBeGreaterThan(hip.z + 1.5);
      expect(point('Chest').z).toBeGreaterThan(point('Pelvis').z);
    } else {
      expect(point('Head').z, key).toBeGreaterThan(point('Chest').z);
      expect(point('Chest').z, key).toBeGreaterThan(point('Pelvis').z);
    }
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
      expect(shoe.y).toBeGreaterThan(key === 'W' ? 0.75 : 1.6);
    } else if (key === 'Q') {
      // The shoe lands ahead of the lead boot.
      expect(shoe.y).toBeCloseTo(0, 2);
    } else expect(Math.abs(shoe.y)).toBeLessThan(0.002);
    if (key === 'E') {
      visual.update(250, input);
      expect(point('GraveGlass').y).toBeGreaterThan(4.6);
      expect(point('Pelvis').y).toBeLessThan(1.8);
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
    for (const n of [
      'Pelvis',
      'L_Foot',
      'R_Foot',
      'L_Rags',
      'R_Coat',
      'C_Fringe',
      'C_Drape',
      'C_TipCloth',
      'L_Seam',
      'R_CoatBack',
      'L_PleatBack',
      'R_CoatFold',
      'L_RagsEdge',
      'R_RagsInside',
    ])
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
    // Where each knock plants the shoe: the second lands furthest out.
    expect(shoe.z).toBeCloseTo([1.162, 1.571, 1.218][i % 3]!, 2);
    for (let f = 0; f < 21; f++) advance(1000 / 24);
  }
  expect(lifts[0]!).toBeGreaterThan(0.36);
  expect(lifts[1]!).toBeGreaterThan(lifts[0]! + 0.04);
  expect(lifts[2]! / 4.65).toBeCloseTo(0.115, 2);
  expect(lifts[3]).toBeCloseTo(lifts[0]!, 4);
});

it('seats both mixers on the first draw of the instant shot', async () => {
  const { visual, point } = await sabranPose();
  visual.update(300, walk);
  visual.playCast('W');
  visual.update(16, walk);
  visual.releasePose('W');
  expect(point('Pelvis').y).toBeCloseTo(2.119, 3);
  expect(point('GraveGlass').y).toBeCloseTo(3.197, 3);
  expect(point('R_Foot').y).toBeCloseTo(0.276, 3);
});

it('keeps the actual shoe and cage clear between keys in every clip', async () => {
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
    let when = 0;
    let lowest = Infinity;
    const hz = 24 * 24;
    for (let i = 0; i <= Math.ceil(clip.duration * hz); i++) {
      mixer.setTime(i / hz);
      root.updateMatrixWorld(true);
      let floor = Infinity;
      for (let j = 0; j < vertices.count; j++) {
        point.fromBufferAttribute(vertices, j).applyMatrix4(rod.matrixWorld);
        radius = Math.max(radius, Math.hypot(point.x, point.z));
        floor = Math.min(floor, point.y);
      }
      if (floor < lowest) when = i / 24;
      lowest = Math.min(lowest, floor);
      if (clip.name === 'Cast_Q' && i >= 6 * 24) expect(floor, String(i / 24)).toBeLessThan(0.007);
    }
    // A tenth of a millimetre under is the floor itself.
    expect(lowest, clip.name + when).toBeGreaterThan(-0.001);
    if (clip.name === 'Attack') {
      expect(radius).toBeGreaterThan(3);
      // The blow runs the staff out a hand further than the sim's reach, the cage with it.
      expect(radius).toBeLessThan((kit?.base.attackRange ?? 5) * 1.1);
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
      if (i === 14) expect(shoe()).toBeGreaterThan(1.1);
      if (i >= 20 && i <= 25) {
        raised = point('Pelvis').y;
        expect(raised).toBeGreaterThan(low + 0.3);
        expect(point('R_Hand').y).toBeGreaterThan(4.12);
        expect(point('L_Hand').y).toBeLessThan(point('ColdEye').y - 0.42);
        expect(shoe()).toBeGreaterThan(1.58);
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
  'braces R overhead, keeps both fists on the vertical shaft and keeps both soles planted through impact, lite %s',
  async (lite) => {
    const { rig, template, root, visual, point } = await sabranPose(lite);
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
    const palm = seat(8);
    seat(13.2);
    const feet = ['L_Foot', 'R_Foot'].map((n) => rig.getObjectByName(n)!);
    const planted = feet.map((foot) => foot.getWorldPosition(new THREE.Vector3()));
    for (let i = 0; i < clip.duration * 24 * 24; i++) {
      const frame = i / 24;
      const grip = seat(frame);
      if (frame >= 3 && frame <= 25) {
        const direction = hand
          .worldToLocal(rod.localToWorld(new THREE.Vector3(0, 0.2, 0)))
          .sub(grip)
          .normalize();
        expect(grip.clone().sub(palm).cross(direction).length()).toBeLessThan(0.003);
        expect(point('GraveGlass').y - point('Rod', 0, -0.655).y).toBeGreaterThan(4.64);
      }
      if (frame >= 31) {
        const released = rod.worldToLocal(hand.localToWorld(palm.clone()));
        expect(Math.hypot(released.x, released.z)).toBeGreaterThan(0.18);
      }
      for (const j of soles)
        lowest = Math.min(
          lowest,
          mesh.getVertexPosition(j, vertex).applyMatrix4(mesh.matrixWorld).y,
        );
      if (frame >= 13.2 && frame <= 25)
        for (const [j, foot] of feet.entries())
          expect(foot.getWorldPosition(new THREE.Vector3()).distanceTo(planted[j]!)).toBeLessThan(
            0.001,
          );
    }
    expect(lowest).toBeGreaterThan(-0.001);
    visual.dispose();
  },
);

// Read the front projection of an upright carry. Through a deliberate
// sideways swing or an end-on shot, use the angle out of the forward plane.
function sideways(point: Awaited<ReturnType<typeof sabranPose>>['point'], carry = true) {
  const axis = point('GraveGlass')
    .sub(point('Rod', 0, -0.655))
    .normalize();
  if (carry && Math.hypot(axis.x, axis.y) > 0.05)
    return THREE.MathUtils.radToDeg(Math.atan2(Math.abs(axis.x), Math.abs(axis.y)));
  return THREE.MathUtils.radToDeg(Math.asin(Math.abs(axis.x)));
}

it('limits lateral swing on the exported clips, including between the lift and the blow', async () => {
  const { rig, template, point, visual } = await sabranPose();
  const mixer = new THREE.AnimationMixer(rig);
  // Tighter limits for the two-handed blows. Only Death lays the shaft down.
  const arcs = new Map([
    ['Attack', 10],
    ['Cast_R', 2],
    ['Cast_W', 62],
    ['Death', 60],
  ]);
  for (const [name, clip] of template.clips) {
    mixer.stopAllAction();
    const action = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    let peak = 0;
    for (let i = 0; i <= Math.ceil(clip.duration * 144); i++) {
      mixer.setTime(i / 144);
      // Only W's sweep crosses the body. The draw and return are carries.
      if (name === 'Cast_W' && (i <= 2 * 6 || i >= 14 * 6))
        expect(sideways(point)).toBeLessThanOrEqual(6);
      peak = Math.max(peak, sideways(point, !arcs.has(name)));
    }
    expect(peak, name).toBeLessThanOrEqual(arcs.get(name) ?? 6);
  }
  visual.dispose();
});

it.each(['Q', 'W', 'E', 'R', 'knocks'] as const)(
  'keeps the shaft steady through the moving %s fades',
  async (key) => {
    let peak = 0;
    for (let phase = 0; phase < 24; phase++) {
      const { visual, point } = await sabranPose();
      visual.update(1000 + (phase * 1000) / 24, walk);
      // One full stride per knock keeps each of the three variants on this phase.
      for (let n = 0; n < (key === 'knocks' ? 3 : 1); n++) {
        if (key === 'knocks') visual.playKnock();
        else visual.playCast(key);
        for (let i = 1; i <= (key === 'knocks' ? 144 : 288); i++) {
          visual.update(1000 / 144, walk);
          peak = Math.max(peak, sideways(point, key !== 'W'));
        }
      }
      visual.dispose();
    }
    expect(peak).toBeLessThanOrEqual(key === 'W' ? 32 : 6);
  },
);

it.each([false, true])(
  'keeps a load-bearing sole fixed through every split step, lite %s',
  async (lite) => {
    const { rig, template, root, point, visual } = await sabranPose(lite);
    const mesh = rig.getObjectByName('Sexton') as THREE.SkinnedMesh;
    const mixer = new THREE.AnimationMixer(rig);
    const index = mesh.geometry.getAttribute('skinIndex');
    const soles = soleVertices(mesh);
    const feet = ['L_Foot', 'R_Foot'].map((name) => ({
      name,
      ids: soles.filter((i) => mesh.skeleton.bones[index.getX(i)]!.name === name),
    }));
    const v = new THREE.Vector3();
    for (const name of ['Attack', 'Cast_Q', 'Cast_E', 'Cast_W', 'Knock_3', 'Hit', 'Cast_R']) {
      const clip = template.clips.get(name)!;
      mixer.stopAllAction();
      const action = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.play();
      let last: { heel: THREE.Vector3; toe: THREE.Vector3 }[] | undefined;
      for (let i = 0; i <= Math.ceil(clip.duration * 192); i++) {
        mixer.setTime(i / 192);
        root.updateMatrixWorld(true);
        const positions = feet.map(({ name }) => ({ heel: point(name), toe: point(name, 0, 0.1) }));
        const low = feet.map(({ ids }) => {
          let y = Infinity;
          for (const j of ids)
            y = Math.min(y, mesh.getVertexPosition(j, v).applyMatrix4(mesh.matrixWorld).y);
          return y;
        });
        const label = `${name} ${i / 8}`;
        expect(Math.min(...low), label).toBeGreaterThan(0);
        expect(Math.min(...low), label).toBeLessThan(0.006);
        if (last)
          expect(
            positions.some(
              (pos, k) =>
                low[k]! < 0.006 &&
                pos.heel.distanceTo(last![k]!.heel) < 0.004 &&
                pos.toe.distanceTo(last![k]!.toe) < 0.004,
            ),
            label,
          ).toBe(true);
        last = positions;
      }
    }
    visual.dispose();
  },
);
