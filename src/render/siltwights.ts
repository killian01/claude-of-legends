// Sabran's dead on the screen (CONTEXT.md: Siltwight, Mourner): every one of
// them, of both sides, is one instance of one model
// (scripts/build_siltwights.py) drawn in one call, its climb, walk, strike
// and crumble read from a small texture in the vertex shader, so none has a
// skeleton. A second call lays the glow of their shards, a third their
// health bars, and on a low quality rung a fourth the flat cut-outs of the
// far ones (siltwight_flat.ts). A wight keeps being drawn here while it crumbles, after the
// sim has let it go. Presentation only.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  BLEND_MS,
  clipMs,
  gone,
  type Pose,
  poseOf,
  readAnim,
  seedOf,
  shardLight,
  type WightAnim,
  type WightDoing,
} from './siltwight_clips';
import { flatGeometry, flatMaterial, markWhole } from './siltwight_flat';
import { toonifyMaterials } from './toon';
import type { ChartRemap } from './vfx/chart_shift';

export const SILTWIGHT_URL = '/models/creatures/siltwight.glb';

// The light of the dead by whose they are, as the viewer sees it: the cold
// blue of the grave-glass on their own side, a red one on a foe's.
export const DEAD_LIGHT: readonly number[] = [0x46c4ff, 0xff5a40];

// How large a plain wight and a Mourner stand: the Mourner 1.5 times as tall
// and broader.
export const PLAIN_SIZE = { wide: 1.08, tall: 1.08 } as const;
export const MOURNER_SIZE = { wide: 1.74, tall: 1.62 } as const;

// Every wight a map can hold at once (the sim's budget of 96) with room for
// those still crumbling.
export const WIGHT_ROOM = 192;

// The light one of the dead gives off, as the viewer sees it.
function lightOf(w: { look: 0 | 1; light?: number }): number {
  return (w.look === 0 ? w.light : undefined) ?? DEAD_LIGHT[w.look]!;
}

function sizeVariation(seed: number): number {
  return 0.93 + seed * 0.14;
}

export interface WightModel {
  geometry: THREE.BufferGeometry;
  map: THREE.Texture | null;
  anim: WightAnim;
  // The same body in about a third of the triangles, for a small screen.
  light?: THREE.BufferGeometry;
}

// The model's parts read off the loaded file.
export function wightModel(root: THREE.Object3D): WightModel {
  let found: WightModel | null = null;
  let light: THREE.BufferGeometry | undefined;
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && /Low$/.test(mesh.name)) light = withParts(mesh.geometry);
  });
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (found || !mesh.isMesh) return;
    const json = (mesh.userData.siltwight ?? mesh.parent?.userData.siltwight) as string | undefined;
    const part = mesh.geometry.getAttribute('_wight');
    if (!json || !part) return;
    const geometry = withParts(mesh.geometry);
    const material = mesh.material as THREE.MeshStandardMaterial;
    found = { geometry, light, map: material.map ?? null, anim: readAnim(json) };
  });
  if (!found) throw new Error('the Siltwight file holds no wight');
  return found;
}

function withParts(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const geometry = source.clone();
  geometry.setAttribute('wPart', geometry.getAttribute('_wight'));
  geometry.deleteAttribute('_wight');
  return geometry;
}

let model: WightModel | null = null;
let loading: Promise<void> | null = null;

export function preloadSiltwight(): Promise<void> {
  loading ??= new GLTFLoader()
    .loadAsync(SILTWIGHT_URL)
    .then((gltf) => {
      model = wightModel(gltf.scene);
    })
    .catch((error: unknown) => {
      console.warn('The Siltwight failed to load:', error);
    });
  return loading;
}

export function loadedSiltwight(): WightModel | null {
  if (!model) void preloadSiltwight();
  return model;
}

// One wight as the match draws it this frame.
export interface WightShown {
  x: number;
  y: number;
  z: number;
  yaw: number;
  mourner: boolean;
  // 0 the viewer's side, 1 a foe's.
  look: 0 | 1;
  // The light of its master's earned skin, worn on the viewer's side alone:
  // a foe's dead stay red whatever their master wears.
  light?: number;
  moving: boolean;
  speed: number;
  dtMs: number;
  // Its health bar, shown while it is hurt; null for none.
  bar: { fill: number; color: number } | null;
}

interface Wight extends WightDoing, Omit<WightShown, 'moving' | 'speed' | 'dtMs' | 'bar'> {
  moving: boolean;
  bar: WightShown['bar'];
  // The clip it showed last and the frame it left, to ease into the next.
  pose: Pose | null;
  left: { frame: number; at: number } | null;
  // Drawn with its body, not as a flat cut-out.
  whole?: boolean;
}

// What the field tells of, for the earth thrown up and the bone that falls.
export interface WightBeats {
  rose?(x: number, z: number, mourner: boolean, look: 0 | 1): void;
  broke?(x: number, z: number, mourner: boolean, look: 0 | 1): void;
}

// ------------------------------------------------------------- materials

const VERTEX_PARS = /* glsl */ `
attribute vec3 wPart;
attribute vec4 wFrames;
attribute vec4 wGlow;
uniform highp sampler2D wAnim;
varying vec4 vWightGlow;
vec4 wRow0;
vec4 wRow1;
vec4 wRow2;
vec4 wightRow( int row ) {
  int x = int( wPart.x + 0.5 ) * 3 + row;
  vec4 a = texelFetch( wAnim, ivec2( x, int( wFrames.x + 0.5 ) ), 0 );
  vec4 b = texelFetch( wAnim, ivec2( x, int( wFrames.y + 0.5 ) ), 0 );
  return mix( a, b, wFrames.z );
}
`;

const NORMAL_BODY = /* glsl */ `
#include <beginnormal_vertex>
wRow0 = wightRow( 0 );
wRow1 = wightRow( 1 );
wRow2 = wightRow( 2 );
objectNormal = vec3( dot( wRow0.xyz, objectNormal ), dot( wRow1.xyz, objectNormal ), dot( wRow2.xyz, objectNormal ) );
objectNormal /= max( length( objectNormal ), 1e-4 );
`;

const POSITION_BODY = /* glsl */ `
#include <begin_vertex>
{
  vec4 p = vec4( transformed, 1.0 );
  transformed = vec3( dot( wRow0, p ), dot( wRow1, p ), dot( wRow2, p ) );
  // A Mourner's own parts, folded to nothing on a plain wight.
  if ( wPart.z > 0.5 && wFrames.w < 0.5 ) transformed = vec3( 0.0 );
  vWightGlow = vec4( wGlow.rgb, wPart.y > 0.5 ? wGlow.a : -1.0 );
}
`;

function bodyMaterial(map: THREE.Texture | null, anim: THREE.DataTexture): THREE.Material {
  // Lambert turned toon the way every body of the match is (toon.ts).
  const holder = new THREE.Mesh(
    new THREE.BufferGeometry(),
    new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide }),
  );
  toonifyMaterials(holder);
  const material = holder.material as unknown as THREE.MeshToonMaterial;
  holder.geometry.dispose();
  material.onBeforeCompile = (shader) => {
    shader.uniforms.wAnim = { value: anim };
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', `${VERTEX_PARS}\nvoid main() {`)
      .replace('#include <beginnormal_vertex>', NORMAL_BODY)
      .replace('#include <begin_vertex>', POSITION_BODY);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'varying vec4 vWightGlow;\nvoid main() {')
      .replace(
        '#include <opaque_fragment>',
        `// The dead are dark on dark ground: a cold edge lifts them off it.
        float wEdge = 1.0 - clamp( dot( normal, normalize( vViewPosition ) ), 0.0, 1.0 );
        outgoingLight += diffuseColor.rgb * 0.22 + vec3( 0.02, 0.05, 0.085 ) * wEdge;
        // A grey wash in the atlas cuts the sockets and facets into the team
        // light. Even at full strength the lip of the orbit stays black.
        if ( vWightGlow.a >= 0.0 ) {
          float glass = diffuseColor.g;
          outgoingLight = vec3( 0.003, 0.005, 0.009 ) + glass * (
            vec3( 0.07 ) + vWightGlow.a * ( 2.8 * vWightGlow.rgb + vec3( 0.34 * glass ) )
          );
        }
        #include <opaque_fragment>`,
      );
  };
  material.customProgramCacheKey = () => 'siltwight';
  return material;
}

// A quad that always faces the camera, standing at its instance's place and
// as wide and tall as the instance is scaled. Written with the model-view
// product the planet's bend knows how to carry (planet_bend.ts).
const FACING = /* glsl */ `
vec4 mvPosition = modelViewMatrix * vec4( instanceMatrix[ 3 ].xyz, 1.0 );
mvPosition.xy += position.xy * vec2( length( instanceMatrix[ 0 ].xyz ), length( instanceMatrix[ 1 ].xyz ) );
gl_Position = projectionMatrix * mvPosition;
`;

let dot: THREE.DataTexture | null = null;

// A soft round light, drawn once.
function softDot(): THREE.DataTexture {
  if (dot) return dot;
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const r = Math.hypot(x - 15.5, y - 15.5) / 15.5;
      const v = Math.round(255 * Math.max(0, 1 - r) ** 2);
      data.set([v, v, v, 255], (y * size + x) * 4);
    }
  }
  dot = new THREE.DataTexture(data, size, size);
  dot.magFilter = THREE.LinearFilter;
  dot.minFilter = THREE.LinearFilter;
  dot.needsUpdate = true;
  return dot;
}

function haloMaterial(): THREE.Material {
  const material = new THREE.MeshBasicMaterial({
    map: softDot(),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0.55,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', FACING);
  };
  material.customProgramCacheKey = () => 'siltwight-halo';
  return material;
}

function barMaterial(): THREE.Material {
  const material = new THREE.MeshBasicMaterial({ depthWrite: false, fog: false });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'attribute float wFill;\nvarying vec2 vBar;\nvoid main() {')
      .replace('#include <project_vertex>', `vBar = vec2( position.x + 0.5, wFill );\n${FACING}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'varying vec2 vBar;\nvoid main() {')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if ( vBar.x > vBar.y ) diffuseColor.rgb = vec3( 0.004, 0.008, 0.015 );`,
      );
  };
  material.customProgramCacheKey = () => 'siltwight-bar';
  return material;
}

// ----------------------------------------------------------------- field

function instanced(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  room: number,
  tinted: boolean,
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, room);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  // Made at once, so the program is linked with it from the first picture.
  if (tinted) {
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(room * 3).fill(1), 3);
  }
  mesh.count = 0;
  mesh.frustumCulled = false;
  return mesh;
}

function dynamic(room: number, size: number): THREE.InstancedBufferAttribute {
  const attr = new THREE.InstancedBufferAttribute(new Float32Array(room * size), size);
  return attr.setUsage(THREE.DynamicDrawUsage);
}

const at = new THREE.Matrix4();
const spot = new THREE.Vector3();
const turn = new THREE.Quaternion();
const size = new THREE.Vector3();
const up = new THREE.Vector3(0, 1, 0);
const tint = new THREE.Color();

export class SiltwightField {
  // Added to the match's scene, in the sim's own frame.
  readonly root = new THREE.Group();
  private readonly body: THREE.InstancedMesh;
  private readonly halo: THREE.InstancedMesh;
  private readonly bars: THREE.InstancedMesh;
  private readonly flat: THREE.InstancedMesh;
  private readonly cards: THREE.InstancedBufferAttribute;
  // Set on a low quality rung: where the view looks. Past the nearest to it
  // the dead are flat cut-outs.
  focus: { x: number; z: number } | null = null;
  private readonly frames: THREE.InstancedBufferAttribute;
  private readonly glow: THREE.InstancedBufferAttribute;
  private readonly fills: THREE.InstancedBufferAttribute;
  private readonly anim: WightAnim;
  private readonly animTexture: THREE.DataTexture;
  private readonly live = new Map<number, Wight>();
  // The whole body and the light one, the same instances drawn with either.
  private readonly whole: THREE.BufferGeometry;
  private readonly slight: THREE.BufferGeometry;
  private fallen: Wight[] = [];

  constructor(
    source: WightModel,
    private readonly beats: WightBeats = {},
  ) {
    const { anim } = source;
    this.anim = anim;
    const wide = anim.parts.length * 3;
    this.animTexture = new THREE.DataTexture(
      anim.matrices,
      wide,
      anim.frames,
      THREE.RGBAFormat,
      THREE.FloatType,
    );
    this.animTexture.needsUpdate = true;
    this.frames = dynamic(WIGHT_ROOM, 4);
    this.glow = dynamic(WIGHT_ROOM, 4);
    const dressed = (from: THREE.BufferGeometry) => {
      const copy = from.clone();
      copy.setAttribute('wFrames', this.frames);
      copy.setAttribute('wGlow', this.glow);
      return copy;
    };
    const geometry = dressed(source.geometry);
    this.whole = geometry;
    this.slight = source.light ? dressed(source.light) : geometry;
    this.body = instanced(geometry, bodyMaterial(source.map, this.animTexture), WIGHT_ROOM, false);
    this.halo = instanced(new THREE.PlaneGeometry(1, 1), haloMaterial(), WIGHT_ROOM, true);
    const bar = new THREE.PlaneGeometry(1, 1);
    this.fills = dynamic(WIGHT_ROOM, 1);
    bar.setAttribute('wFill', this.fills);
    this.bars = instanced(bar, barMaterial(), WIGHT_ROOM, true);
    this.halo.renderOrder = 2;
    this.bars.renderOrder = 3;
    const card = flatGeometry();
    this.cards = dynamic(WIGHT_ROOM, 4);
    card.setAttribute('wCard', this.cards);
    this.flat = instanced(card, flatMaterial(), WIGHT_ROOM, false);
    this.root.add(this.body, this.halo, this.bars, this.flat);
    // Placed every frame from where the match draws each wight.
    this.root.userData.chartFixed = true;
    for (const o of this.root.children) o.userData.chartFixed = true;
  }

  get standing(): number {
    return this.live.size;
  }

  // Which body is drawn: the light one on a phone or a low quality rung.
  set coarse(on: boolean) {
    this.body.geometry = on ? this.slight : this.whole;
  }

  has(id: number): boolean {
    return this.live.has(id);
  }

  // A wight where the match draws it. `risen`: it has just broken out of the
  // ground, where one first met already up only stands there.
  show(id: number, shown: WightShown, risen: boolean, now: number): void {
    let w = this.live.get(id);
    if (!w) {
      w = {
        ...shown,
        seed: seedOf(id),
        roseAt: risen ? now : null,
        strikeAt: null,
        windupMs: 0,
        diedAt: null,
        walked: 0,
        pose: null,
        left: null,
      };
      this.live.set(id, w);
      if (risen) this.beats.rose?.(shown.x, shown.z, shown.mourner, shown.look);
    }
    w.x = shown.x;
    w.y = shown.y;
    w.z = shown.z;
    w.yaw = shown.yaw;
    w.mourner = shown.mourner;
    w.look = shown.look;
    w.light = shown.light;
    w.bar = shown.bar;
    w.moving = shown.moving;
    if (shown.moving) {
      // The baked sole travels 0.85 m per plant at plain size. A larger
      // instance covers more ground in that same half cycle.
      const width = (w.mourner ? MOURNER_SIZE : PLAIN_SIZE).wide * sizeVariation(w.seed);
      const metres = (Math.min(shown.speed, 6) * Math.min(shown.dtMs, 100)) / 1000;
      w.walked += (metres * PLAIN_SIZE.wide) / width;
    }
  }

  // The sim began a blow of its: claws up now, down `windupMs` from now.
  strike(id: number, windupMs: number, now: number): void {
    const w = this.live.get(id);
    if (!w) return;
    w.strikeAt = now;
    w.windupMs = windupMs;
  }

  // Struck down: it falls apart where it was last drawn.
  die(id: number, now: number): void {
    const w = this.live.get(id);
    if (!w) return;
    this.live.delete(id);
    w.diedAt = now;
    w.bar = null;
    this.fallen.push(w);
    if (this.fallen.length > WIGHT_ROOM) this.fallen.shift();
    this.beats.broke?.(w.x, w.z, w.mourner, w.look);
  }

  // Out of sight: nothing of it is drawn, and seen again it stands.
  drop(id: number): void {
    this.live.delete(id);
  }

  // The planet's chart moved (vfx/chart_shift.ts): the live ones are placed
  // again by the next frame, the fallen have to be carried.
  rechart(map: ChartRemap): void {
    for (const w of [...this.live.values(), ...this.fallen]) {
      const q = map(w.x, w.z);
      w.x = q.x;
      w.z = q.z;
    }
  }

  // Writes this frame's instances.
  draw(now: number): void {
    this.fallen = this.fallen.filter((w) => !gone(this.anim, w.diedAt ?? 0, now));
    let n = 0;
    let lights = 0;
    let bars = 0;
    let flats = 0;
    const dead = [...this.live.values(), ...this.fallen].slice(0, WIGHT_ROOM);
    markWhole(dead, this.focus);
    for (const w of dead) {
      const pose = poseOf(this.anim, w, now);
      if (w.pose && w.pose.clip !== pose.clip) w.left = { frame: w.pose.a, at: now };
      w.pose = pose;
      let { a, b, mix } = pose;
      if (w.left) {
        const k = (now - w.left.at) / BLEND_MS;
        if (k >= 1 || pose.clip === 'climb') w.left = null;
        else {
          b = a;
          a = w.left.frame;
          mix = Math.max(0, k);
        }
      }
      const s = w.mourner ? MOURNER_SIZE : PLAIN_SIZE;
      const own = sizeVariation(w.seed);
      at.compose(
        spot.set(w.x, w.y, w.z),
        turn.setFromAxisAngle(up, w.yaw),
        size.set(s.wide * own, s.tall * own, s.wide * own),
      );
      const light = shardLight(this.anim, w.diedAt, now);
      tint.setHex(lightOf(w));
      const breathe = 0.88 + 0.12 * Math.sin(now / 240 + w.seed * 6.3);
      // Under the ground there is nothing to light yet.
      const out = w.roseAt === null ? 1 : Math.min(1, (now - w.roseAt) / 450);
      if (w.whole) {
        this.body.setMatrixAt(n, at);
        this.frames.setXYZW(n, a, b, mix, w.mourner ? 1 : 0);
        this.glow.setXYZW(n, tint.r, tint.g, tint.b, light * breathe);
        n++;
      } else {
        // A card stands up out of the ground and sinks back as it crumbles.
        const down = w.diedAt === null ? 0 : (now - w.diedAt) / clipMs(this.anim, 'crumble');
        const stands = (0.2 + 0.8 * out) * Math.max(0.05, 1 - down);
        const step = w.moving ? Math.abs(Math.sin(w.walked * 5)) * 0.07 : 0;
        // Upright where the body crouches: held under a standing height.
        at.makeScale(s.wide * own * 0.92, s.tall * own * stands * 0.8, 1);
        at.setPosition(w.x, w.y + step, w.z);
        this.flat.setMatrixAt(flats, at);
        tint.multiplyScalar(Math.max(0.15, light));
        this.cards.setXYZW(flats, tint.r, tint.g, tint.b, w.mourner ? 1 : 0);
        flats++;
      }
      const fallen = w.diedAt !== null;
      const power = light * breathe;
      if (power > 0.02) {
        const chest = fallen ? 0.14 : 0.78 * s.tall * (0.25 + 0.75 * out);
        const reach = (w.mourner ? 1.25 : 0.82) * (fallen ? 0.7 : 1);
        at.makeScale(reach, reach, 1).setPosition(w.x, w.y + chest, w.z);
        this.halo.setMatrixAt(lights, at);
        this.halo.setColorAt(lights, tint.setHex(lightOf(w)).multiplyScalar(power));
        lights++;
      }
      if (w.bar && w.diedAt === null) {
        const width = w.mourner ? 1.35 : 0.9;
        at.makeScale(width, w.mourner ? 0.18 : 0.13, 1).setPosition(
          w.x,
          w.y + 1.3 * s.tall + 0.22,
          w.z,
        );
        this.bars.setMatrixAt(bars, at);
        this.bars.setColorAt(bars, tint.setHex(w.bar.color));
        this.fills.setX(bars, Math.max(0.07, Math.min(1, w.bar.fill)));
        bars++;
      }
    }
    this.body.count = n;
    this.halo.count = lights;
    this.bars.count = bars;
    this.flat.count = flats;
    for (const mesh of [this.body, this.halo, this.bars, this.flat]) {
      mesh.visible = mesh.count > 0;
      if (mesh.count === 0) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    if (n > 0) this.frames.needsUpdate = this.glow.needsUpdate = true;
    if (bars > 0) this.fills.needsUpdate = true;
    if (flats > 0) this.cards.needsUpdate = true;
  }

  // Shown once with everything in it, for the warm-up to compile.
  sample(now: number): void {
    const one: WightShown = {
      x: 0,
      y: 0,
      z: 0,
      yaw: 0,
      mourner: true,
      look: 0,
      moving: false,
      speed: 0,
      dtMs: 16,
      bar: { fill: 0.5, color: 0xffffff },
    };
    this.show(-1, one, false, now);
    this.draw(now);
    // The cut-out too, standing with it: its program links with the rest.
    this.flat.setMatrixAt(0, at.makeTranslation(1.2, 0, 0));
    this.cards.setXYZW(0, 1, 1, 1, 1);
    this.flat.count = 1;
    this.flat.visible = true;
  }

  dispose(): void {
    this.root.removeFromParent();
    this.whole.dispose();
    this.slight.dispose();
    for (const mesh of [this.body, this.halo, this.bars, this.flat]) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    }
    this.animTexture.dispose();
  }
}
