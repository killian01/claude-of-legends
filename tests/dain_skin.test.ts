import * as THREE from 'three';
import { expect, it } from 'vitest';
import { pose } from './champion_pose';

import { section } from './limb_section';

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
