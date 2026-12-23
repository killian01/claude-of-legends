import * as THREE from 'three';
import { expect, it } from 'vitest';
import { section } from './limb_section';
import { sabranPose } from './sabran_pose';

it.each([false, true])('keeps the wet sleeves and legs full, lite %s', async (lite) => {
  const { rig, root, template } = await sabranPose(lite);
  const mesh = rig.getObjectByName('Sexton') as THREE.SkinnedMesh;
  const mixer = new THREE.AnimationMixer(rig);
  for (const [clip, frame] of [
    ['Idle', 0],
    ['Walk', 6],
    ['Cast_R', 6],
    ['Cast_R', 9],
    ['Cast_R', 17.2],
    ['Death', 25],
  ] as const) {
    mixer.stopAllAction();
    mixer.clipAction(template.clips.get(clip)!).play();
    mixer.setTime(frame / 24);
    root.updateMatrixWorld(true);
    for (const side of ['R_', 'L_'])
      for (const [a, b] of [
        ['Upper', 'Fore'],
        ['Fore', 'Hand'],
        ['Thigh', 'Shin'],
        ['Shin', 'Foot'],
      ] as const) {
        const area = (rest: boolean) => section(mesh, side + a, side + b, 0.5, rest);
        const ratio = area(false) / area(true);
        expect(Math.abs(ratio - 1), clip + side + a).toBeLessThan(0.1);
      }
  }
});

it('distributes roll along the links and keeps it off the hinges', async () => {
  const { rig, template } = await sabranPose();
  const mixer = new THREE.AnimationMixer(rig);
  const clip = template.clips.get('Cast_R')!;
  mixer.clipAction(clip).play();
  for (const side of ['R_', 'L_'])
    for (const [link, end] of [
      ['Upper', 'Fore'],
      ['Fore', 'Hand'],
      ['Thigh', 'Shin'],
      ['Shin', 'Foot'],
    ] as const) {
      const joint = rig.getObjectByName(side + link)!;
      const axis = rig
        .getObjectByName(side + end)!
        .position.clone()
        .normalize();
      const rest = template.scene.getObjectByName(joint.name)!.quaternion.clone().invert();
      const twist = rig.getObjectByName(`${side + link}Twist`)!;
      mixer.setTime(0);
      const start = twist.quaternion.clone();
      let travel = 0;
      for (let f = 1; f < clip.duration * 24; f++) {
        mixer.setTime(f / 24);
        travel = Math.max(travel, start.angleTo(twist.quaternion));
        if (link === 'Shin' || link === 'Fore') {
          const q = rest.clone().multiply(joint.quaternion);
          expect(Math.abs(axis.dot(new THREE.Vector3(q.x, q.y, q.z))), joint.name).toBeLessThan(
            0.001,
          );
        }
      }
      expect(travel, twist.name).toBeGreaterThan(0.001);
    }
});
