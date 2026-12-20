// Sweep the four feathers in succession. The curl carries the torso but
// does not inherit the diver's pitch or the hands' gesture.
import { paintedRig, sample, turn, V } from './painted_motion.mjs';

export function maeraMotion(rig) {
  const { aim, move, rest, bake } = paintedRig(rig, 1.85);
  const lengths = {
    Idle: 36,
    Fly: 18,
    Attack: 18,
    Cast_Q: 16,
    Cast_W: 18,
    Cast_E: 16,
    Cast_R: 26,
    Hit: 9,
    Death: 13,
  };
  // Lift, advance, pitch, turn, bank, wing lift, palm sweep, palm spread, asymmetry.
  const neutral = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  const draw = [0.07, -0.09, -13, -10, 5, 16, 24, -14, 0];
  const scoop = [-0.096, 0.115, 26, 17, -8, -24, -64, 5, 8];
  const rise = [0.14, 0.025, -24, -14, 7, 30, -25, 64, 0];
  const rake = [-0.046, -0.14, -17, 41, -21, 6, 0, 24, 46];
  const plunge = [-0.135, 0.145, 41, -15, 4, -35, -82, -6, 0];
  const keys = {
    Attack: [
      [4, draw],
      [8, [0.018, 0.16, 20, 0, 0, -12, 32, 12, 0]],
      [10, [0.02, 0.185, 23, 0, 0, -18, 40, 5, 0]],
      [14, [-0.04, 0.02, 3, 7, -4, 6, -14, 0, 0]],
    ],
    Cast_Q: [
      [1, [0.02, -0.018, -4, 0, 0, 6, 0, 0, 0]],
      [2, scoop],
      [5, [-0.05, 0.14, 17, 20, -7, -13, -85, 8, 2]],
      [10, [0.06, 0, -6, 0, 0, 14, -20, 20, 0]],
    ],
    Cast_W: [
      [1, [-0.02, 0, 3, 0, 0, -5, 0, 0, 0]],
      [2, rise],
      [6, [0.15, 0.04, -28, -18, 8, 21, -45, 85, 0]],
      [12, [0.01, 0, -7, 4, 0, -9, 4, 30, 0]],
    ],
    Cast_E: [
      [1, [0, 0.02, 3, -4, 3, 0, -8, 0, 0]],
      [2, rake],
      [5, [0.02, -0.13, -13, 49, -18, 12, 15, 27, 51]],
      [10, [0.035, 0.04, 8, -9, 4, -10, -14, 20, 0]],
    ],
    Cast_R: [
      [4, [-0.085, 0, 14, 9, 0, -15, 12, 0, 0]],
      [9, rise],
      [12, plunge],
      [15, [-0.12, 0.16, 35, -19, 0, -22, -98, 8, 0]],
      [21, [0.05, 0, -9, 6, 0, 14, -22, 8, 0]],
    ],
    Hit: [
      [2, [0.026, -0.125, -26, -22, 22, -24, -16, 19, 4]],
      [5, [-0.05, -0.025, 7, 6, -5, 9, 0, 0, 0]],
    ],
    Death: [
      [3, draw],
      [9, [-0.18, 0.08, 43, 12, -21, -46, 3, 12, 0]],
      [13, [-0.31, 0.1, 61, 15, -26, -55, 6, 15, 0]],
    ],
  };
  function pose(name, f) {
    const fly = name === 'Fly';
    const phase = (f * Math.PI) / 9;
    const flap = Math.sin(phase);
    const [lift, z, pitch, yaw, roll, wing, palm, spread, split] = keys[name]
      ? sample([[0, neutral], ...keys[name], [lengths[name], neutral]], f)
      : [
          0.035 * flap,
          0,
          fly ? 19 + 3 * flap : 3 * flap,
          fly ? 4 * flap : 5 * Math.sin(phase / 2),
          -3 * flap,
          (fly ? 22 : 14) * flap,
          fly ? 37 + 10 * flap : 8 * flap,
          fly ? 17 : 5 * flap,
          0,
        ];
    const delta = new V(-roll * 0.002, lift, z);
    move('Torso', rest('Torso').add(delta));
    move('Body1', rest('Body1').addScaledVector(delta, name === 'Death' ? 0.96 : 0.64));
    aim('Body1', turn(name === 'Death' ? 0 : pitch * 0.16, yaw * 0.52, 0));
    const chest = turn(pitch, yaw, roll);
    aim('Torso', chest);
    aim('Neck', turn(pitch * 0.72, yaw * 0.96, roll * 0.96));
    aim('Head', turn(pitch * (name === 'Death' ? 1.1 : 0.38), yaw * 0.8, roll * 0.72));
    for (const s of [-1, 1]) {
      const side = s < 0 ? 'R' : 'L';
      aim(`Fin${side}`, chest.clone().multiply(turn(palm + s * split, 0, s * spread)));
      for (let i = 1; i <= 4; i++) {
        const sweep = keys[name]
          ? wing * (0.26 + 0.2 * i)
          : (fly ? 22 : 14) * Math.sin(phase - 0.22 * i * flap * flap);
        aim(`Wing${i}${side}`, chest.clone().multiply(turn(0, s * (-39 - sweep * 0.1), s * sweep)));
      }
    }
  }
  return bake(lengths, pose, (name, f) =>
    name === 'Attack' ? (f <= 8 ? f * 1.05 : 8.4 + (f - 8) * 0.96) / 24 : f / 24,
  );
}
