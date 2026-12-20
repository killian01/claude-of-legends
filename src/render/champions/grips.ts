import * as THREE from 'three';
import type { PropAnchor } from './assets';
import { RAMPART_SCALE } from './manifest';

// The goblin has a rigid arm from shoulder to fist. Its melee clip swings
// both hands overhead. Keep the bounce but bring the tube to the mouth,
// bracing it with the other hand. Use the same times for attack and windup.
export function blowgunShot(clip: THREE.AnimationClip): THREE.AnimationClip {
  const times = [0, 0.3, 0.72, 1].map((t) => t * clip.duration);
  function brace(side: number) {
    const down = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 0, 1),
      side * Math.PI,
    );
    const pose = (lift: number) =>
      new THREE.Quaternion()
        .setFromUnitVectors(
          new THREE.Vector3(0, -1, 0),
          new THREE.Vector3(-side * 0.16, lift, 0.6).normalize(),
        )
        .multiply(down)
        .toArray();
    return new THREE.QuaternionKeyframeTrack(
      side < 0 ? 'ArmR.quaternion' : 'ArmL.quaternion',
      times,
      [...pose(-0.3), ...pose(0.12), ...pose(0.12), ...pose(-0.3)],
    );
  }
  return new THREE.AnimationClip(clip.name, clip.duration, [
    ...clip.tracks.filter((t) => !t.name.endsWith('.quaternion')),
    brace(-1),
    brace(1),
  ]);
}

export function adjustGrip(a: PropAnchor, grip: NonNullable<PropAnchor['grip']>): void {
  const { holder, prop } = a;
  const height = holder.position.y;
  if (grip === 'shield') {
    prop.position.y = Math.max(0, 1.61 * RAMPART_SCALE - height);
  }
}
