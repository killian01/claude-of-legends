// Finish Run on the exported skin. The ankle follows an arc between
// quaternion keys even when both endpoint soles are level.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const [, , source, target] = process.argv;
const bytes = readFileSync(source);
const offset = 20 + bytes.readUInt32LE(12);
const doc = JSON.parse(bytes.subarray(20, offset));
const clip = doc.animations.find((a) => a.name === 'Run');
// The Blender export samples 21 keys. An already finished file should
// round trip without accumulating another set of accessors.
const channels = clip.channels.filter(
  ({ target }) =>
    target.path === 'rotation' && /^(Thigh|Shin|Foot)\.[LR]$/.test(doc.nodes[target.node].name),
);
const counts = channels.map(({ sampler }) => doc.accessors[clip.samplers[sampler].input].count);
if (counts.length !== 6) throw Error('Missing Run joints');
if (counts.every((n) => n === 161)) {
  writeFileSync(target, bytes);
  execFileSync('python3', [fileURLToPath(new URL('./pack_body.py', import.meta.url)), target], {
    stdio: 'inherit',
  });
  process.exit(0);
}
if (counts.some((n) => n !== 21)) throw Error('Check the new stride before fitting Run');
const loader = new GLTFLoader().register(() => ({
  name: 'geometryOnly',
  loadMaterial: async () => new T.MeshStandardMaterial(),
}));
const { scene, animations } = await loader.parseAsync(Uint8Array.from(bytes).buffer, '');
const mixer = new T.AnimationMixer(scene);
const run = animations.find((a) => a.name === 'Run');
mixer.clipAction(run).play();
const mesh = scene.getObjectByName('Ashvyn');
const floor = new T.Box3().setFromObject(scene, true).min.y;
const at = (b) => b.getWorldPosition(new T.Vector3());
const rotation = (b) => b.getWorldQuaternion(new T.Quaternion());
function turn(b, q) {
  b.quaternion.copy(rotation(b.parent).invert().multiply(q));
  b.updateWorldMatrix(false, true);
}

// Hold the ankle's horizontal path and the toe roll. Close the knee
// along the original bend plane without changing either bone length.
function lift([hip, knee, ankle], dy) {
  const a = at(hip),
    b = at(knee),
    c = at(ankle);
  const thigh = b.clone().sub(a),
    shin = c.clone().sub(b);
  const axis = c.sub(a);
  axis.y += dy;
  const d = axis.length();
  axis.normalize();
  const x = (d * d + thigh.lengthSq() - shin.lengthSq()) / (2 * d);
  const bend = thigh
    .clone()
    .addScaledVector(axis, -thigh.dot(axis))
    .setLength(Math.sqrt(Math.max(0, thigh.lengthSq() - x * x)))
    .addScaledVector(axis, x);
  const aim = (u, v) => new T.Quaternion().setFromUnitVectors(u.normalize(), v.normalize());
  const upper = aim(thigh, bend.clone()).multiply(rotation(hip));
  const lower = aim(shin, axis.multiplyScalar(d).sub(bend)).multiply(rotation(knee));
  const foot = rotation(ankle);
  turn(hip, upper);
  turn(knee, lower);
  turn(ankle, foot);
}

const times = Array.from({ length: 161 }, (_, i) => (run.duration * i) / 160);
const keys = new Map();
for (const side of ['L', 'R']) {
  const leg = ['Thigh', 'Shin', 'Foot'].map((n) => scene.getObjectByName(n + side));
  const joint = mesh.skeleton.bones.indexOf(leg[2]);
  const ids = mesh.geometry.attributes.skinIndex;
  const vertices = Array.from({ length: ids.count }, (_, k) => k).filter(
    (k) => ids.getX(k) === joint,
  );
  if (!vertices.length) throw Error('Missing sole');
  for (const b of leg) keys.set(b.name, []);
  const point = new T.Vector3();
  for (const t of times) {
    mixer.setTime(t);
    scene.updateMatrixWorld(true);
    let y = Infinity;
    for (const k of vertices)
      y = Math.min(y, mesh.getVertexPosition(k, point).applyMatrix4(mesh.matrixWorld).y);
    const rise = floor + 0.00055 - y;
    if (rise > 0) lift(leg, rise);
    for (const b of leg) keys.get(b.name).push(...b.quaternion.toArray());
  }
}

// Keep the original buffers, materials and unrelated clips byte for byte.
// The six rotation channels share a new clock.
const chunks = [bytes.subarray(offset + 8)];
function store(values, type, count) {
  const data = Buffer.from(Float32Array.from(values).buffer);
  const bufferView =
    doc.bufferViews.push({
      buffer: 0,
      byteOffset: doc.buffers[0].byteLength,
      byteLength: data.length,
    }) - 1;
  doc.buffers[0].byteLength += data.length;
  chunks.push(data);
  return doc.accessors.push({ bufferView, type, count, componentType: 5126 }) - 1;
}
const clock = store(times, 'SCALAR', times.length);
Object.assign(doc.accessors[clock], { min: [0], max: [run.duration] });
for (const { target, sampler } of channels) {
  const values = keys.get(T.PropertyBinding.sanitizeNodeName(doc.nodes[target.node].name));
  if (!values) throw Error('Missing leg curve');
  Object.assign(clip.samplers[sampler], {
    input: clock,
    output: store(values, 'VEC4', times.length),
  });
}
const json = Buffer.from(JSON.stringify(doc));
const header = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 32)]);
const integers = (...values) => Buffer.from(Uint32Array.from(values).buffer);
const length = doc.buffers[0].byteLength;
writeFileSync(
  target,
  Buffer.concat([
    integers(0x46546c67, 2, 28 + header.length + length, header.length, 0x4e4f534a),
    header,
    integers(length, 0x004e4942),
    ...chunks,
  ]),
);
execFileSync('python3', [fileURLToPath(new URL('./pack_body.py', import.meta.url)), target], {
  stdio: 'inherit',
});
