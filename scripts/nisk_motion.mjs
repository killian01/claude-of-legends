import { paintedRig, sample, turn, V } from './painted_motion.mjs';

// Belt translation and turn, reed hand, tube elevation and bearing,
// free hand, fraction of the two-hand brace.
const restPose = [0, -0.013, 0, 3, -7, 0, -0.58, 0.31, 0.24, 0, 0, 0.45, 0.35, 0.28, 0];
const clips = {
  Idle: [
    [0, restPose],
    [18, [0.018, 0.012, -0.01, -2, 2, 2, -0.58, 0.34, 0.19, 4, -3, 0.46, 0.32, 0.18, 0]],
    [36, restPose],
  ],
  Attack: [
    [0, restPose],
    [2, [-0.05, -0.045, -0.042, -8, -17, -4, -0.49, 0.66, 0.6, 12, -16, 0.34, 0.63, 0.54, 0]],
    [4, [0.01, -0.018, 0.018, 6, 3, 1, -0.12, 0.91, 0.65, 0, 0, 0.1, 0.91, 0.65, 1]],
    [7, [0.04, -0.04, -0.04, -3, 9, 4, -0.12, 0.91, 0.65, 0, 0, 0.1, 0.91, 0.65, 1]],
    [8, [0.064, -0.074, 0.042, 17, 14, 6, -0.12, 0.91, 0.65, 0, 0, 0.1, 0.91, 0.65, 1]],
    [10, [0.06, -0.07, 0.037, 16, 12, 6, -0.12, 0.91, 0.65, 0, 0, 0.1, 0.91, 0.65, 1]],
    [13, [-0.034, -0.02, -0.04, -3, 0, -1, -0.37, 0.61, 0.62, 14, -10, 0.41, 0.53, 0.45, 0]],
    [17, restPose],
  ],
  Cast_Q: [
    [0, restPose],
    [1, [-0.045, -0.047, 0.015, 8, -20, -7, -0.49, 0.61, 0.58, 11, -7, 0.42, 0.68, 0.57, 0.23]],
    [2, [-0.085, -0.105, 0.056, 30, -21, -9, -0.15, 0.84, 0.64, 0, 0, 0.14, 0.82, 0.62, 1]],
    [4, [-0.09, -0.103, 0.04, 28, -19, -10, -0.15, 0.84, 0.64, 0, 0, 0.14, 0.82, 0.62, 1]],
    [7, [0.03, -0.044, -0.04, 4, 0, 4, -0.45, 0.63, 0.69, 24, -24, 0.49, 0.59, 0.56, 0]],
    [13, restPose],
  ],
  Cast_W: [
    [0, restPose],
    [2, [0.045, -0.084, 0.07, 36, 23, 11, -0.57, 0.63, 0.94, 9, 4, 0.72, 0.47, -0.39, 0]],
    [5, [0.02, -0.045, 0.04, 29, 30, 8, -0.56, 0.6, 0.81, 13, -4, 0.64, 0.54, -0.48, 0]],
    [12, restPose],
  ],
  Cast_E: [
    [0, restPose],
    [2, [-0.074, -0.07, -0.04, -14, 31, -7, -0.53, 0.69, 0.52, -8, 44, 0.61, 0.42, 0.49, 0]],
    [6, [-0.061, -0.093, 0.052, 16, 38, -8, -0.52, 0.67, 0.67, -13, 64, 0.68, 0.43, 0.48, 0]],
    [10, [-0.02, -0.047, 0.01, 2, 13, 5, -0.51, 0.7, 0.52, 7, 32, 0.39, 0.61, 0.58, 0]],
    [15, restPose],
  ],
  Cast_R: [
    [0, restPose],
    [1, [0.045, -0.044, -0.036, -9, 16, 8, -0.49, 0.49, 0.48, 18, -23, 0.89, 1.05, 0.14, 0]],
    [2, [0.064, -0.133, 0.054, 29, -43, 12, -0.78, 0.35, 0.37, 2, -33, 0.21, 0.76, 0.98, 0]],
    [5, [0.048, -0.145, 0.046, 34, -50, 13, -0.78, 0.34, 0.3, 6, -41, 0.14, 0.55, 0.98, 0]],
    [9, [-0.027, -0.06, 0.023, 12, -19, 0, -0.59, 0.48, 0.34, 9, -18, 0.51, 0.49, 0.73, 0]],
    [15, restPose],
  ],
  Hit: [
    [0, restPose],
    [2, [-0.07, -0.075, -0.061, -22, -32, -12, -0.61, 0.62, 0.34, 18, -32, 0.63, 0.89, 0.53, 0]],
    [5, [0.034, -0.078, 0.035, 11, 8, 6, -0.51, 0.41, 0.47, 1, 7, 0.49, 0.51, 0.36, 0]],
    [9, restPose],
  ],
  Death: [
    [0, restPose],
    [3, [-0.055, -0.075, 0.044, 17, -23, -10, -0.61, 0.55, 0.32, 16, -32, 0.71, 0.49, 0.21, 0]],
    [6, [0.024, -0.024, -0.037, -35, 7, 4, -0.77, 0.51, 0.23, 17, -42, 0.81, 0.82, -0.18, 0]],
    [10, [0, -0.053, -0.064, -87, 0, 0, -0.83, 0.34, -0.63, 0, -16, 0.85, 0.14, -0.59, 0]],
    [13, [0, -0.046, -0.057, -85, 0, 0, -0.83, 0.345, -0.61, 0, -14, 0.85, 0.145, -0.59, 0]],
  ],
};
function run(f) {
  const a = (f * Math.PI) / 4,
    s = Math.sin(a),
    c = Math.cos(a);
  return [
    0.037 * s,
    -0.067 - 0.062 * c * c,
    0,
    21,
    14 * c,
    7 * s,
    -0.59,
    0.52 + 0.06 * s,
    0.58 + 0.13 * c,
    8 + 6 * s,
    -12,
    0.53,
    0.46 - 0.075 * s,
    0.27 - 0.44 * c,
    0,
  ];
}
export function niskMotion(rig) {
  const { rest, point, limb, move, aim, bake } = paintedRig(rig, 1.55);
  const link = (a, b) => turn(0, 0, 0).setFromUnitVectors(a.normalize(), b.normalize());
  function pose(name, f) {
    const [x, y, z, lean, yaw, roll, rx, ry, rz, elevation, bearing, lx, ly, lz, brace] =
      name === 'Run' ? run(f) : sample(clips[name], f);
    move('Body', rest('Body').add(new V(x, y, z)));
    aim('Body', turn(lean, yaw, roll));
    const face = turn(lean * (name === 'Death' ? 1 : 0.27), yaw * 0.24, roll * 0.45);
    aim('Head', face);
    const lip = point('Head').add(new V(0, 0.092, 0.249).applyQuaternion(face));
    const wristRoll = 155 * brace ** 2;
    const tube = turn(-elevation, bearing, wristRoll);
    for (const s of [-1, 1]) {
      const side = s < 0 ? 'R' : 'L';
      const arm = `Arm${side}`,
        hand = `${arm}_end`;
      const goal = s < 0 ? new V(rx, ry, rz) : new V(lx, ly, lz);
      goal.lerp(lip.clone().add(new V(0.085 * s, -0.122, s < 0 ? 0.22 : 0.234)), brace);
      const gather = 4 * brace * (1 - brace);
      goal.x += s * 0.122 * gather;
      if (s > 0) goal.y -= 0.14 * gather;
      const origin = rest(arm)
        .sub(rest('Body'))
        .applyQuaternion(turn(lean, yaw, roll))
        .add(point('Body'));
      const out = new V(s * 0.065, -0.047, 0.015).applyQuaternion(turn(lean, yaw, roll));
      const shoulder = origin
        .add(out)
        .lerp(lip.clone().add(new V(0.32 * s, -0.15, -0.268 - s * yaw * 0.0029)), brace);
      move(arm, shoulder);
      limb(arm, `Cuff${side}`, hand, goal, new V(s * 2, -0.52, -0.46));
      aim(hand, s < 0 ? tube : turn(0, 0, 0));
      const leg = `Leg${side}`,
        foot = `${leg}_end`;
      let back = s * 0.048,
        lift = 0.011;
      if (name === 'Run') {
        const phase = (f + (s < 0 ? 4 : 0)) % 8;
        const t = Math.max(0, phase - 3) / 5;
        back = (3.7 / 24) * (1.5 - phase + 8 * t * t * (3 - 2 * t));
        lift += 0.152 * Math.sin(Math.PI * t) ** 2;
      }
      const ankle = rest(foot).add(new V(0.035 * s, lift, back));
      const axis = rest(foot).sub(rest(leg));
      const bend = link(
        axis.clone(),
        ankle.clone().sub(rest(leg).add(new V(x * 0.45, y, z * 0.45))),
      );
      move(leg, ankle.sub(axis.applyQuaternion(bend)));
      aim(leg, bend);
      move(foot, rest(foot).add(new V(0.035 * s, lift, back)));
    }
  }
  return bake(
    {
      ...Object.fromEntries(Object.entries(clips).map(([k, keys]) => [k, keys.at(-1)[0]])),
      Run: 8,
    },
    pose,
    (name, f) => (name === 'Attack' ? (f <= 8 ? (f * 0.35) / 8 : 0.35 + (f - 8) / 24) : f / 24),
  );
}
