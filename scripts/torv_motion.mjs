// Key Torv directly on the painted rig in match units. The library stores
// the feet on Root, independent of both shin chains.
import * as T from 'three';

const V = T.Vector3;
const Q = T.Quaternion;
const vector = (a) => new V(...a);
const line = (a, b) => b.clone().sub(a);
const align = (a, b) => new Q().setFromUnitVectors(a.normalize(), b.normalize());
const rotate = (x, y, z) =>
  new Q().setFromEuler(new T.Euler(...[x, y, z].map(T.MathUtils.degToRad), 'YXZ'));

// Frame, pelvis displacement, chest pitch, yaw and roll, right and left
// fist targets, left foot lift. The body pitches towards positive Z.
const guard = [0, 0, 0, 0, 0, 0, -1.8, 1.25, 0.25, 1.8, 1.25, 0.25, 0];
const clips = {
  Idle: [
    [0, guard],
    [24, [0.02, 0.04, 0, -2, 2, 0, -1.84, 1.32, 0.27, 1.8, 1.3, 0.23, 0]],
    [48, guard],
  ],
  Brace: [
    [0, guard],
    [9, [0, -0.17, 0.09, 13, -8, 0, -1.47, 1.75, 0.65, 1.48, 1.86, 1.04, 0]],
    [18, guard],
  ],
  Punch: [
    [0, guard],
    [4, [-0.09, -0.18, -0.07, -5, -19, 5, -1.8, 1.76, -0.15, 1.32, 1.7, 1.05, 0]],
    [8, [0.09, -0.22, 0.16, 15, 23, -6, -0.18, 1.72, 2.01, 1.66, 1.5, 0.1, 0]],
    [10, [0.12, -0.25, 0.18, 18, 26, -7, -0.12, 1.57, 1.95, 1.71, 1.42, 0.06, 0]],
    [14, [0.03, -0.08, 0.04, 5, 8, 0, -1.34, 1.55, 1.03, 1.8, 1.34, 0.19, 0]],
    [18, guard],
  ],
  Cast_Q: [
    [0, guard],
    [3, [0, -0.28, -0.13, 11, -7, 4, -1.75, 1.59, 0.08, 1.63, 1.85, 0.86, 0]],
    [6, [0, -0.29, 0.17, 34, -8, 3, -1.64, 1.31, 0.42, 1.32, 1.78, 1.59, 0]],
    [11, [-0.04, -0.23, 0.14, 39, 7, -4, -1.44, 1.66, 1.54, 1.62, 1.31, 0.36, 0]],
    [15, [0.03, -0.29, 0.16, 36, -8, 3, -1.6, 1.34, 0.48, 1.42, 1.64, 1.44, 0]],
    [17, [0, -0.39, 0.24, 42, 4, -2, -1.3, 1.12, 1.5, 1.3, 1.12, 1.5, 0]],
    [19, [0, -0.35, 0.2, 35, 3, 0, -1.4, 1.16, 1.32, 1.4, 1.16, 1.32, 0]],
    [24, guard],
  ],
  Cast_W: [
    [0, guard],
    [3, [0.03, -0.21, 0.11, 17, 5, 0, -1.03, 1.81, 1.17, 1.03, 1.81, 1.17, 0]],
    [6, [0, 0.12, -0.12, -18, -9, 4, -2.36, 2.36, 0.5, 2.33, 2.52, 0.62, 0]],
    [9, [0, 0.09, -0.13, -21, -8, 2, -2.31, 2.66, 0.47, 2.32, 2.77, 0.57, 0]],
    [14, [0, -0.06, 0.02, 3, -3, 0, -2, 1.57, 0.35, 2, 1.57, 0.36, 0]],
    [18, guard],
  ],
  Cast_E: [
    [0, guard],
    [4, [-0.23, 0.03, -0.04, -7, 14, 9, -2.01, 1.43, 0.5, 1.65, 2.17, 0.95, 0.63]],
    [7, [0.16, -0.31, 0.14, 19, -16, -7, -1.88, 1.27, 0.1, 1.73, 1.12, 0.98, 0]],
    [9, [0.18, -0.36, 0.17, 21, -18, -7, -1.8, 1.31, 0.17, 1.72, 1.05, 1.02, 0]],
    [18, guard],
  ],
  Cast_R: [
    [0, guard],
    [1, [0, 0.03, 0.01, -5, 2, 0, -1.74, 1.64, 0.52, 1.74, 1.64, 0.52, 0]],
    [2, [0.04, -0.44, 0.15, 36, 6, -3, -0.89, 0.59, 1.46, 0.89, 0.59, 1.46, 0]],
    [4, [0.05, -0.45, 0.14, 38, 7, -3, -0.89, 0.59, 1.46, 0.89, 0.59, 1.46, 0]],
    [9, [0, -0.18, 0.06, 14, -4, 2, -1.54, 1.41, 1.13, 1.59, 1.35, 1.25, 0]],
    [18, guard],
  ],
  HitReact: [
    [0, guard],
    [2, [0.12, -0.12, -0.21, -14, -13, -7, -1.74, 1.56, 0.36, 1.88, 1.34, 0.27, 0]],
    [4, [0.1, -0.15, -0.14, -8, -9, -5, -1.72, 1.39, 0.3, 1.85, 1.18, 0.26, 0]],
    [8, guard],
  ],
  Death: [
    [0, guard],
    [3, [-0.1, -0.15, -0.08, -11, 11, 8, -2, 1.42, 0.29, 1.85, 1.44, 0.26, 0]],
    [7, [0, -0.53, 0.03, 24, -6, 4, -1.87, 0.76, 0.98, 1.86, 0.8, 0.98, 0]],
    [11, [0.02, -0.58, -0.16, 68, -7, -4, -1.61, 0.6, 1.01, 1.63, 0.65, 1.25, 0]],
    [13, [0.02, -0.58, -0.16, 65, -7, -4, -1.61, 0.6, 1.01, 1.63, 0.65, 1.25, 0]],
  ],
};
function row(name, f) {
  if (name === 'Walk') {
    const s = Math.sin((f * Math.PI) / 8),
      c = Math.cos((f * Math.PI) / 8);
    return [
      0.08 * s,
      -0.06 - 0.08 * c * c,
      0.04,
      6,
      7 * c,
      -3 * s,
      -1.82,
      1.23 - 0.05 * s,
      0.3 + 0.37 * c,
      1.82,
      1.23 + 0.05 * s,
      0.3 - 0.37 * c,
      0,
    ];
  }
  const keys = clips[name];
  for (let i = 1; i < keys.length; i++) {
    const [a, start] = keys[i - 1],
      [b, end] = keys[i];
    if (f <= b) {
      const t = T.MathUtils.smoothstep(f, a, b);
      return start.map((x, j) => T.MathUtils.lerp(x, end[j], t));
    }
  }
}

// During support the foot goes back exactly as fast as the body moves.
// The returning sole lifts before swinging through.
function stride(t, step, lift) {
  const phase = t % 2;
  const back = phase <= 1 ? phase : phase - 2 * T.MathUtils.smoothstep(phase, 1, 2);
  return [step * (0.5 - back), phase > 1 ? lift * Math.sin(Math.PI * phase) ** 2 : 0];
}
function boot(name, f, side, lift) {
  if (name === 'Walk') return stride(f / 8 + (side > 0 ? 0 : 1), 3.7 / 3, 0.29);
  if (name === 'Cast_Q' && f >= 6 && f <= 17) {
    // Five supports, with both soles over the origin at either end.
    // The marks are distances down the lane, expressed in dash frames.
    const stops =
      side > 0
        ? [
            [6, 8, 6],
            [10, 13, 11.5],
            [15, 17, 17],
          ]
        : [
            [6, 6, 6],
            [8, 10, 9],
            [13, 15, 14],
            [17, 17, 17],
          ];
    for (let i = 0; i < stops.length; i++) {
      const [start, end, mark] = stops[i];
      if (f > end) continue;
      if (f >= start) return [((mark - f) * 6) / 11, 0];
      const [, back, prev] = stops[i - 1];
      const phase = (f - back) / (start - back);
      return [
        ((T.MathUtils.lerp(prev, mark, T.MathUtils.smoothstep(phase, 0, 1)) - f) * 6) / 11,
        0.41 * Math.sin(Math.PI * phase) ** 2,
      ];
    }
  }
  return [
    name === 'Death' ? -0.17 * T.MathUtils.smoothstep(f, 3, 11) : side > 0 ? lift * 0.5 : 0,
    side > 0 ? lift : 0,
  ];
}
const beats = {
  Punch: [[8, 0.35]],
  Cast_Q: [
    [6, 0.25],
    [17, 0.25 + 6 / 13],
  ],
  Cast_E: [[7, 0.3]],
};
function clock(name, f, end) {
  const points = [[0, 0], ...(beats[name] ?? []), [end, end / 24]];
  for (let i = 1; i < points.length; i++) {
    const [a, t] = points[i - 1],
      [b, u] = points[i];
    if (f <= b) return T.MathUtils.lerp(t, u, (f - a) / (b - a));
  }
}
export function torvMotion({ scene, bones }) {
  scene.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(scene, true);
  const scale = 4.25 / (box.max.y - box.min.y);
  const origin = new V(0, box.min.y, 0);
  const ref = new Map(
    bones.map((b) => [
      b.name,
      {
        b,
        p: b.getWorldPosition(new V()).sub(origin).multiplyScalar(scale),
        r: b.getWorldQuaternion(new Q()),
        position: b.position.clone(),
        quaternion: b.quaternion.clone(),
      },
    ]),
  );
  const at = (name) => ref.get(name).b.getWorldPosition(new V()).sub(origin).multiplyScalar(scale);
  function aim(name, delta) {
    const { b, r } = ref.get(name);
    b.quaternion.copy(b.parent.getWorldQuaternion(new Q()).invert()).multiply(delta).multiply(r);
  }
  function move(name, target) {
    const { b } = ref.get(name);
    b.position.copy(b.parent.worldToLocal(target.clone().divideScalar(scale).add(origin)));
  }
  function limb(top, mid, end, target, pole) {
    const a = ref.get(top).p,
      b = ref.get(mid).p,
      c = ref.get(end).p;
    const l = a.distanceTo(b),
      h = b.distanceTo(c);
    const axis = line(at(top), target);
    const d = T.MathUtils.clamp(axis.length(), Math.abs(l - h) + 0.0001, l + h - 0.0001);
    axis.normalize();
    const x = (d * d + l * l - h * h) / (2 * d);
    const bend = pole
      .addScaledVector(axis, -pole.dot(axis))
      .setLength(Math.sqrt(Math.max(0, l * l - x * x)))
      .addScaledVector(axis, x);
    aim(top, align(line(a, b), bend.clone()));
    aim(mid, align(line(b, c), axis.multiplyScalar(d).sub(bend)));
  }
  function pose(name, f) {
    const values = row(name, f);
    const [x, y, z, pitch, yaw, roll] = values;
    move(
      'Body',
      ref
        .get('Body')
        .p.clone()
        .add(new V(x, y, z)),
    );
    const chest = (k) => rotate(pitch * k, yaw * k, roll * k);
    aim('Body', chest(0.15));
    aim('Hips', chest(0.32));
    aim('Abdomen', chest(0.75));
    aim('Torso', chest(1));
    aim('Neck', chest(0.8));
    aim('Head', chest(name === 'Cast_Q' ? 0.8 : 0.45));
    for (const side of [1, -1]) {
      const suffix = side === 1 ? 'L' : 'R';
      const foot = 'Foot' + suffix;
      const [back, lift] = boot(name, f, side, values[12]);
      const target = ref
        .get(foot)
        .p.clone()
        .add(new V(0, lift + 0.008, back));
      move(foot, target);
      limb('UpperLeg' + suffix, 'LowerLeg' + suffix, foot, target, new V(side * 0.27, 0, 1));
      const wrist = vector(values.slice(side > 0 ? 9 : 6, side > 0 ? 12 : 9));
      limb(
        'UpperArm' + suffix,
        'LowerArm' + suffix,
        'Middle1' + suffix,
        wrist,
        new V(0.85 * side, -0.15, -1),
      );
    }
  }
  const tracks = [
    'Body',
    'Hips',
    'Abdomen',
    'Torso',
    'Neck',
    'Head',
    ...['L', 'R'].flatMap((s) =>
      ['UpperLeg', 'LowerLeg', 'UpperArm', 'LowerArm'].map((n) => n + s),
    ),
  ];
  const result = [];
  for (const name of [...Object.keys(clips), 'Walk']) {
    const end = name === 'Walk' ? 16 : clips[name].at(-1)[0];
    const curves = [
      ...tracks.map((n) => [n, 'quaternion', []]),
      ...['Body', 'FootL', 'FootR'].map((n) => [n, 'position', []]),
    ];
    const times = [];
    for (let f = 0; f <= end; f++) {
      pose(name, f);
      times.push(clock(name, f, end));
      for (const [joint, path, values] of curves) values.push(...ref.get(joint).b[path].toArray());
    }
    result.push(
      new T.AnimationClip(
        name,
        -1,
        curves.map(([joint, path, values]) => {
          const Track = path === 'position' ? T.VectorKeyframeTrack : T.QuaternionKeyframeTrack;
          return new Track(joint + '.' + path, times, values);
        }),
      ),
    );
  }
  for (const { b, position, quaternion } of ref.values()) {
    b.position.copy(position);
    b.quaternion.copy(quaternion);
  }
  scene.updateMatrixWorld(true);
  return result;
}
