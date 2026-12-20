import * as T from 'three';
import { expect, it } from 'vitest';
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
