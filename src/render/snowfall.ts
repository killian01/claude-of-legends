// The Snowfall as it is drawn over the Star Orchard (CONTEXT.md: Snowfall;
// docs/design/snowfall.md): the flakes in the air around the camera, the
// snowdrifts along the lanes, full or taken, and the ball at the side of
// whoever holds one. The snow that lies on the map is snow_cover.ts's. Four
// draws in all, their buffers made once. Presentation only.

import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { DriftView } from '../sim/snowfall';
import type { GroundHeight } from './terrain';

export const FLAKES = 1300;
const FLAKES_LEAN = 320;
// The box of air the flakes fill, around what the camera looks at.
const AIR = new THREE.Vector3(46, 22, 46);
const HOLDERS = 10;
// Seconds a drift takes to sink when taken, and to fill again.
const SINK_S = 0.18;
const RISE_S = 0.9;
// What is left of a mound whose snow was taken.
const SPENT = 0.2;

const flakeVertex = /* glsl */ `
uniform float time;
uniform vec3 around;
uniform vec3 air;
uniform float pixels;
attribute vec4 fall;
varying float vSeen;
void main() {
  vec3 p = position * air;
  p.x += time * 0.9 + sin( time * fall.y + fall.z ) * 0.55;
  p.z += cos( time * fall.y * 0.8 + fall.z ) * 0.45;
  p.y -= time * fall.x;
  p = around + mod( p - around, air ) - vec3( air.x * 0.5, 0.0, air.z * 0.5 );
  vec4 seen = modelViewMatrix * vec4( p, 1.0 );
  gl_Position = projectionMatrix * seen;
  gl_PointSize = clamp( pixels * fall.w / -seen.z, 1.5, 16.0 );
  float rise = ( p.y - around.y ) / air.y;
  vSeen = smoothstep( 0.0, 0.08, rise ) * ( 1.0 - smoothstep( 0.8, 1.0, rise ) );
}
`;
const flakeFragment = /* glsl */ `
varying float vSeen;
void main() {
  float r = length( gl_PointCoord - 0.5 ) * 2.0;
  float a = ( 1.0 - smoothstep( 0.35, 1.0, r ) ) * vSeen * 0.85;
  if ( a < 0.02 ) discard;
  gl_FragColor = vec4( 0.93, 0.97, 1.0, a );
}
`;

// A lump of packed snow: a ball whose surface is pushed in and out a little.
export function lumpGeometry(radius: number, detail: number, rough: number): THREE.BufferGeometry {
  const ball = new THREE.SphereGeometry(radius, detail * 2, detail);
  ball.deleteAttribute('uv');
  ball.deleteAttribute('normal');
  // Welded where the sphere closes, or the light would show a seam there.
  const g = mergeVertices(ball);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const [x, y, z] = [pos.getX(i) / radius, pos.getY(i) / radius, pos.getZ(i) / radius];
    const push =
      Math.sin(x * 4.1 + z * 2.3) * Math.cos(y * 3.7 - z * 1.9) * 0.6 +
      Math.sin(x * 9.3 - y * 7.7 + z * 8.1) * 0.4;
    const k = 1 + push * rough;
    pos.setXYZ(i, x * radius * k, y * radius * k, z * radius * k);
  }
  g.computeVertexNormals();
  return g;
}

// The mound: a wide low heap with a wavering edge, two shoulders on it.
function moundGeometry(): THREE.BufferGeometry {
  const rings = 9;
  const around = 40;
  const pos: number[] = [0, 0.74, 0];
  const index: number[] = [];
  for (let r = 1; r <= rings; r++) {
    const t = r / rings;
    for (let a = 0; a < around; a++) {
      const w = (a / around) * Math.PI * 2;
      const edge = 1.62 + 0.17 * Math.sin(w * 3 + 0.6) + 0.1 * Math.sin(w * 7 + 2);
      const heap = 0.74 * (1 - t * t) ** 1.15;
      const lumps = 0.09 * Math.sin(w * 2 + t * 5) * Math.sin(t * Math.PI);
      const y = r === rings ? -0.06 : heap + lumps;
      pos.push(Math.cos(w) * edge * t, y, Math.sin(w) * edge * t);
      const here = 1 + (r - 1) * around + a;
      const next = 1 + (r - 1) * around + ((a + 1) % around);
      if (r === 1) index.push(0, next, here);
      else index.push(here - around, next, here, here - around, next - around, next);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

// The balls piled on a full drift, ready to be taken: where, and how big.
const PILE: readonly (readonly [number, number, number, number])[] = [
  [-0.36, 0.72, 0.16, 0.34],
  [0.36, 0.7, 0.2, 0.32],
  [0.02, 0.74, -0.36, 0.33],
  [0.02, 1.18, 0.02, 0.33],
];

export interface SnowHolder {
  // The champion's drawn feet.
  at: THREE.Vector3;
  height: number;
}

export class Snowfall {
  readonly group = new THREE.Group();
  private readonly flakes: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly mounds: THREE.InstancedMesh;
  private readonly balls: THREE.InstancedMesh;
  private readonly held: THREE.InstancedMesh;
  // Each drift as drawn, 0 taken to 1 full.
  private readonly fill: number[] = [];
  private readonly at = new THREE.Matrix4();
  private readonly turn = new THREE.Quaternion();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly spot = new THREE.Vector3();
  private readonly size = new THREE.Vector3();
  private laid = false;

  constructor(
    private readonly drifts: readonly DriftView[],
    private readonly heightAt: GroundHeight,
  ) {
    const seeds = new Float32Array(FLAKES * 3);
    const falls = new Float32Array(FLAKES * 4);
    for (let i = 0; i < FLAKES; i++) {
      seeds.set([Math.random(), Math.random(), Math.random()], i * 3);
      falls.set(
        [
          1.5 + Math.random() * 1.6,
          0.5 + Math.random() * 1.1,
          Math.random() * 6.3,
          0.11 + Math.random() ** 3 * 0.22,
        ],
        i * 4,
      );
    }
    const air = new THREE.BufferGeometry();
    air.setAttribute('position', new THREE.BufferAttribute(seeds, 3));
    air.setAttribute('fall', new THREE.BufferAttribute(falls, 4));
    this.flakes = new THREE.Points(
      air,
      new THREE.ShaderMaterial({
        vertexShader: flakeVertex,
        fragmentShader: flakeFragment,
        uniforms: {
          time: { value: 0 },
          around: { value: new THREE.Vector3() },
          air: { value: AIR },
          pixels: { value: 800 },
        },
        transparent: true,
        depthWrite: false,
      }),
    );
    this.flakes.frustumCulled = false;
    // Over the fog's sheet: it snows on what the team does not see too.
    this.flakes.renderOrder = 8;

    const snow = new THREE.MeshStandardMaterial({
      color: 0xc6d6ec,
      roughness: 0.85,
      emissive: 0x2c4568,
      emissiveIntensity: 0.3,
    });
    this.mounds = new THREE.InstancedMesh(moundGeometry(), snow, drifts.length);
    this.mounds.receiveShadow = true;
    this.balls = new THREE.InstancedMesh(
      lumpGeometry(1, 11, 0.06),
      snow,
      drifts.length * PILE.length,
    );
    this.balls.castShadow = true;
    this.held = new THREE.InstancedMesh(this.balls.geometry, snow, HOLDERS);
    this.held.castShadow = true;
    this.held.count = 0;
    for (const m of [this.mounds, this.balls, this.held]) m.frustumCulled = false;
    this.group.name = 'snowfall';
    this.group.add(this.flakes, this.mounds, this.balls, this.held);
    for (const d of drifts) this.fill.push(d.full ? 1 : 0);
  }

  update(
    seconds: number,
    drifts: readonly DriftView[],
    focus: { x: number; z: number },
    holders: readonly SnowHolder[],
    options: { lean: boolean; pixels: number; now: number },
  ): void {
    const u = this.flakes.material.uniforms;
    u.time!.value = (options.now / 1000) % 3600;
    (u.around!.value as THREE.Vector3).set(focus.x, this.heightAt(focus.x, focus.z), focus.z);
    u.pixels!.value = options.pixels;
    this.flakes.geometry.setDrawRange(0, options.lean ? FLAKES_LEAN : FLAKES);
    this.stepDrifts(seconds, drifts);
    const n = Math.min(holders.length, HOLDERS);
    for (let i = 0; i < n; i++) {
      const h = holders[i]!;
      const w = options.now / 900 + i * 2.1;
      this.turn.setFromAxisAngle(this.up, w);
      this.at.compose(
        this.spot.set(
          h.at.x + Math.cos(w) * 0.95,
          h.at.y + h.height * 0.62 + Math.sin(w * 2) * 0.08,
          h.at.z + Math.sin(w) * 0.95,
        ),
        this.turn,
        this.size.setScalar(0.27),
      );
      this.held.setMatrixAt(i, this.at);
    }
    this.held.count = n;
    if (n > 0) this.held.instanceMatrix.needsUpdate = true;
  }

  // Written again only while one of them sinks or fills.
  private stepDrifts(seconds: number, drifts: readonly DriftView[]): void {
    let moved = !this.laid;
    drifts.forEach((d, i) => {
      const was = this.fill[i] ?? 0;
      const step = d.full ? seconds / RISE_S : -seconds / SINK_S;
      const now = Math.max(0, Math.min(1, was + step));
      if (now !== was) moved = true;
      this.fill[i] = now;
    });
    if (!moved) return;
    this.laid = true;
    const { spot, size: scale } = this;
    this.drifts.forEach((d, i) => {
      const f = this.fill[i]!;
      const y = this.heightAt(d.x, d.z);
      this.turn.setFromAxisAngle(this.up, i * 1.9);
      const heap = SPENT + (1 - SPENT) * f;
      this.at.compose(spot.set(d.x, y, d.z), this.turn, scale.set(1, heap, 1));
      this.mounds.setMatrixAt(i, this.at);
      PILE.forEach(([px, py, pz, r], k) => {
        const c = Math.cos(i * 1.9);
        const s = Math.sin(i * 1.9);
        const grown = r * f;
        spot.set(d.x + px * c + pz * s, y + py * heap, d.z - px * s + pz * c);
        this.at.compose(spot, this.turn, scale.setScalar(Math.max(grown, 1e-4)));
        this.balls.setMatrixAt(i * PILE.length + k, this.at);
      });
    });
    this.mounds.instanceMatrix.needsUpdate = true;
    this.balls.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.flakes.geometry.dispose();
    this.flakes.material.dispose();
    this.mounds.geometry.dispose();
    this.balls.geometry.dispose();
    (this.mounds.material as THREE.Material).dispose();
    for (const m of [this.mounds, this.balls, this.held]) m.dispose();
  }
}
