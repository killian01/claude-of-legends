// A snowdrift's matter (CONTEXT.md: Snowdrift): the heap, uneven and running
// thin over the paving, the packed balls sunk in it, and the snow both are
// made of: grained, blue where it is in shade, with a few crystals catching
// the light. Built once, drawn by snowfall.ts. Presentation only.

import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// The balls sunk in a full drift, ready to be taken: where, and how big.
export const PILE: readonly (readonly [number, number, number, number])[] = [
  [-0.5, 0.6, 0.3, 0.33],
  [0.3, 0.62, 0.42, 0.29],
  [0.44, 0.63, -0.26, 0.34],
  [-0.22, 0.66, -0.36, 0.3],
  [-0.03, 0.97, 0.05, 0.32],
];

const hash = (x: number, y: number, z: number): number => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const ease = (t: number): number => t * t * (3 - 2 * t);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

// Soft noise in space, -1 to 1.
function noise(x: number, y: number, z: number): number {
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const [u, v, w] = [ease(x - i), ease(y - j), ease(z - k)];
  const row = (b: number, c: number) => mix(hash(i, j + b, k + c), hash(i + 1, j + b, k + c), u);
  return mix(mix(row(0, 0), row(1, 0), v), mix(row(0, 1), row(1, 1), v), w) * 2 - 1;
}
const lumps = (x: number, y: number, z: number): number =>
  noise(x, y, z) * 0.6 +
  noise(x * 2.3 + 7, y * 2.3, z * 2.3) * 0.28 +
  noise(x * 5, y * 5, z * 5) * 0.12;

// White in the open, blue in the hollows.
function paint(g: THREE.BufferGeometry, open: (x: number, y: number, z: number) => number): void {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const color = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const o = Math.max(0, Math.min(1, open(pos.getX(i), pos.getY(i), pos.getZ(i))));
    color.set([mix(0.5, 1, o), mix(0.62, 1, o), mix(0.82, 1, o)], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(color, 3));
}

// A ball pressed by hand: flattened here and there, never round.
export function packedBall(): THREE.BufferGeometry {
  const ball = new THREE.SphereGeometry(1, 26, 16);
  ball.deleteAttribute('uv');
  ball.deleteAttribute('normal');
  // Welded where the sphere closes, or the light would show a seam there.
  const g = mergeVertices(ball);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    const k = 1 + lumps(x * 1.5 + 3, y * 1.5, z * 1.5) * 0.3;
    pos.setXYZ(i, x * k * 1.04, y * k * 0.93, z * k);
  }
  g.computeVertexNormals();
  paint(g, (_x, y) => 0.62 + y * 0.6);
  return g;
}

// The heap: steep at its middle, thin and ragged at its foot, lumps on it.
export function heapGeometry(): THREE.BufferGeometry {
  const rings = 20;
  const around = 60;
  const pos: number[] = [0, 0.74, 0];
  const index: number[] = [];
  for (let r = 1; r <= rings; r++) {
    const t = r / rings;
    for (let a = 0; a < around; a++) {
      const w = (a / around) * Math.PI * 2;
      const [cx, cz] = [Math.cos(w), Math.sin(w)];
      const edge = 1.8 + 0.34 * noise(cx * 1.6 + 5, 0, cz * 1.6) + 0.16 * noise(cx * 5, 3, cz * 5);
      const [x, z] = [cx * edge * t, cz * edge * t];
      const body = (1 - ease(t)) * 0.74 + (1 - t) * 0.06;
      const rough = lumps(x * 2, 1.7, z * 2) * 0.3 * Math.min(1, (1 - t) * 2.6);
      pos.push(x, r === rings ? -0.06 : Math.max(0.015, body + rough), z);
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
  paint(g, (x, y, z) => {
    let o = 0.86 + lumps(x * 2, 1.7, z * 2) * 0.7;
    // The snow darkens where a ball is pressed into it.
    for (const [px, py, pz, r] of PILE) {
      const gap = Math.hypot(x - px, y - py, z - pz) - r;
      o -= 0.5 * Math.max(0, 1 - Math.max(0, gap) / 0.2);
    }
    return o;
  });
  return g;
}

const GRAIN_PARS = /* glsl */ `
varying vec3 vDriftAt;
float driftHash( vec3 p ) {
  p = fract( p * 0.3183099 + vec3( 0.71, 0.113, 0.419 ) );
  p *= 17.0;
  return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) );
}
float driftNoise( vec3 x ) {
  vec3 i = floor( x );
  vec3 f = fract( x );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix(
    mix( mix( driftHash( i ), driftHash( i + vec3( 1, 0, 0 ) ), f.x ),
         mix( driftHash( i + vec3( 0, 1, 0 ) ), driftHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
    mix( mix( driftHash( i + vec3( 0, 0, 1 ) ), driftHash( i + vec3( 1, 0, 1 ) ), f.x ),
         mix( driftHash( i + vec3( 0, 1, 1 ) ), driftHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
}
float driftHeight( vec3 p ) {
  return driftNoise( p * 6.0 ) * 0.5 + driftNoise( p * 19.0 + 4.0 ) * 0.28 + driftNoise( p * 47.0 ) * 0.22;
}
`;
// The grain leans the normal as a bump map does, its height read again one
// pixel over each way, and fades with distance before it could shimmer.
const GRAIN_BODY = /* glsl */ `
float driftNear = 1.0 - smoothstep( 14.0, 40.0, length( vViewPosition ) );
float driftGrain = driftHeight( vDriftAt );
{
  vec3 sx = dFdx( -vViewPosition );
  vec3 sy = dFdy( -vViewPosition );
  vec3 r1 = cross( sy, normal );
  vec3 r2 = cross( normal, sx );
  float det = dot( sx, r1 );
  float hx = driftHeight( vDriftAt + dFdx( vDriftAt ) ) - driftGrain;
  float hy = driftHeight( vDriftAt + dFdy( vDriftAt ) ) - driftGrain;
  vec3 lean = sign( det ) * ( hx * r1 + hy * r2 ) * 0.058 * driftNear;
  normal = normalize( abs( det ) * normal - lean );
}
diffuseColor.rgb *= mix( vec3( 0.84, 0.90, 0.98 ), vec3( 1.05 ), smoothstep( 0.25, 0.7, driftGrain ) );
// From the match's height it stands out blue on the whitened paving.
diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.58, 0.74, 1.0 ), smoothstep( 10.0, 17.0, length( vViewPosition ) ) );
`;
const GRAIN_GLINT = /* glsl */ `
{
  vec3 cell = floor( vDriftAt * 42.0 );
  float lit = step( 0.985, driftHash( cell ) );
  float soft = 1.0 - smoothstep( 0.12, 0.5, length( fract( vDriftAt * 42.0 ) - 0.5 ) );
  totalEmissiveRadiance += vec3( 0.8, 0.92, 1.1 ) * lit * soft * driftNear;
}
`;

export function snowMatter(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    color: 0xdfe6f0,
    vertexColors: true,
    roughness: 0.8,
    emissive: 0x3a4a60,
    emissiveIntensity: 0.18,
  });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'varying vec3 vDriftAt;\nvoid main() {')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
vDriftAt = transformed;
#ifdef USE_INSTANCING
  // Each at its own size and its own place in the grain.
  vDriftAt = transformed * length( instanceMatrix[ 0 ].xyz ) + vec3( float( gl_InstanceID ) * 3.7 );
#endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${GRAIN_PARS}\nvoid main() {`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${GRAIN_BODY}`)
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>\n${GRAIN_GLINT}`,
      );
  };
  m.customProgramCacheKey = () => 'snow-drift';
  return m;
}
