import * as THREE from 'three';
import { expect, it } from 'vitest';
import { pose } from './champion_pose';

// Cut a link's own triangles in mesh space. A plane through the whole
// model would also catch the other half of a folded arm or the breastplate.
function section(mesh: THREE.SkinnedMesh, from: string, to: string, t: number, bind: boolean) {
  const { bones, boneInverses } = mesh.skeleton;
  const geometry = mesh.geometry;
  const indices = geometry.getIndex()!;
  const joints = geometry.getAttribute('skinIndex');
  const weights = geometry.getAttribute('skinWeight');
  const position = geometry.getAttribute('position');
  const joint = (name: string) => {
    const i = bones.findIndex((bone) => bone.name === name);
    const world = bind ? boneInverses[i]!.clone().invert() : bones[i]!.matrixWorld;
    return new THREE.Vector3()
      .setFromMatrixPosition(world)
      .applyMatrix4(bind ? mesh.bindMatrix.clone().invert() : mesh.bindMatrixInverse);
  };
  const start = joint(from);
  const end = joint(to);
  const axis = end.clone().sub(start).normalize();
  const length = start.distanceTo(end);
  const center = start.lerp(end, t);
  const u = new THREE.Vector3(0, 1, 0).cross(axis).normalize();
  const v = axis.clone().cross(u);
  const points: THREE.Vector2[] = [];
  const own = new Float32Array(position.count);
  for (let i = 0; i < position.count; i++) {
    for (let j = 0; j < 4; j++) {
      if (bones[joints.getComponent(i, j)]!.name.startsWith(from))
        own[i] = own[i]! + weights.getComponent(i, j);
    }
  }
  for (let i = 0; i < indices.count; i += 3) {
    const ids = [indices.getX(i), indices.getX(i + 1), indices.getX(i + 2)];
    if (ids.some((id) => own[id]! < 0.5)) continue;
    if (
      from.endsWith('Arm') &&
      !from.endsWith('ForeArm') &&
      ids.some((id) => (Math.abs(position.getX(id)) * 4.7) / 1.7 < 0.68)
    )
      continue;
    const face = ids.map((id) => {
      const p = new THREE.Vector3().fromBufferAttribute(position, id);
      if (!bind) mesh.applyBoneTransform(id, p);
      return p.sub(center);
    });
    for (let j = 0; j < 3; j++) {
      const a = face[j]!;
      const b = face[(j + 1) % 3]!;
      const da = a.dot(axis);
      const db = b.dot(axis);
      if ((da >= 0 && db >= 0) || (da < 0 && db < 0)) continue;
      const p = a.clone().lerp(b, da / (da - db));
      points.push(new THREE.Vector2(p.dot(u), p.dot(v)));
    }
  }
  // Sample the convex outline in angular order. The build checker
  // takes the exact hull at all stations on both meshes on every frame.
  expect(points.length).toBeGreaterThan(8);
  const rim = Array.from({ length: 64 }, (_, i) => {
    const angle = (i * Math.PI) / 32;
    const normal = new THREE.Vector2(Math.cos(angle), Math.sin(angle));
    return points.reduce((a, b) => (a.dot(normal) > b.dot(normal) ? a : b));
  });
  // The armature contributes a 0.01 scale in the posed mesh.
  // Use the rigid link as a ruler in each space.
  return Math.abs(THREE.ShapeUtils.area(rim)) / (length * length);
}

it('holds the armor sections on both sides through the deep bends', async () => {
  const { rig, template } = await pose('korrath');
  const mesh = rig.getObjectByProperty('isSkinnedMesh', true) as THREE.SkinnedMesh;
  const mixer = new THREE.AnimationMixer(rig);
  for (const [clip, t] of [
    [template.def.clips.attack, 0.35],
    [template.def.clips.cast, 0.3],
    [template.def.clips.death, 0.5],
    [template.def.clips.run, 0.25],
  ] as const) {
    mixer.stopAllAction();
    mixer.clipAction(template.clips.get(clip)!).play();
    mixer.setTime(t);
    rig.updateMatrixWorld(true);
    for (const side of ['Left', 'Right'])
      for (const [a, b] of [
        ['UpLeg', 'Leg'],
        ['Leg', 'Foot'],
        ['Arm', 'ForeArm'],
        ['ForeArm', 'Hand'],
      ] as const) {
        for (const t of [0.25, 0.5, 0.75]) {
          const area = (bind: boolean) => section(mesh, side + a, side + b, t, bind);
          expect
            .soft(Math.abs(area(false) / area(true) - 1), clip + side + a + t)
            .toBeLessThan(0.1);
        }
      }
  }
});
