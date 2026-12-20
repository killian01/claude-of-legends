// The painted meshes bind in the library idle. Solve in match coordinates
// and write only the channels the gesture actually uses.
import * as T from 'three';

export const V = T.Vector3;
const Q = T.Quaternion;
const line = (a, b) => b.clone().sub(a);
const align = (a, b) => new Q().setFromUnitVectors(a.normalize(), b.normalize());
export const turn = (x, y, z) =>
  new Q().setFromEuler(new T.Euler(...[x, y, z].map(T.MathUtils.degToRad), 'YXZ'));

export function stride(f, half, speed, lift) {
  const phase = (f / half) % 2;
  const back = phase - 2 * T.MathUtils.smoothstep(phase, 1, 2);
  return [
    ((0.5 - back) * speed * half) / 24,
    phase > 1 ? lift * Math.sin(Math.PI * phase) ** 2 : 0,
  ];
}

export function sample(keys, frame) {
  for (let i = 1; i < keys.length; i++) {
    const [a, start] = keys[i - 1],
      [b, end] = keys[i];
    if (frame <= b)
      return start.map((x, j) => T.MathUtils.lerp(x, end[j], T.MathUtils.smoothstep(frame, a, b)));
  }
}

export function paintedRig({ scene, bones }, height) {
  scene.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(scene, true);
  const scale = height / (box.max.y - box.min.y);
  const origin = new V(0, box.min.y, 0);
  const at = (b) => b.getWorldPosition(new V()).sub(origin).multiplyScalar(scale);
  const ref = new Map(
    bones.map((b) => [
      b.name,
      {
        b,
        p: at(b),
        r: b.getWorldQuaternion(new Q()),
        position: b.position.clone(),
        quaternion: b.quaternion.clone(),
      },
    ]),
  );
  const channels = new Set();
  const rest = (name) => ref.get(name).p.clone();
  function aim(name, delta) {
    const { b, r } = ref.get(name);
    b.quaternion.copy(b.parent.getWorldQuaternion(new Q()).invert()).multiply(delta).multiply(r);
    channels.add(`${name}.quaternion`);
  }
  function move(name, target) {
    const { b } = ref.get(name);
    b.position.copy(b.parent.worldToLocal(target.clone().divideScalar(scale).add(origin)));
    channels.add(`${name}.position`);
  }
  function limb(top, mid, end, target, pole) {
    const a = rest(top),
      b = rest(mid),
      c = rest(end);
    const l = a.distanceTo(b),
      h = b.distanceTo(c);
    const axis = line(at(ref.get(top).b), target);
    const d = T.MathUtils.clamp(axis.length(), Math.abs(l - h) + 0.00001, l + h - 0.00001);
    axis.normalize();
    const x = (d * d + l * l - h * h) / (2 * d);
    const bend = pole
      .addScaledVector(axis, -pole.dot(axis))
      .setLength(Math.sqrt(Math.max(0, l * l - x * x)))
      .addScaledVector(axis, x);
    const upper = align(line(a, b), bend.clone());
    aim(top, upper);
    aim(
      mid,
      align(line(b, c).applyQuaternion(upper), axis.multiplyScalar(d).sub(bend)).multiply(upper),
    );
  }
  function bake(lengths, pose, clock = (_, f) => f / 24) {
    const clips = [];
    for (const [name, end] of Object.entries(lengths)) {
      const curves = new Map(),
        times = [];
      for (let f = 0; f <= end; f += 0.5) {
        pose(name, f);
        times.push(clock(name, f));
        for (const track of channels) {
          const [n, path] = track.split('.');
          const values = curves.get(track) ?? [];
          const key = ref.get(n).b[path].toArray();
          const dot = key.reduce(
            (sum, x, i) => sum + x * values[values.length - key.length + i],
            0,
          );
          values.push(...(path === 'quaternion' && dot < 0 ? key.map((x) => -x) : key));
          curves.set(track, values);
        }
      }
      clips.push(
        new T.AnimationClip(
          name,
          -1,
          Array.from(curves, ([track, values]) => {
            const Track = track.endsWith('.position')
              ? T.VectorKeyframeTrack
              : T.QuaternionKeyframeTrack;
            return new Track(track, times, values);
          }),
        ),
      );
    }
    for (const { b, position, quaternion } of ref.values()) {
      b.position.copy(position);
      b.quaternion.copy(quaternion);
    }
    scene.updateMatrixWorld(true);
    return clips;
  }
  return { point: (n) => at(ref.get(n).b), rest, aim, move, limb, bake };
}
