// Stature on the Wanderseed (CONTEXT.md; sim/royale/bouts/stature.ts): what
// a champion's takedowns made of it, seen without a word. A crown of thorns
// of golden light stands round its feet: a twisted bramble on the ground and
// a thorn on it for each half step, every one longer with each, over a glow
// that grows with them; and a light behind the body from the third step on.
// Gold is no side's color, and nothing else in a Thornfray wears it at its
// feet. A thorn comes out with a snap as it is earned. Instanced: three draws
// whatever the count, and one for each light behind a body. Mounted by
// PlanetMarks; the renderer hands it the champions it draws, once their
// bodies are placed.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { STATURE } from '../sim/content/bouts/stature';
import type { Vec3 } from '../sim/geo';

// A champion with any, where it is drawn: on the ground under it, and how
// far off it a throw has it; its body's height as drawn, and how broad it
// stands beside an ordinary one.
export interface StatureNote {
  unitId: number;
  steps: number;
  at: Vec3;
  lift: number;
  height: number;
  girth: number;
}

export const MAX_CROWNS = 8;
export const THORNS = STATURE.most * 2;
export const CROWN_GOLD = 0xffa51a;
const FOOT = 0xe07a08;
const POINT = 0xfff6cf;
// A thorn's snap out of the ground as it is earned.
export const SNAP_MS = 460;
const TURN_PER_S = 0.22;

// The crown of a champion `steps` strong and `girth` broad: how many thorns,
// how far round the feet they stand, how long each is, and how bright the
// glow under them.
export interface CrownShape {
  thorns: number;
  radius: number;
  length: number;
  glow: number;
}

export function crownOf(steps: number, girth = 1): CrownShape {
  const k = Math.max(0, Math.min(1, steps / STATURE.most));
  const broad = Math.max(0.85, Math.min(1.5, girth ** 0.7));
  return {
    thorns: Math.round(k * THORNS),
    radius: (0.95 + 0.4 * k) * broad,
    length: (0.7 + 1.9 * k) * Math.sqrt(broad),
    glow: 0.14 + 0.86 * k ** 1.4,
  };
}

// How far out a thorn is, 1 at rest: past it and back as it snaps out.
export function snapOf(ageMs: number): number {
  if (ageMs >= SNAP_MS) return 1;
  const k = Math.max(0, ageMs / SNAP_MS);
  return 1 - (1 - k) ** 3 + 0.45 * Math.sin(Math.PI * k) * (1 - k);
}

// A stem along `path`, four edges round: `wide` and `thick` across at each
// point, the two edges it is wide by drawn paler than its flanks, as if the
// light were within; `tone` where it stands from the foot's amber, 0, to the
// point's white heat, 1.
interface StemPoint {
  at: THREE.Vector3;
  wide: number;
  thick: number;
  tone: number;
}
const EDGE_TONE = 0.34;

function stem(path: readonly StemPoint[], closed = false): THREE.BufferGeometry {
  const position: number[] = [];
  const color: number[] = [];
  const index: number[] = [];
  const [foot, gold, point] = [FOOT, CROWN_GOLD, POINT].map((c) => new THREE.Color(c));
  const up = new THREE.Vector3(0, 1, 0);
  const n = path.length;
  const at = (i: number) => path[closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i))]!.at;
  for (const [i, p] of path.entries()) {
    const along = at(i + 1)
      .clone()
      .sub(at(i - 1))
      .normalize();
    const side = new THREE.Vector3().crossVectors(along, up).normalize();
    const over = new THREE.Vector3().crossVectors(side, along);
    for (const [dir, by, edge] of [
      [over, p.wide, 1],
      [side, p.thick, 0],
      [over, -p.wide, 1],
      [side, -p.thick, 0],
    ] as const) {
      const v = p.at.clone().addScaledVector(dir, by);
      position.push(v.x, v.y, v.z);
      const tone = Math.min(1, p.tone + EDGE_TONE * edge);
      const c = foot!.clone();
      if (tone < 0.5) c.lerp(gold!, tone * 2);
      else c.copy(gold!).lerp(point!, tone * 2 - 1);
      color.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const to = (i + 1) % n;
    for (let j = 0; j < 4; j++) {
      const k = (j + 1) % 4;
      const [a, b, c, d] = [i * 4 + j, i * 4 + k, to * 4 + j, to * 4 + k];
      index.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geo.setIndex(index);
  return geo;
}

function joined(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const whole = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return whole;
}

// One thorn a meter long, standing at the origin: out along +x and hooked
// back over itself to a needle's point, with two barbs of its own.
function thornGeometry(): THREE.BufferGeometry {
  const spine = (t: number) => new THREE.Vector3(0.52 * Math.sin(t * 2.15), 0.92 * t ** 1.35, 0);
  const blade = Array.from({ length: 10 }, (_, i): StemPoint => {
    const t = i / 9;
    const taper = (1 - t) ** 1.1;
    return { at: spine(t), wide: 0.112 * taper, thick: 0.078 * taper, tone: 0.12 + 0.62 * t };
  });
  const barb = (t: number, side: number): THREE.BufferGeometry => {
    const from = spine(t);
    const reach = new THREE.Vector3(0.07, 0.14, 0.13 * side);
    return stem([
      { at: from, wide: 0.034, thick: 0.026, tone: 0.3 },
      { at: from.clone().addScaledVector(reach, 0.55), wide: 0.018, thick: 0.014, tone: 0.5 },
      { at: from.clone().add(reach), wide: 0.001, thick: 0.001, tone: 1 },
    ]);
  };
  return joined([stem(blade), barb(0.3, 1), barb(0.48, -1)]);
}

// The bramble round the feet, a meter out: two stems twisted together.
const TWISTS = 7;
function brambleGeometry(): THREE.BufferGeometry {
  const strand = (turn: number): THREE.BufferGeometry =>
    stem(
      Array.from({ length: 42 }, (_, i): StemPoint => {
        const a = (i / 42) * Math.PI * 2;
        const twist = a * TWISTS + turn;
        const r = 1 + 0.05 * Math.cos(twist);
        const at = new THREE.Vector3(
          Math.cos(a) * r,
          0.1 + 0.05 * Math.sin(twist),
          Math.sin(a) * r,
        );
        return { at, wide: 0.034, thick: 0.03, tone: 0.25 };
      }),
      true,
    );
  return joined([strand(0), strand(Math.PI)]);
}

function radial(size: number, stops: readonly [number, number][]): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  if (g) {
    const c = size / 2;
    const grad = g.createRadialGradient(c, c, 0, c, c, c);
    for (const [at, alpha] of stops) grad.addColorStop(at, `rgba(255,255,255,${alpha})`);
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
  }
  return new THREE.CanvasTexture(canvas);
}

// Where the glow is brightest, as a share of its reach: under the bramble.
const GLOW_AT = 0.56;

// What the crown of a champion showed last: a thorn more snaps out, one less
// is gone at once.
interface Crown {
  thorns: number;
  steps: number;
  grewAt: number;
  // The thorns that stood before the last ones came.
  stood: number;
}

export class PlanetStature {
  readonly group = new THREE.Group();
  private readonly thorns: THREE.InstancedMesh;
  private readonly bramble: THREE.InstancedMesh;
  private readonly glow: THREE.InstancedMesh;
  private readonly halos: THREE.Sprite[] = [];
  private readonly crowns = new Map<number, Crown>();
  private readonly owned: { dispose(): void }[] = [];
  private readonly tint = new THREE.Color();
  private readonly turn = new THREE.Matrix4();
  private readonly out = new THREE.Matrix4();

  constructor(
    // A mark standing on the ground at p, its up the normal there, lifted
    // and scaled (PlanetMarks.standing).
    private readonly standing: (p: Vec3, lift: number, scale: number) => THREE.Matrix4,
  ) {
    this.group.name = 'planet-stature';
    const gold = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      fog: false,
      toneMapped: false,
    });
    const [thorn, bramble] = [thornGeometry(), brambleGeometry()];
    this.thorns = new THREE.InstancedMesh(thorn, gold, MAX_CROWNS * THORNS);
    this.bramble = new THREE.InstancedMesh(bramble, gold, MAX_CROWNS);
    const plane = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    const glow = radial(128, [
      [0, 0.2],
      [GLOW_AT - 0.14, 0.4],
      [GLOW_AT, 0.95],
      [GLOW_AT + 0.1, 0.4],
      [1, 0],
    ]);
    const halo = radial(64, [
      [0, 1],
      [0.45, 0.5],
      [1, 0],
    ]);
    const light = {
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      toneMapped: false,
    } as const;
    const glowMat = new THREE.MeshBasicMaterial({ map: glow, ...light });
    this.glow = new THREE.InstancedMesh(plane, glowMat, MAX_CROWNS);
    // The colors exist from the start, so the program the first crown draws
    // with is the one the planet linked before its first frame.
    this.glow.setColorAt(0, this.tint.setHex(CROWN_GOLD));
    for (const m of [this.thorns, this.bramble, this.glow]) {
      m.count = 0;
      m.frustumCulled = false;
      this.group.add(m);
    }
    this.owned.push(gold, thorn, bramble, plane, glow, halo, glowMat);
    this.owned.push(this.thorns, this.bramble, this.glow);
    for (let i = 0; i < MAX_CROWNS; i++) {
      const mat = new THREE.SpriteMaterial({ map: halo, color: CROWN_GOLD, ...light });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.halos.push(sprite);
      this.owned.push(mat);
      this.group.add(sprite);
    }
  }

  // One frame, once the bodies are placed.
  update(notes: readonly StatureNote[], nowMs: number): void {
    const shown = notes.filter((n) => n.steps > 0).slice(0, MAX_CROWNS);
    let thorn = 0;
    for (const [i, n] of shown.entries()) {
      const shape = crownOf(n.steps, n.girth);
      const crown = this.crown(n, shape.thorns, nowMs);
      const snap = snapOf(nowMs - crown.grewAt);
      const stand = this.standing(n.at, n.lift, 1);
      const spin = (nowMs / 1000) * TURN_PER_S + n.unitId;
      for (let t = 0; t < shape.thorns; t++) {
        // Every other one longer: a crown, not a wheel.
        const long = shape.length * (t % 2 === 0 ? 1.12 : 0.8) * (t < crown.stood ? 1 : snap);
        this.turn.makeRotationY(spin + (t / shape.thorns) * Math.PI * 2);
        this.out.makeScale(long, long, long).setPosition(shape.radius, 0.08, 0);
        this.thorns.setMatrixAt(thorn++, this.turn.premultiply(stand).multiply(this.out));
      }
      this.turn.makeRotationY(spin);
      this.out.makeScale(shape.radius, 0.6 + 0.6 * shape.radius, shape.radius);
      this.bramble.setMatrixAt(i, this.turn.premultiply(stand).multiply(this.out));
      const reach = (shape.radius / GLOW_AT) * (0.8 + 0.2 * snap);
      this.glow.setMatrixAt(i, this.standing(n.at, 0.09, reach));
      this.glow.setColorAt(i, this.tint.setHex(CROWN_GOLD).multiplyScalar(shape.glow));
      this.halo(i, n);
    }
    this.thorns.count = thorn;
    this.bramble.count = this.glow.count = shown.length;
    for (const m of [this.thorns, this.bramble, this.glow]) m.instanceMatrix.needsUpdate = true;
    if (this.glow.instanceColor) this.glow.instanceColor.needsUpdate = true;
    for (let i = shown.length; i < this.halos.length; i++) this.halos[i]!.visible = false;
    for (const id of this.crowns.keys()) {
      if (!shown.some((n) => n.unitId === id)) this.crowns.delete(id);
    }
  }

  private crown(n: StatureNote, thorns: number, nowMs: number): Crown {
    const had = this.crowns.get(n.unitId);
    if (had && had.steps === n.steps) return had;
    const grew = had !== undefined && n.steps > had.steps;
    const next: Crown = {
      thorns,
      steps: n.steps,
      grewAt: grew ? nowMs : Number.NEGATIVE_INFINITY,
      stood: grew ? had.thorns : thorns,
    };
    this.crowns.set(n.unitId, next);
    return next;
  }

  // The light behind the body, from the third step on.
  private halo(i: number, n: StatureNote): void {
    const sprite = this.halos[i]!;
    const over = (n.steps - 2) / (STATURE.most - 2);
    sprite.visible = over > 0;
    if (!sprite.visible) return;
    sprite.position.setFromMatrixPosition(this.standing(n.at, n.lift + n.height * 0.5, 1));
    sprite.scale.setScalar(n.height * (1.1 + 0.5 * over));
    sprite.material.opacity = 0.5 * over;
  }

  dispose(): void {
    this.group.remove(this.thorns, this.bramble, this.glow, ...this.halos);
    for (const o of this.owned) o.dispose();
    this.crowns.clear();
  }
}
