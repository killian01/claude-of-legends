import * as THREE from 'three';
import { expect, it } from 'vitest';
import { pose } from './champion_pose';

// Cut a link's own triangles in mesh space. A plane through the whole
// model would also catch the other half of a folded arm or the beard.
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
    if (ids.reduce((sum, id) => sum + own[id]!, 0) < 1.5) continue;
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
  // Sample the convex outline in angular order. The Blender checker
  // takes the exact hull at all stations on both meshes on every frame.
  expect(points.length).toBeGreaterThan(8);
  const rim = Array.from({ length: 64 }, (_, i) => {
    const angle = (i * Math.PI) / 32;
    const normal = new THREE.Vector2(Math.cos(angle), Math.sin(angle));
    return points.reduce((a, b) => (a.dot(normal) > b.dot(normal) ? a : b));
  });
  return Math.abs(THREE.ShapeUtils.area(rim));
}

it('keeps both arms full through the guard, lift and deep elbow bend', async () => {
  const { rig, template } = await pose('dain');
  const mesh = rig.getObjectByProperty('isSkinnedMesh', true) as THREE.SkinnedMesh;
  const mixer = new THREE.AnimationMixer(rig);
  for (const [clip, frame, link, child, t] of [
    ['Idle', 0, 'Forearm', 'Hand', 0.25],
    ['Idle', 25, 'Upperarm', 'Forearm', 0.75],
    ['Cast_R', 25, 'Upperarm', 'Forearm', 0.55],
    ['Cast_E', 7, 'Forearm', 'Hand', 0.5],
  ] as const) {
    mixer.stopAllAction();
    mixer.clipAction(template.clips.get(clip)!).play();
    mixer.setTime(frame / 24);
    rig.updateMatrixWorld(true);
    const rest = ['L_', 'R_'].map((side) => {
      const cut = (bind: boolean) => section(mesh, side + link, side + child, t, bind);
      const area = cut(true);
      expect.soft(cut(false) / area, `${clip} ${frame} ${side}${link}`).toBeGreaterThan(0.92);
      return area;
    });
    expect.soft(Math.min(...rest) / Math.max(...rest), link).toBeGreaterThan(0.94);
  }
});

it('drives both twist bones on each link and keeps roll off the elbows and knees', async () => {
  const { rig, template } = await pose('dain');
  const mixer = new THREE.AnimationMixer(rig);
  const clip = template.clips.get('Cast_R')!;
  mixer.clipAction(clip).play();
  for (const side of ['L_', 'R_']) {
    for (const [link, end] of [
      ['Upperarm', 'Forearm'],
      ['Forearm', 'Hand'],
      ['Thigh', 'Calf'],
      ['Calf', 'Foot'],
    ] as const) {
      const joint = rig.getObjectByName(side + link)!;
      const axis = rig
        .getObjectByName(side + end)!
        .position.clone()
        .normalize();
      const bindInverse = template.scene.getObjectByName(joint.name)!.quaternion.clone().invert();
      const twists = ['01', '02'].map(
        (suffix) => rig.getObjectByName(`${side}${link}Twist${suffix}`)!,
      );
      mixer.setTime(0);
      const start = twists.map((bone) => bone.quaternion.clone());
      const travel = [0, 0];
      for (let frame = 1; frame < Math.round(clip.duration * 24); frame++) {
        mixer.setTime(frame / 24);
        twists.forEach((bone, i) => {
          travel[i] = Math.max(travel[i]!, start[i]!.angleTo(bone.quaternion));
        });
        if (link === 'Forearm' || link === 'Calf') {
          const q = bindInverse.clone().multiply(joint.quaternion);
          const roll = axis.dot(new THREE.Vector3(q.x, q.y, q.z));
          expect(Math.abs(roll), joint.name).toBeLessThan(0.001);
        }
      }
      expect(Math.min(...travel), joint.name).toBeGreaterThan(0.001);
    }
  }
});
