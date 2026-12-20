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

// Vesk's scan reaches sideways for a bow. Keep the standing lower body
// and use the rifle brace from the in-place firing cycle above the hips.
export function rifleAim(name: string, idle: THREE.AnimationClip, shot: THREE.AnimationClip) {
  const lower = (track: THREE.KeyframeTrack) =>
    /^(Hips|(?:Left|Right)(?:UpLeg|Leg|Foot|ToeBase))\./.test(track.name);
  return new THREE.AnimationClip(name, idle.duration, [
    ...idle.tracks.filter(lower),
    ...shot.tracks
      .filter((t) => !lower(t))
      .map((t) => t.clone().scale(idle.duration / shot.duration)),
  ]);
}

const up = new THREE.Vector3();
const correction = new THREE.Quaternion();
const hand = new THREE.Vector3();

export function adjustGrip(a: PropAnchor, grip: NonNullable<PropAnchor['grip']>): void {
  const { holder, prop } = a;
  const height = holder.position.y;
  if (grip === 'maul') {
    // Limit downward travel of the head, keeping the pivot in the fist.
    hand.set(0.33, -0.4, 2.06).multiplyScalar(RAMPART_SCALE).applyQuaternion(holder.quaternion);
    if (hand.y + height < 1.1 * RAMPART_SCALE) {
      up.copy(hand);
      up.y = 1.1 * RAMPART_SCALE - height;
      const scale =
        Math.sqrt(Math.max(0, hand.lengthSq() - up.y * up.y)) /
        Math.max(0.001, Math.hypot(hand.x, hand.z));
      up.x *= scale;
      up.z *= scale;
      holder.quaternion.premultiply(
        correction.setFromUnitVectors(hand.normalize(), up.normalize()),
      );
    }
  } else if (grip === 'shield') {
    prop.position.y = Math.max(0, 1.61 * RAMPART_SCALE - height);
  } else if (grip === 'staff' && a.hand.pos) {
    // Let the shaft slide through the fist as the lamplighter bends down.
    hand.fromArray(a.hand.pos).applyQuaternion(holder.quaternion);
    up.set(0, 1, 0).applyQuaternion(holder.quaternion);
    const lift = up.y > 0 ? Math.max(0, 2.46 - (height + hand.y) / up.y) : 0;
    prop.position.fromArray(a.hand.pos);
    prop.position.y += lift;
  }
}
