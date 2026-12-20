import { paintedRig, sample, stride, turn, V } from './painted_motion.mjs';

export function rhokaMotion(rig) {
  const { rest, move, aim, limb, point, bake } = paintedRig(rig, 2.45);
  const lengths = {
    Idle: 40,
    Run: 14,
    Attack: 18,
    Cast_Q: 18,
    Cast_W: 19,
    Cast_E: 16,
    Cast_R: 18,
    Hit: 9,
    Death: 13,
  };
  // Haunch lift and drive, trunk pitch and yaw, jaw pitch, claws out, tail turn.
  const idle = [0, 0, 0, 0, 0, 0, 0];
  const load = [-0.15, -0.13, -13, -26, -8, -0.4, 19];
  const dive = [-0.17, 0.13, 21, 9, 13, 0.83, -13];
  const land = [-0.29, 0.17, 24, -10, 19, 0.78, 15];
  const keys = {
    Attack: [
      [4, load],
      [8, [-0.17, 0.29, 10, 19, 9, 1, -29]],
      [10, [-0.2, 0.24, 16, 30, 33, 0.63, -23]],
      [14, [-0.03, 0.01, -5, 2, 0, -0.1, 14]],
    ],
    Cast_Q: [
      [1, dive],
      [4, [0.51, 0.06, 26, 0, 4, 0.65, 0]],
      [7, [0.12, 0.13, 25, -8, 17, 0.91, 9]],
      [8, land],
      [10, [-0.32, 0.16, 18, -12, 8, 0.35, 18]],
      [14, [0.02, -0.04, -6, 3, -7, 0, -3]],
    ],
    Cast_W: [
      [4, [-0.17, -0.07, -6, 49, 7, -0.32, -44]],
      [7, [-0.135, 0.11, 5, -49, -10, 0.95, 42]],
      [10, [-0.19, 0.07, 12, -61, 4, 0.46, 48]],
      [15, [0, -0.04, -3, 9, -3, 0, -5]],
    ],
    Cast_E: [
      [1, [-0.04, 0.02, 4, 3, 7, 0, 0]],
      [2, [0.045, -0.13, -34, -16, -53, 0.42, 15]],
      [6, [0.05, -0.13, -39, -9, -66, 0.3, 11]],
      [11, [-0.055, 0.03, 5, 4, 4, 0, -6]],
    ],
    Cast_R: [
      [1, [0.02, -0.02, -4, -3, -5, 0, 0]],
      [2, [-0.27, 0.1, 18, 24, -8, -0.45, -32]],
      [6, [-0.21, 0.15, 21, 15, -14, 0.27, -45]],
      [12, [-0.08, -0.06, -9, -12, -12, 0, 19]],
    ],
    Hit: [
      [2, [-0.09, -0.18, -16, -20, -19, -0.36, 17]],
      [5, [-0.16, -0.05, 4, -6, 10, 0, 6]],
    ],
    Death: [
      [3, load],
      [8, [-0.47, -0.05, 19, -18, 14, 0, 20]],
      [13, [-0.542, -0.06, 36, -24, 36, 0.1, 29]],
    ],
  };
  function pose(name, f) {
    const run = name === 'Run';
    const phase = (Math.PI * f) / (run ? 7 : 20);
    const wave = Math.sin(phase);
    const [lift, z, pitch, yaw, jaw, reach, tail] = keys[name]
      ? sample([[0, idle], ...keys[name], [lengths[name], idle]], f)
      : run
        ? [-0.071 + 0.033 * Math.sin(phase * 2), 0, 11 + 3 * wave, 7 * wave, 3, 0.1, -11 * wave]
        : [0.021 * wave, 0, -2 * wave, 4 * wave, -3 * wave, 0, -8 * wave];
    const hip = rest('Hips').add(new V(-0.002 * yaw, lift - 0.062, z));
    move('Hips', hip);
    aim('Hips', turn(0, yaw * 0.3, 0));
    aim('Torso', turn(pitch, yaw, -yaw * 0.23));
    aim('Shoulders', turn(pitch, yaw * 0.79, 0));
    aim('Neck', turn(pitch * 1.14, yaw * 0.61, 0));
    aim(
      'Head',
      turn(jaw, yaw * 0.45 + (name === 'Attack' ? Math.max(0, reach) * 39 : 0), -yaw * 0.16),
    );
    move('Tail1', hip.clone().add(new V(0, -0.02, -0.51)));
    for (let j = 1; j <= 5; j++) {
      const sway = keys[name] ? tail : -(run ? 5 : 3) * Math.sin(phase - 0.31 * j * wave * wave);
      aim(
        `Tail${j}`,
        turn(-18 + (name === 'Death' ? pitch * -0.19 : 0), sway * (0.37 + j * 0.17), 0),
      );
    }
    for (const s of [-1, 1]) {
      const side = s < 0 ? 'R' : 'L';
      const foot = `BackFoot${side}`;
      const [step, up] = run ? stride(f + (s < 0 ? 7 : 0), 7, 3.8, 0.29) : [s * 0.21, 0];
      const flight = name === 'Cast_Q' && f < 8 ? Math.sin((Math.PI * f) / 8) : 0;
      const closed = name === 'Death' ? Math.max(0, -lift - 0.09) * 0.8 : 0;
      const toe = new V(
        s * (0.384 + closed * 1.04),
        rest(foot).y + up + 0.83 * flight,
        (run ? -0.045 : -0.27) + step - 0.32 * flight - 1.42 * closed,
      );
      move(foot, toe);
      aim(foot, turn(0, 0, 0));
      const thigh = `BackUpLeg${side}`;
      move(thigh, hip.clone().add(new V(0.42 * s, -0.073, -0.15)));
      limb(thigh, `BackLowLeg${side}`, foot, toe, new V(s * 0.4, 0, -1));
      const upper = `FrontUpLeg${side}`;
      const joint = point('Shoulders').add(
        new V(0.416 * s, -0.136, -0.03).applyQuaternion(turn(pitch, yaw, -yaw * 0.23)),
      );
      const strike = name === 'Attack' && s < 0 ? Math.max(0, reach) : 0;
      joint.lerp(new V(-0.234, 1.15, 1.58), strike);
      move(upper, joint);
      const swing = run ? -0.18 * wave * s : 0;
      const claw = `FrontFoot${side}`;
      const sweep = name === 'Cast_W' ? Math.max(0, reach) : 0;
      const offset = new V(
        s * (0.19 + 0.08 * reach + 0.25 * sweep),
        -0.36 + 0.2 * reach + closed * 1.38 + 0.29 * sweep,
        0.23 + 0.17 * reach + swing,
      );
      offset.applyQuaternion(turn(0, yaw * 0.73, 0));
      const target = joint
        .clone()
        .add(offset)
        .lerp(new V(0, 1.03, 2.46 - (rest('Talon').z - rest('FrontFootR').z)), strike);
      limb(
        upper,
        `FrontLowLeg${side}`,
        claw,
        target,
        new V(s, -0.5, -0.05).applyQuaternion(turn(0, yaw, 0)),
      );
      aim(
        claw,
        turn((1 - strike) * (6 - 18 * reach), (1 - strike) * (yaw + s * (14 + 45 * sweep)), 0),
      );
    }
  }
  return bake(lengths, pose, (name, f) => {
    const beat = name === 'Attack' ? 8 : name === 'Cast_W' ? 7 : 0;
    if (!beat) return f / 24;
    const hit = name === 'Attack' ? 0.35 : 0.3;
    return f <= beat
      ? (hit * f) / beat
      : hit + ((lengths[name] / 24 - hit) * (f - beat)) / (lengths[name] - beat);
  });
}
