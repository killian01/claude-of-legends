// The Stillward on the screen (CONTEXT.md; docs/design/stillward.md): a dome of
// still air turned to glass, at the sim's own radius, over whoever holds one.
// Clear in the middle so the fight inside reads, bright at its rim, veined
// like a leaf, with a band on the ground that says where to step in. It
// snaps up from the feet, its veins light round each shot it stops, and it
// thins out over its last moments. Its side is in its color: the viewer's own
// cold green, a foe's ember red. One draw a dome, one program for all.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { STILLWARD_RADIUS, STILLWARD_SECONDS } from '../sim/content/stillward';
import { SPRITE } from './vfx/sprites';
import type { VfxSystem } from './vfx/system';

export const RISE_MS = 200;
export const FADE_MS = 280;
export const RIPPLE_MS = 760;
// The shots whose ripples show at once on one dome.
export const RIPPLES = 4;
// Taller than it is wide: a champion is drawn some 4 m tall, and stands in it.
const HEIGHT = 1.52;
// The height a shot flies at, and breaks at.
const SHOT_Y = 1.3;

const OWN = { deep: 0x0c6f66, rim: 0x7dffe6, spark: 0xc8fff4 };
const FOE = { deep: 0x8a1f12, rim: 0xff8a5c, spark: 0xffd9c2 };

// What is left of a stopped shot: gold, going to ember.
const BLOW = { heart: 0xffc24a, ember: 0xf0641a };

export interface DomeHolder {
  id: number;
  at: THREE.Vector3;
  team: number;
  own: boolean;
}

// How tall the dome stands, `ageMs` old: past its height and back.
export function riseOf(ageMs: number): number {
  const t = Math.min(1, Math.max(0, ageMs / RISE_MS));
  const s = 1.7;
  return 1 + (s + 1) * (t - 1) ** 3 + s * (t - 1) ** 2;
}

// Where a shot last seen at `at`, flying as it did from `from`, meets the dome
// about `c` within its next step or so; null when it was not on its way in.
export function metEdge(
  from: { x: number; z: number },
  at: { x: number; z: number },
  c: { x: number; z: number },
): { x: number; z: number } | null {
  const [rx, rz] = [at.x - c.x, at.z - c.z];
  const [vx, vz] = [at.x - from.x, at.z - from.z];
  const speed = Math.hypot(vx, vz);
  const gap = Math.hypot(rx, rz) - STILLWARD_RADIUS;
  if (speed < 1e-4 || gap < -0.3) return null;
  const [dx, dz] = [vx / speed, vz / speed];
  const b = rx * dx + rz * dz;
  const under = b * b - (rx * rx + rz * rz - STILLWARD_RADIUS ** 2);
  if (b >= 0 || under < 0) return null;
  const far = Math.max(0, -b - Math.sqrt(under));
  if (far > speed * 1.6 + 0.3) return null;
  return { x: at.x + dx * far, z: at.z + dz * far };
}

const VERTEX = /* glsl */ `
attribute float ground;
uniform float uRise;
varying vec3 vAt;
varying vec3 vView;
varying vec3 vN;
varying float vGround;
void main() {
  vAt = position;
  vGround = ground;
  vec3 p = position;
  p.y *= mix( uRise, 1.0, ground );
  vec4 mv = modelViewMatrix * vec4( p, 1.0 );
  vView = - mv.xyz;
  vN = normalMatrix * normal;
  gl_Position = projectionMatrix * mv;
}
`;

// Veins: the borders of the cells of a jittered grid on the unit sphere.
const FRAGMENT = /* glsl */ `
uniform vec3 uDeep;
uniform vec3 uRim;
uniform float uTime;
uniform float uFade;
uniform float uFlash;
uniform vec4 uHits[ ${RIPPLES} ];
varying vec3 vAt;
varying vec3 vView;
varying vec3 vN;
varying float vGround;
vec3 cellAt( vec3 c ) {
  return fract( sin( vec3( dot( c, vec3( 127.1, 311.7, 74.7 ) ),
    dot( c, vec3( 269.5, 183.3, 246.1 ) ), dot( c, vec3( 113.5, 271.9, 124.6 ) ) ) ) * 43758.5453 );
}
float veins( vec3 p ) {
  vec3 base = floor( p );
  vec3 f = fract( p );
  float a = 8.0;
  float b = 8.0;
  for ( int i = -1; i <= 1; i ++ )
    for ( int j = -1; j <= 1; j ++ )
      for ( int k = -1; k <= 1; k ++ ) {
        vec3 g = vec3( float( i ), float( j ), float( k ) );
        vec3 r = g + cellAt( base + g ) * 0.8 - f;
        float d = dot( r, r );
        if ( d < a ) { b = a; a = d; } else if ( d < b ) b = d;
      }
  return 1.0 - smoothstep( 0.0, 0.11, sqrt( b ) - sqrt( a ) );
}
void main() {
  float reach = ${STILLWARD_RADIUS.toFixed(2)};
  float light = 0.0;
  for ( int i = 0; i < ${RIPPLES}; i ++ ) {
    float age = uHits[ i ].w;
    if ( age >= 1.0 ) continue;
    float d = distance( vAt, uHits[ i ].xyz );
    float ring = 1.0 - smoothstep( 0.0, 0.8, abs( d - age * 4.2 ) );
    float core = 1.0 - smoothstep( 0.0, 1.5, d );
    // Cracks of light, fanned out from the blow on the glass.
    vec3 off = vAt - uHits[ i ].xyz;
    vec3 side = normalize( vec3( uHits[ i ].z, 0.0, - uHits[ i ].x ) );
    float spoke = atan( off.y, dot( off, side ) );
    float crack = pow( abs( cos( spoke * 4.5 + sin( d * 5.0 ) * 0.5 ) ), 26.0 );
    crack *= 1.0 - smoothstep( 0.5, 2.3, d );
    light += ( ring * 1.5 + core * 2.4 + crack * 2.6 ) * ( 1.0 - age );
  }
  vec3 color;
  float alpha;
  if ( vGround > 0.5 ) {
    float r = length( vAt.xz );
    float edge = 1.0 - smoothstep( 0.06, 0.16, abs( r - reach ) );
    // A dark line round the bright one, so the edge reads on snow too.
    float line = 1.0 - smoothstep( 0.2, 0.34, abs( r - reach ) );
    float inner = smoothstep( reach - 1.1, reach, r ) * step( r, reach );
    alpha = max( max( edge * 0.95, line * 0.62 ), inner * 0.5 ) + light * 0.25;
    color = mix( uDeep * ( 1.0 - 0.6 * line ), uRim, clamp( edge + light, 0.0, 1.0 ) );
  } else {
    float facing = abs( dot( normalize( vN ), normalize( vView ) ) );
    float rim = pow( 1.0 - facing, 2.4 );
    float vein = veins( vAt * 1.15 );
    float low = 1.0 - smoothstep( 0.0, 1.5, vAt.y );
    float sweep = 1.0 - smoothstep( 0.0, 0.3, abs( fract( uTime * 0.7 ) * 5.6 - vAt.y - 0.3 ) );
    float lit = rim + light + uFlash;
    alpha = 0.12 + rim * 0.72 + low * 0.16
      + vein * ( 0.3 + rim * 0.5 + sweep * 0.3 + light * 1.5 + uFlash * 0.6 ) + light * 0.55
      + uFlash * 0.18;
    color = mix( uDeep, uRim, clamp( lit * 0.8 + vein * 0.55, 0.0, 1.0 ) );
    color = mix( color, vec3( 1.0 ), clamp( light * 0.55 + rim * rim * 0.35, 0.0, 0.85 ) );
  }
  gl_FragColor = vec4( color, clamp( alpha, 0.0, 0.94 ) * uFade );
  #include <colorspace_fragment>
}
`;

let shared: THREE.BufferGeometry | null = null;

// The dome and its foot band in one geometry, shared by every dome.
export function domeGeometry(): THREE.BufferGeometry {
  if (shared) return shared;
  const mark = (g: THREE.BufferGeometry, ground: number): THREE.BufferGeometry => {
    const n = g.getAttribute('position').count;
    g.setAttribute('ground', new THREE.BufferAttribute(new Float32Array(n).fill(ground), 1));
    return g;
  };
  const dome = new THREE.SphereGeometry(STILLWARD_RADIUS, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2);
  dome.scale(1, HEIGHT, 1);
  const band = new THREE.RingGeometry(STILLWARD_RADIUS - 1.1, STILLWARD_RADIUS + 0.36, 64, 2);
  band.rotateX(-Math.PI / 2);
  band.translate(0, 0.07, 0);
  const merged = mergeGeometries([mark(band, 1), mark(dome, 0)]);
  if (!merged) throw new Error('the Stillward dome did not merge');
  shared = merged;
  return shared;
}

export function domeMaterial(own: boolean): THREE.ShaderMaterial {
  const side = own ? OWN : FOE;
  return new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    uniforms: {
      uDeep: { value: new THREE.Color(side.deep) },
      uRim: { value: new THREE.Color(side.rim) },
      uTime: { value: 0 },
      uRise: { value: 0 },
      uFade: { value: 1 },
      uFlash: { value: 0 },
      uHits: { value: Array.from({ length: RIPPLES }, () => new THREE.Vector4(0, 0, 0, 1)) },
    },
  });
}

interface Dome {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  team: number;
  own: boolean;
  bornAt: number;
  // Set once its holder lost it: it goes from there.
  endedAt: number | null;
  hits: { x: number; y: number; z: number; at: number }[];
}

export class StillwardDomes {
  readonly group = new THREE.Group();
  private readonly domes = new Map<number, Dome>();
  // When each champion last raised one.
  private readonly raisedAt = new Map<number, number>();

  // `play` sounds one of the dome's two calls (game/sfx.ts) at a place. They
  // are no casts: a sigil's whoosh is one, of the same frame, and one cast
  // silences the next.
  constructor(
    private readonly play: (name: 'still_raise' | 'still_break', x: number, z: number) => void,
  ) {
    // Each dome is laid over its holder every frame, so the planet's chart,
    // when it moves, must not carry their group as well.
    this.group.userData.chartFixed = true;
  }

  // Every dome over its holder this frame. The first frame of one is its
  // raise: sound, dust thrown out along the ground, motes drawn up.
  update(holders: readonly DomeHolder[], now: number, fx: VfxSystem): void {
    const held = new Set<number>();
    for (const h of holders) {
      held.add(h.id);
      let dome = this.domes.get(h.id);
      if (dome && (dome.endedAt !== null || dome.own !== h.own)) {
        this.drop(h.id, dome);
        dome = undefined;
      }
      if (!dome) {
        // One that comes back in sight is the one that went up, not a new one.
        const last = this.raisedAt.get(h.id);
        const known =
          last !== undefined && now - last < STILLWARD_SECONDS * 1000 + 200 ? last : undefined;
        const mesh = new THREE.Mesh(domeGeometry(), domeMaterial(h.own));
        mesh.frustumCulled = false;
        mesh.renderOrder = 4;
        dome = { mesh, team: h.team, own: h.own, bornAt: known ?? now, endedAt: null, hits: [] };
        this.domes.set(h.id, dome);
        this.group.add(mesh);
        if (known === undefined) {
          this.raisedAt.set(h.id, now);
          this.play('still_raise', h.at.x, h.at.z);
          raise(fx, h.at, h.own);
        }
      }
      dome.mesh.position.copy(h.at);
    }
    for (const [id, dome] of this.domes) {
      if (!held.has(id) && dome.endedAt === null) dome.endedAt = now;
      if (dome.endedAt !== null && now - dome.endedAt >= FADE_MS) {
        this.drop(id, dome);
        continue;
      }
      this.paint(dome, now);
    }
  }

  // A shot of `team` that ended, last seen at `at` and before that at `from`:
  // true when a dome of another side took it, its spark and ripple drawn there.
  stop(
    from: { x: number; z: number },
    at: { x: number; z: number },
    team: number,
    now: number,
    fx: VfxSystem,
  ): boolean {
    for (const dome of this.domes.values()) {
      if (dome.team === team) continue;
      if (dome.endedAt !== null && now - dome.endedAt > 80) continue;
      const c = dome.mesh.position;
      const met = metEdge(from, at, c);
      if (!met) continue;
      dome.hits.push({ x: met.x - c.x, y: SHOT_Y, z: met.z - c.z, at: now });
      if (dome.hits.length > RIPPLES) dome.hits.shift();
      this.play('still_break', met.x, met.z);
      shatter(fx, met.x, met.z, met.x - c.x, met.z - c.z, dome.own);
      return true;
    }
    return false;
  }

  dispose(): void {
    for (const [id, dome] of this.domes) this.drop(id, dome);
    this.group.removeFromParent();
  }

  private paint(dome: Dome, now: number): void {
    const u = dome.mesh.material.uniforms;
    const age = now - dome.bornAt;
    const left = STILLWARD_SECONDS * 1000 - age;
    u.uTime!.value = age / 1000;
    u.uRise!.value = Math.max(0.02, riseOf(age));
    u.uFlash!.value = Math.max(0, 1 - age / 420) ** 2;
    // Thinner and thinner over its last third of a second, then gone.
    const thin = dome.endedAt === null ? Math.min(1, 0.55 + Math.max(0, left) / 750) : 0.55;
    const out = dome.endedAt === null ? 1 : 1 - (now - dome.endedAt) / FADE_MS;
    u.uFade!.value = thin * Math.max(0, out);
    const hits = u.uHits!.value as THREE.Vector4[];
    for (let i = 0; i < RIPPLES; i++) {
      const h = dome.hits[i];
      if (h) hits[i]!.set(h.x, h.y, h.z, Math.min(1, (now - h.at) / RIPPLE_MS));
      else hits[i]!.w = 1;
    }
  }

  private drop(id: number, dome: Dome): void {
    dome.mesh.removeFromParent();
    dome.mesh.material.dispose();
    this.domes.delete(id);
  }
}

function raise(fx: VfxSystem, at: THREE.Vector3, own: boolean): void {
  const c = own ? OWN : FOE;
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2;
    const [cos, sin] = [Math.cos(a), Math.sin(a)];
    fx.particles.spawn({
      x: at.x + cos * (STILLWARD_RADIUS - 0.4),
      y: 0.15,
      z: at.z + sin * (STILLWARD_RADIUS - 0.4),
      vx: cos * 1.6,
      vy: 1.2 + (i % 3) * 0.8,
      vz: sin * 1.6,
      life: 0.45 + (i % 4) * 0.06,
      size0: 0.34,
      size1: 0.06,
      color0: c.spark,
      color1: c.rim,
      alpha0: 0.9,
      sprite: SPRITE.fleck,
    });
  }
}

// The shot broken on the glass: a flash, and its pieces thrown back out.
function shatter(
  fx: VfxSystem,
  x: number,
  z: number,
  outX: number,
  outZ: number,
  own: boolean,
): void {
  const c = own ? OWN : FOE;
  const n = Math.hypot(outX, outZ) || 1;
  const [ox, oz] = [outX / n, outZ / n];
  fx.particles.spawn({
    x,
    y: SHOT_Y,
    z,
    life: 0.26,
    size0: 3,
    size1: 0.8,
    color0: 0xffffff,
    color1: c.rim,
    alpha0: 0.95,
    sprite: SPRITE.glow,
  });
  // A golden heart in the flash, so the blow reads on snow and pale stone.
  fx.particles.spawn({
    x: x + ox * 0.15,
    y: SHOT_Y,
    z: z + oz * 0.15,
    life: 0.34,
    size0: 1.7,
    size1: 2.6,
    color0: BLOW.heart,
    color1: BLOW.ember,
    alpha0: 0.9,
    sprite: SPRITE.glow,
  });
  for (let i = 0; i < 26; i++) {
    const side = (i / 25 - 0.5) * 3.2;
    const speed = 3.5 + ((i * 7) % 5) * 1.3;
    const hot = i % 3 !== 0;
    fx.particles.spawn({
      x,
      y: SHOT_Y,
      z,
      vx: (ox - oz * side) * speed,
      vy: 0.5 + ((i * 5) % 7) * 0.9,
      vz: (oz + ox * side) * speed,
      gravity: 9,
      life: 0.4 + (i % 4) * 0.1,
      size0: hot ? 0.26 : 0.4,
      size1: 0.04,
      color0: hot ? BLOW.heart : c.spark,
      color1: hot ? BLOW.ember : c.rim,
      alpha0: 1,
      sprite: SPRITE.fleck,
    });
  }
}

// One of each for the warm-up (warm_samples.ts), its program linked before
// the first is raised.
export function stillwardWarmArt(): {
  root: THREE.Object3D;
  age(): void;
  dispose(): void;
} {
  const material = domeMaterial(true);
  return {
    root: new THREE.Mesh(domeGeometry(), material),
    age: () => undefined,
    dispose: () => material.dispose(),
  };
}
