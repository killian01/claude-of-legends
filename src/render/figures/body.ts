import * as THREE from 'three';
import model from './cast.json';
import { readFigure } from './mesh';

type Part = keyof typeof model.models;
type Joint = 'mask' | 'shell' | 'paw';
type Small = Exclude<Part, Joint>;
// Half a stride in metres. The distance phase drives the feet, so a charge
// or a slow changes cadence without resetting which foot carries the weight.
const pace: Record<Small, number> = {
  melee: 0.197,
  caster: 0.178,
  siege: 0.164,
  vanguard: 0.275,
  spinecrest: 0.244,
  brackenlings: 0.157,
  barkmaw: 0.307,
};
const pooled = new Map<string, THREE.BufferGeometry>();
const rests = new Map<Small, Float32Array>();

// Follow the supporting foot, shoulder and flank through a fall. Bake
// the lowest vertex once per silhouette instead of scanning a wave on
// every frame. Yaw is applied last and cannot change the contact height.
const SAMPLES = 24;
function tilt(t: number) {
  return 0.19 * t + 0.25 * Math.sin(Math.PI * t);
}
function roll(t: number) {
  return 1.48 * t * t;
}
function floorCurve(part: Small, geometry: THREE.BufferGeometry) {
  const cached = rests.get(part);
  if (cached) return cached;
  const curve = new Float32Array(SAMPLES + 1);
  const p = geometry.getAttribute('position');
  for (let i = 1; i <= SAMPLES; i++) {
    const t = i / SAMPLES;
    const x = Math.sin(roll(t)) * Math.cos(tilt(t));
    const y = Math.cos(roll(t)) * Math.cos(tilt(t));
    const z = -Math.sin(tilt(t));
    let low = 0;
    for (let k = 0; k < p.count; k++) {
      low = Math.min(low, x * p.getX(k) + y * p.getY(k) + z * p.getZ(k));
    }
    curve[i] = -low;
  }
  rests.set(part, curve);
  return curve;
}

function articulate(part: Small, geo: THREE.BufferGeometry, joints: Uint8Array) {
  const positions = geo.getAttribute('position');
  const step = new Float32Array(positions.count * 3);
  const upA = new Float32Array(step.length);
  const upB = new Float32Array(step.length);
  const strike = new Float32Array(step.length);
  const shoulder = new Float32Array(step.length);
  const reach = pace[part];
  const siege = part === 'siege';
  const caster = part === 'caster';
  for (let i = 0; i < positions.count; i++) {
    const p = i * 3;
    const g = joints[i]!;
    const x = positions.getX(i);
    const y = positions.getY(i);
    const z = positions.getZ(i);
    if (g === 1 || g === 2) {
      // Keep the hip attached at the top of each greave.
      const bend = 1 - Math.min(0.82, y / (reach * 4.4));
      const side = siege ? Math.sign(z) * (g === 1 ? 1 : -1) : g === 1 ? 1 : -1;
      step[p + 2] = side * reach * bend;
      (side === 1 ? upA : upB)[p + 1] = reach * 0.68 * bend;
      continue;
    }
    const arm = g === 3 || g === 4;
    const head = g === 5;
    const tail = g === 6;
    step[p + 2] = arm ? (g === 3 ? -1 : 1) * reach * 0.6 : x * 0.062;
    step[p] = tail ? reach * 0.38 : head ? -0.019 : 0.018;
    shoulder[p + 1] = tail ? 0.061 : head ? 0.045 : 0.028;
    shoulder[p + 2] = tail ? -0.04 : head ? 0.024 : 0;
    // The siege crystal recoils. A caster raises the wand. A prowler
    // leads with its snout, while the forefeet remain on the ground.
    strike[p + 2] = arm
      ? siege
        ? -0.18
        : g === 4
          ? 0.38
          : 0.095
      : tail
        ? -0.12
        : head
          ? reach * 0.87
          : 0.086 * y;
    strike[p + 1] = arm ? (caster ? 0.176 : -0.069) : (head ? -0.072 : 0) - z * 0.055;
    strike[p] = arm ? -x * (siege ? 0 : 0.19) : 0;
  }
  // Three's default bounds sum the extremes of all five targets, as if
  // a planted toe and the tip of a crest could be the same vertex. Bound
  // each vertex over the actual weight intervals instead.
  const bounds = new THREE.Box3();
  const lo = new THREE.Vector3(),
    hi = new THREE.Vector3();
  for (let i = 0; i < positions.count; i++) {
    lo.fromBufferAttribute(positions, i);
    hi.copy(lo);
    for (let k = 0; k < 3; k++) {
      const p = 3 * i + k;
      const arm = strike[p]!;
      const swing = Math.abs(step[p]!);
      const lift = upA[p]! + upB[p]! + shoulder[p]!;
      lo.setComponent(k, lo.getComponent(k) - swing + Math.min(-0.22 * arm, arm));
      hi.setComponent(k, hi.getComponent(k) + swing + lift + Math.max(-0.22 * arm, arm));
    }
    bounds.expandByPoint(lo);
    bounds.expandByPoint(hi);
  }
  geo.boundingBox = bounds;
  geo.boundingSphere = bounds.getBoundingSphere(new THREE.Sphere());
  geo.morphTargetsRelative = true;
  geo.morphAttributes.position = [step, upA, upB, shoulder, strike].map(
    (a) => new THREE.BufferAttribute(a, 3),
  );
}

function mesh(part: Part, team = 0) {
  const key = `${part}:${team}`;
  let geometry = pooled.get(key);
  if (!geometry) {
    const { geo, joints } = readFigure(model.models[part], model.palette, team);
    if (part !== 'shell' && part !== 'mask' && part !== 'paw') articulate(part, geo, joints);
    geometry = geo;
    pooled.set(key, geometry);
  }
  const body = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true }));
  body.userData.sharedGeo = true;
  body.castShadow = true;
  return body;
}

export function wardenPart(part: Joint) {
  return mesh(part);
}

export function smallBody(part: Small, id: number, team = 0) {
  const body = mesh(part, team);
  const curve = floorCurve(part, body.geometry);
  body.rotation.order = 'YXZ';
  const weights = body.morphTargetInfluences!;
  const offset = (id || 0) * 2.39996;
  const rate = 1 / (0.0035 * 1000 * pace[part]);
  function pose(now: number, phase: number, walk: number, strike: number, fall = 0) {
    const t = phase * rate;
    const stride = walk * Math.max(0, 1 - fall * 3);
    const step = Math.sin(t) * stride;
    const lift = Math.cos(t) * stride;
    weights[0] = step;
    weights[1] = Math.max(0, lift);
    weights[2] = Math.max(0, -lift);
    weights[3] =
      (0.5 + 0.5 * Math.sin(now * 0.0034 + offset)) * (1 - walk) * (1 - fall) + Math.abs(lift);
    weights[4] = strike * (1 - fall);
    body.rotation.y = step * 0.053;
    body.rotation.z = step * 0.031 + roll(fall);
    body.rotation.x = tilt(fall);
    const sample = fall * SAMPLES;
    const i = Math.min(SAMPLES - 1, Math.floor(sample));
    body.position.y = THREE.MathUtils.lerp(curve[i]!, curve[i + 1]!, sample - i);
  }
  return { body, pose };
}
