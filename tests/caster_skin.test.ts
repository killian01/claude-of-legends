import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { expect, it } from 'vitest';
import { BodyRung, skinnedParts } from '../src/render/champions/body_rung';
import { pose } from './champion_pose';

// Carry the same material ring through the bend. Its area vector turns
// with it, so a change of viewing angle cannot look like lost volume.
function ring(mesh: T.SkinnedMesh, from: string, to: string) {
  const { geometry: g, skeleton: s } = mesh;
  const end = (name: string) =>
    new T.Vector3().setFromMatrixPosition(
      s.boneInverses[s.bones.findIndex((b) => b.name === name)]!.clone().invert(),
    );
  const center = end(to),
    axis = center.clone().sub(end(from)).normalize();
  const position = g.getAttribute('position'),
    index = g.getIndex()!;
  const rest = (i: number) => new T.Vector3().fromBufferAttribute(position, i);
  const points: { a: number; b: number; t: number; delta: T.Vector3 }[] = [];
  for (let i = 0; i < index.count; i++) {
    const a = index.getX(i),
      b = index.getX(i % 3 === 2 ? i - 2 : i + 1);
    const p = rest(a).sub(center),
      q = rest(b).sub(center);
    if (p.dot(axis) >= 0 || q.dot(axis) < 0 || p.distanceToSquared(q) === 0) continue;
    const t = p.dot(axis) / (p.dot(axis) - q.dot(axis));
    const delta = p.lerp(q, t);
    if (delta.length() < 0.1) points.push({ a, b, t, delta });
  }
  expect(points.length).toBeGreaterThan(6);
  const u = axis
      .clone()
      .cross(new T.Vector3(0, 0, 1))
      .normalize(),
    v = axis.clone().cross(u);
  const outline = Array.from({ length: 64 }, (_, i) => {
    const direction = u
      .clone()
      .multiplyScalar(Math.cos((i * Math.PI) / 32))
      .addScaledVector(v, Math.sin((i * Math.PI) / 32));
    return points.reduce((p, q) => (p.delta.dot(direction) > q.delta.dot(direction) ? p : q));
  });
  function areaVector(points: T.Vector3[]) {
    const normal = new T.Vector3();
    points.forEach((point, i) => {
      normal.add(new T.Vector3().crossVectors(point, points[(i + 1) % points.length]!));
    });
    return normal;
  }
  const bind = areaVector(outline.map((p) => p.delta)).length();
  const now = (i: number) => mesh.getVertexPosition(i, new T.Vector3());
  return () => {
    // A fold can change which points make up the outside edge.
    const moved = points.map(({ a, b, t }) => now(a).lerp(now(b), t));
    const rim = outline.map((p) => moved[points.indexOf(p)]!);
    const normal = areaVector(rim).normalize();
    const first = rim[0]!.clone().sub(rim[32]!).normalize();
    const second = normal.clone().cross(first).normalize();
    first.crossVectors(second, normal);
    const surface = Array.from({ length: 64 }, (_, i) => {
      const direction = first
        .clone()
        .multiplyScalar(Math.cos((i * Math.PI) / 32))
        .addScaledVector(second, Math.sin((i * Math.PI) / 32));
      return moved.reduce((p, q) => (p.dot(direction) > q.dot(direction) ? p : q));
    });
    return areaVector(surface).length() / bind;
  };
}
for (const id of ['sylra', 'elowen']) {
  it(`${id} keeps the hinge open and preserves hem clearance`, async () => {
    const { rig, template, visual, root } = await pose(id);
    const body = (name: string) => rig.getObjectByName(name) as T.SkinnedMesh;
    const sylra = id === 'sylra';
    const cuts = sylra
      ? ['L', 'R'].flatMap((side) => {
          const arm = body(`Sylra_Arm${side === 'L' ? 'Left' : 'Right'}`);
          return [
            ring(
              body(`Sylra_Leg${side === 'L' ? 'Left' : 'Right'}`),
              `DEF-thigh${side}`,
              `DEF-shin${side}`,
            ),
            ring(arm, `DEF-upper_arm${side}`, `DEF-forearm${side}`),
            ring(arm, `DEF-forearm${side}`, `DEF-hand${side}`),
          ];
        })
      : [ring(body('Elowen_Legs'), 'R_Thigh', 'R_Calf')];
    const mixer = new T.AnimationMixer(rig);
    for (const clip of template.clips.values()) {
      mixer.stopAllAction();
      const action = mixer.clipAction(clip).setLoop(T.LoopOnce, 1).play();
      action.clampWhenFinished = true;
      let minArea = Infinity,
        low = Infinity,
        toe = Infinity;
      for (let f = 0; f <= Math.ceil(clip.duration * 24); f++) {
        mixer.setTime(f / 24);
        root.updateMatrixWorld(true);
        minArea = Math.min(minArea, ...cuts.map((cut) => cut()));
        const skirt = body(sylra ? 'Sylra_Skirt' : 'Elowen_Skirt');
        if (!sylra)
          toe = Math.min(toe, new T.Box3().setFromObject(body('Elowen_Legs'), true).min.y);
        low = Math.min(low, new T.Box3().setFromObject(skirt, true).min.y);
      }
      expect.soft(minArea, clip.name).toBeGreaterThan(0.9);
      if (!sylra) {
        expect.soft(toe, clip.name).toBeGreaterThan(0);
        if (clip.name === 'Levitate') expect(toe).toBeLessThan(0.001);
        if (clip.name === 'Glide') expect(toe).toBeCloseTo(0.4223, 3);
      }
      // The original fallen skirt folds below the plane. Keep this confined to the fall.
      expect.soft(low, clip.name).toBeGreaterThan(sylra && clip.name === 'Death' ? -0.938 : 0);
    }
    visual.dispose();
  }, 30000);
}

it('assigns each sleeve weight once even in importers that replace duplicate joint slots', async () => {
  const { rig, visual } = await pose('sylra');
  for (const name of ['Sylra_ArmLeft', 'Sylra_ArmRight']) {
    const g = (rig.getObjectByName(name) as T.SkinnedMesh).geometry;
    const joints = g.getAttribute('skinIndex'),
      weights = g.getAttribute('skinWeight');
    for (let i = 0; i < joints.count; i++) {
      const owners = new Set<number>();
      for (let slot = 0; slot < 4; slot++) {
        if (!weights.getComponent(i, slot)) continue;
        const joint = joints.getComponent(i, slot);
        if (owners.has(joint)) throw Error(`${name} vertex ${i} repeats joint ${joint}`);
        owners.add(joint);
      }
    }
  }
  visual.dispose();
});

// One limb of the joined light mesh on the live skeleton: the faces whose
// corners all answer first to its bones, so no skirt enters its cut.
function limb(mesh: T.SkinnedMesh, bones: RegExp): T.SkinnedMesh {
  const { geometry: g, skeleton: s } = mesh;
  const joints = g.getAttribute('skinIndex'),
    weights = g.getAttribute('skinWeight'),
    index = g.getIndex()!;
  const owner = (i: number) => {
    const slots = [0, 1, 2, 3].sort(
      (a, b) => weights.getComponent(i, b) - weights.getComponent(i, a),
    );
    return s.bones[joints.getComponent(i, slots[0]!)]!.name;
  };
  const faces: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const face = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (face.every((v) => bones.test(owner(v)))) faces.push(...face);
  }
  const cut = g.clone().setIndex(faces);
  const part = new T.SkinnedMesh(cut, mesh.material);
  mesh.parent!.add(part);
  part.bind(s, mesh.bindMatrix);
  return part;
}

for (const id of ['sylra', 'elowen']) {
  it(`${id} keeps her joints and her ground on the light body`, async () => {
    const { rig, template, visual, root } = await pose(id);
    // The test's loader drops the materials, and with them their name.
    rig.traverse((o) => {
      const mesh = o as T.SkinnedMesh;
      if (mesh.isSkinnedMesh) (mesh.material as T.Material).name = 'Body';
    });
    const [lead, ...rest] = skinnedParts(rig);
    const light = await new GLTFLoader().loadAsync(template.def.lite!);
    const everyPart = [lead!, ...rest].map((m) => {
      const full = new T.SkinnedMesh(m.geometry, m.material);
      m.parent!.add(full);
      full.bind(m.skeleton, m.bindMatrix);
      return full;
    });
    const rung = new BodyRung();
    rung.pair(
      lead!.geometry,
      skinnedParts(light.scene)[0]!.geometry,
      rest.map((m) => m.geometry),
    );
    rung.lite = true;
    expect(rung.apply(lead!)).toBe(1);
    const joints: [string, string, RegExp][] =
      id === 'sylra'
        ? ['L', 'R'].flatMap((side): [string, string, RegExp][] => {
            const leg = RegExp(`DEF-(thigh|shin|foot)${side}`);
            const arm = RegExp(`DEF-(upper_arm|forearm|hand)${side}`);
            return [
              [`DEF-thigh${side}`, `DEF-shin${side}`, leg],
              [`DEF-upper_arm${side}`, `DEF-forearm${side}`, arm],
              [`DEF-forearm${side}`, `DEF-hand${side}`, arm],
            ];
          })
        : [['R_Thigh', 'R_Calf', /R_(Thigh|Calf)/]];
    const cuts = joints.map(([from, to, bones]) => ({
      name: `${from} to ${to}`,
      area: ring(limb(lead!, bones), from, to),
    }));
    const floor = (meshes: T.SkinnedMesh[]) =>
      Math.min(...meshes.map((m) => new T.Box3().setFromObject(m, true).min.y));
    const mixer = new T.AnimationMixer(rig);
    for (const clip of template.clips.values()) {
      mixer.stopAllAction();
      const action = mixer.clipAction(clip).setLoop(T.LoopOnce, 1).play();
      action.clampWhenFinished = true;
      const least = new Map<string, number>();
      let drift = 0;
      let reach = 0;
      const frames = Math.ceil(clip.duration * 24);
      // The idle is slow: a third of its frames shows every pose it takes.
      const step = frames > 120 ? 3 : 1;
      for (let f = 0; f <= frames; f += step) {
        mixer.setTime(f / 24);
        root.updateMatrixWorld(true);
        for (const { name, area } of cuts)
          least.set(name, Math.min(least.get(name) ?? Infinity, area()));
        // No pose passes the bounds she is culled by.
        const sphere = lead!.boundingSphere!;
        const corner = new T.Vector3();
        if (f % 3 === 0)
          for (let i = 0; i < lead!.geometry.getAttribute('position').count; i += 7)
            reach = Math.max(
              reach,
              lead!.getVertexPosition(i, corner).distanceTo(sphere.center) / sphere.radius,
            );
        if (f % 3 === 0) drift = Math.max(drift, Math.abs(floor([lead!]) - floor(everyPart)));
      }
      for (const [name, area] of least)
        expect.soft(area, `${clip.name} ${name}`).toBeGreaterThan(0.9);
      expect.soft(drift, `${clip.name} ground`).toBeLessThan(0.03);
      expect.soft(reach, `${clip.name} bounds`).toBeLessThan(1);
    }
    visual.dispose();
  }, 30000);
}
