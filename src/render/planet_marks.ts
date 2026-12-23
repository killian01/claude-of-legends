// What the battle royale sets on the Wanderseed's ground (ADR 0031): the
// caches (glowing chests, the golden ones bigger and golden, a Seedfall's
// biggest and white-gold), a cache's opening (it goes at once, its lid
// flips in gold sparks under a short column, or a red ring when an opening
// is broken, render/royale_cues.ts), the launch
// pads (gold discs with a faint arc to where they throw), the beacons of
// the crossroads, and during the drop the landing picks (the own one a
// tall light, everyone else's a dot); the pillars of light over what
// everyone should find (planet_pillars.ts); and the shimmer of a champion
// in its Grace with the dust of its coming down (planet_grace.ts). All of
// it lives on the planet, in
// sphere coordinates, turned with it under the chart and never bent: a few
// instanced draws whatever the count.

import * as THREE from 'three';
import { gracesOf } from '../net/royale_client';
import type { SnapCache, SnapRoyale, WirePoint } from '../net/royale_wire';
import { QUAKESTEP_REACH_M } from '../sim/content/grafts';
import { SEEDFALL_IMPACT_M } from '../sim/content/royale_events';
import type { Vec3 } from '../sim/geo';
import { BURR_COLOR } from '../ui/royale_burr';
import { huntedPillars } from '../ui/royale_hunted';
import { CACHE_HINGE, cacheGeometry } from './planet_cache';
import { PlanetGoals } from './planet_goals';
import { PlanetGrace } from './planet_grace';
import { PlanetGraftAura } from './planet_graft_aura';
import { type Pillar, PlanetPillars } from './planet_pillars';
import { PlanetStature } from './planet_stature';
import type { PlanetGround } from './planet_terrain';
import { tileOf } from './planet_tiles';
import { onRoyaleCue, type RoyaleCue } from './royale_cues';

const MAX_CACHES = 320;
// A burst's life, and its sparks; at most this many bursts at once.
const BURST_MS = 1200;
const LID_MS = 380;
const SPARKS = 24;
const MAX_BURSTS = 4;
const CRACK_MS = 650;
// A seed's impact: its shockwave out to three times its reach, the dust
// rolling after it, the flash up its column.
const SHOCK_MS = 900;
const DUST_MS = 1500;
const FLASH_MS = 800;
const FLASH_H = 40;

// A cache's look by its kind on the wire (0 plain, 1 golden, 2 a
// Seedfall's): its size, its body and lid, its glow and the glow's lift.
interface CacheLook {
  scale: number;
  body: number;
  lid: number;
  glow: [number, number, number];
  lift: number;
}
const CACHE_LOOKS: readonly CacheLook[] = [
  { scale: 1, body: 0x9a6a3c, lid: 0xd8b060, glow: [0.55, 0.75, 1], lift: 1.0 },
  { scale: 1.45, body: 0xf2c640, lid: 0xfff0a0, glow: [1, 0.78, 0.25], lift: 1.5 },
  { scale: 1.8, body: 0xfff3c8, lid: 0xffffff, glow: [1, 0.95, 0.7], lift: 1.9 },
];

export function cacheLook(kind: number): CacheLook {
  return CACHE_LOOKS[kind] ?? CACHE_LOOKS[0]!;
}

// One cache opening as it plays: the lid flipping, the sparks, the column.
interface Burst {
  startMs: number;
  lid: THREE.Mesh;
  column: THREE.Mesh;
  sparks: THREE.Points;
  velocities: Float32Array;
  base: THREE.Vector3;
  normal: THREE.Vector3;
  // The lid's standing turn, before it swings.
  turn: THREE.Quaternion;
}

// A ring swelling and fading on the ground: a broken opening's red one, a
// seed's shockwave and its dust. From r0 to r1 meters over ms, from its
// peak opacity to nothing.
interface Crack {
  startMs: number;
  ring: THREE.Mesh;
  ms: number;
  r0: number;
  r1: number;
  peak: number;
}

// A flash up a column: rises at once and fades.
interface Flash {
  startMs: number;
  column: THREE.Mesh;
}
const MAX_PICKS = 64;
// The drop's dots: the others' picks; in the Respawn wait, where the
// champion fell.
const PICK_COLOR = 0xffb85a;
const FELL_COLOR = 0xff5a4a;
// In Crews (ADR 0034) the crewmates' picks, in the ally's blue
// (render/planet_ghost.ts).
const MATE_PICK_COLOR = 0x6fa8ff;
const MAX_MATE_PICKS = 4;

const UP = new THREE.Vector3(0, 1, 0);
const X_AXIS = new THREE.Vector3(1, 0, 0);
const SWING = new THREE.Quaternion();

// A column's light: bright at its foot, gone at its top.
function columnTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 64;
  const g = canvas.getContext('2d');
  if (g) {
    const grad = g.createLinearGradient(0, 64, 0, 0);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.35, 'rgba(255,255,255,0.45)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 4, 64);
  }
  return new THREE.CanvasTexture(canvas);
}

function glowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const g = canvas.getContext('2d');
  if (g) {
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.3, 'rgba(255,255,255,0.45)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  }
  return new THREE.CanvasTexture(canvas);
}

export class PlanetMarks {
  readonly group = new THREE.Group();
  private readonly chests: THREE.InstancedMesh;
  private readonly lids: THREE.InstancedMesh;
  private readonly cacheGlow: THREE.Points;
  private readonly cacheGlowMat: THREE.PointsMaterial;
  private readonly beacons: THREE.InstancedMesh;
  private readonly beaconMat: THREE.MeshBasicMaterial;
  private readonly padGlowMat: THREE.MeshBasicMaterial;
  // The pads' light and their arcs, hidden where no pad throws (a
  // Thornfray's games).
  readonly pads = new THREE.Group();
  private readonly pickBeam: THREE.Mesh;
  private readonly picks: THREE.Points;
  private readonly pickMat: THREE.PointsMaterial;
  private readonly matePicks: THREE.Points;
  private readonly matePickMat: THREE.PointsMaterial;
  // The wait's globe: where the own Burr's carrier stands (thorn red).
  private readonly burrDot: THREE.Points;
  private readonly burrMat: THREE.PointsMaterial;
  private cacheTiles: Readonly<Uint8Array> | null = null;
  private shownCaches: readonly SnapCache[] | null = null;
  private readonly pillars: PlanetPillars;
  private readonly grace: PlanetGrace;
  // The Heartwoods' auras (planet_graft_aura.ts), fed by the stage.
  readonly graftAura: PlanetGraftAura;
  // A Thornfray bout's goals (planet_goals.ts), fed by the stage.
  readonly goals: PlanetGoals;
  // What the takedowns made of the champions (planet_stature.ts), fed by the
  // renderer.
  readonly stature: PlanetStature;
  private readonly owned: { dispose(): void }[] = [];
  // Caches that opened before the list said so: hidden at once.
  private readonly hidden = new Set<number>();
  private readonly bursts: Burst[] = [];
  private readonly cracks: Crack[] = [];
  private readonly burstColumnGeo: THREE.CylinderGeometry;
  private readonly burstLidGeo: THREE.BufferGeometry;
  private readonly crackGeo: THREE.RingGeometry;
  private readonly dustGeo: THREE.RingGeometry;
  private readonly flashes: Flash[] = [];
  private readonly sparkTexture: THREE.Texture;
  private readonly column: THREE.Texture;
  private readonly stopCues: () => void;
  // The last frame's time; null before the first. An effect starts at the
  // frame it was built after, or, before any frame (the planet's first
  // frame held while its programs link), at the clock: a cache opened or a
  // seed come down then is timed from when it happened, not ended at once.
  private lastNow: number | null = null;

  constructor(
    private readonly ground: PlanetGround,
    private readonly radius: number,
    private readonly clock: () => number = () => performance.now(),
  ) {
    this.group.name = 'planet-marks';
    this.pillars = new PlanetPillars(ground, radius);
    this.group.add(this.pillars.group);
    this.owned.push(this.pillars);
    this.grace = new PlanetGrace(
      (p, lift, scale) => this.standing(p, lift, scale),
      (p) => this.arrivalDust(p),
    );
    this.group.add(this.grace.group);
    this.owned.push(this.grace);
    this.graftAura = new PlanetGraftAura((p, lift, scale) => this.standing(p, lift, scale));
    this.group.add(this.graftAura.group);
    this.owned.push(this.graftAura);
    this.goals = new PlanetGoals((p, lift, scale) => this.standing(p, lift, scale));
    this.group.add(this.goals.group);
    this.owned.push(this.goals);
    this.stature = new PlanetStature((p, lift, scale) => this.standing(p, lift, scale));
    this.group.add(this.stature.group);
    this.owned.push(this.stature);
    const glow = glowTexture();
    this.owned.push(glow);
    this.sparkTexture = glow;
    this.column = columnTexture();
    this.owned.push(this.column);
    this.burstColumnGeo = new THREE.CylinderGeometry(0.7, 0.35, 1, 12, 1, true);
    this.burstColumnGeo.translate(0, 0.5, 0);
    const lid = cacheGeometry('Lid');
    this.burstLidGeo = lid.clone().translate(-CACHE_HINGE.x, -CACHE_HINGE.y, -CACHE_HINGE.z);
    this.crackGeo = new THREE.RingGeometry(0.8, 1, 40);
    this.crackGeo.rotateX(-Math.PI / 2);
    this.dustGeo = new THREE.RingGeometry(0.45, 1, 48);
    this.dustGeo.rotateX(-Math.PI / 2);
    this.owned.push(this.burstColumnGeo, this.burstLidGeo, this.crackGeo, this.dustGeo);
    this.stopCues = onRoyaleCue((cue) => this.onCue(cue));

    // Caches: a chest body and its lid, instanced; a glow per cache.
    const body = cacheGeometry('Chest');
    const bodyMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x160f08 });
    const lidMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x241709 });
    this.chests = new THREE.InstancedMesh(body, bodyMat, MAX_CACHES);
    this.lids = new THREE.InstancedMesh(lid, lidMat, MAX_CACHES);
    for (const m of [this.chests, this.lids]) {
      m.count = 0;
      m.castShadow = true;
      m.frustumCulled = false;
      // The colors exist from the start, so the program the first caches
      // draw with is the one the planet linked before its first frame.
      m.setColorAt(0, new THREE.Color(0xffffff));
      this.group.add(m);
    }
    const glowGeo = new THREE.BufferGeometry();
    glowGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(MAX_CACHES * 3), 3),
    );
    glowGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(MAX_CACHES * 3), 3));
    glowGeo.setDrawRange(0, 0);
    this.cacheGlowMat = new THREE.PointsMaterial({
      size: 3.2,
      map: glow,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.cacheGlow = new THREE.Points(glowGeo, this.cacheGlowMat);
    this.cacheGlow.frustumCulled = false;
    this.group.add(this.cacheGlow);
    this.owned.push(body, lid, bodyMat, lidMat, glowGeo, this.cacheGlowMat);

    // Pads: a gold disc, a soft ring of light, the arc of the throw.
    const pads = ground.layout.pads;
    const disc = new THREE.CylinderGeometry(1.45, 1.6, 0.18, 28);
    disc.translate(0, 0.09, 0);
    const discMat = new THREE.MeshLambertMaterial({ color: 0xe8c062, emissive: 0x8a5a10 });
    const discs = new THREE.InstancedMesh(disc, discMat, Math.max(1, pads.length));
    const ring = new THREE.RingGeometry(1.6, 2.6, 36);
    ring.rotateX(-Math.PI / 2);
    ring.translate(0, 0.08, 0);
    this.padGlowMat = new THREE.MeshBasicMaterial({
      color: 0xffc84a,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const rings = new THREE.InstancedMesh(ring, this.padGlowMat, Math.max(1, pads.length * 2));
    const arcPoints: number[] = [];
    const arcColors: number[] = [];
    let ringCount = 0;
    for (const [i, pad] of pads.entries()) {
      discs.setMatrixAt(i, this.standing(pad.at, 0.02, 1));
      rings.setMatrixAt(ringCount++, this.standing(pad.at, 0.02, 1));
      rings.setMatrixAt(ringCount++, this.standing(pad.to, 0.04, 0.7));
      const steps = 40;
      let prev: THREE.Vector3 | null = null;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const p = this.slerp(pad.at, pad.to, t);
        const lift = 4 * 9 * t * (1 - t) + 0.3;
        const w = this.point(p, lift);
        if (prev) {
          arcPoints.push(prev.x, prev.y, prev.z, w.x, w.y, w.z);
          // Bright at the pad, fading toward the landing.
          const a0 = 0.9 - 0.7 * ((s - 1) / steps);
          const a1 = 0.9 - 0.7 * t;
          arcColors.push(1 * a0, 0.78 * a0, 0.32 * a0, 1 * a1, 0.78 * a1, 0.32 * a1);
        }
        prev = w;
      }
    }
    // The shipped model carries its own pads and beacons (docs/planet.md):
    // only the stand-in needs the discs and columns drawn here.
    discs.count = ground.placeholder ? pads.length : 0;
    rings.count = ringCount;
    const arcGeo = new THREE.BufferGeometry();
    arcGeo.setAttribute('position', new THREE.Float32BufferAttribute(arcPoints, 3));
    arcGeo.setAttribute('color', new THREE.Float32BufferAttribute(arcColors, 3));
    const arcMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const arcs = new THREE.LineSegments(arcGeo, arcMat);
    for (const o of [discs, rings, arcs]) {
      o.frustumCulled = false;
      this.pads.add(o);
    }
    this.group.add(this.pads);
    discs.receiveShadow = true;
    this.owned.push(disc, discMat, ring, this.padGlowMat, arcGeo, arcMat);

    // The crossroads' beacons: tall faint columns of light.
    const beam = new THREE.CylinderGeometry(0.22, 0.12, 9, 10, 1, true);
    beam.translate(0, 4.5, 0);
    const column = columnTexture();
    this.owned.push(column);
    this.beaconMat = new THREE.MeshBasicMaterial({
      color: 0xffd889,
      map: column,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
    });
    const crossroads = ground.layout.crossroads;
    this.beacons = new THREE.InstancedMesh(beam, this.beaconMat, Math.max(1, crossroads.length));
    for (const [i, c] of crossroads.entries()) this.beacons.setMatrixAt(i, this.standing(c, 0, 1));
    this.beacons.count = ground.placeholder ? crossroads.length : 0;
    this.beacons.frustumCulled = false;
    this.group.add(this.beacons);
    this.owned.push(beam, this.beaconMat);

    // The drop: the own pick a tall bright light, the others' dots.
    const pickGeo = new THREE.CylinderGeometry(0.9, 0.9, 60, 16, 1, true);
    pickGeo.translate(0, 30, 0);
    const pickBeamMat = new THREE.MeshBasicMaterial({
      color: 0x9fe8ff,
      map: column,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
    });
    this.pickBeam = new THREE.Mesh(pickGeo, pickBeamMat);
    this.pickBeam.visible = false;
    this.group.add(this.pickBeam);
    const picksGeo = new THREE.BufferGeometry();
    picksGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(MAX_PICKS * 3), 3),
    );
    picksGeo.setDrawRange(0, 0);
    this.pickMat = new THREE.PointsMaterial({
      size: 16,
      sizeAttenuation: false,
      map: glow,
      color: PICK_COLOR,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    this.picks = new THREE.Points(picksGeo, this.pickMat);
    this.picks.frustumCulled = false;
    this.group.add(this.picks);
    const mateGeo = new THREE.BufferGeometry();
    mateGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(MAX_MATE_PICKS * 3), 3),
    );
    mateGeo.setDrawRange(0, 0);
    this.matePickMat = new THREE.PointsMaterial({
      size: 20,
      sizeAttenuation: false,
      map: glow,
      color: MATE_PICK_COLOR,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    this.matePicks = new THREE.Points(mateGeo, this.matePickMat);
    this.matePicks.frustumCulled = false;
    this.group.add(this.matePicks);
    this.owned.push(mateGeo, this.matePickMat);
    const burrGeo = new THREE.BufferGeometry();
    burrGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3));
    this.burrMat = new THREE.PointsMaterial({
      size: 22,
      sizeAttenuation: false,
      map: glow,
      color: new THREE.Color(BURR_COLOR),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    this.burrDot = new THREE.Points(burrGeo, this.burrMat);
    this.burrDot.frustumCulled = false;
    this.burrDot.visible = false;
    this.group.add(this.burrDot);
    this.owned.push(pickGeo, pickBeamMat, picksGeo, this.pickMat, burrGeo, this.burrMat);

    // One burst built hidden now and gone at the first frame: its lid and
    // sparks link their programs with the planet's, before its first
    // frame, not at the first cache opened (the programs are kept). Its
    // life ended before it began.
    this.burst({ x: 0, y: radius, z: 0 }, 0, Number.NEGATIVE_INFINITY);
    for (const b of this.bursts) for (const o of [b.lid, b.column, b.sparks]) o.visible = false;
  }

  // A sphere point on the ground, lifted along its normal.
  private point(p: Vec3, lift: number): THREE.Vector3 {
    const r = Math.hypot(p.x, p.y, p.z);
    const k = (this.radius + this.ground.heightAt(p) + lift) / r;
    return new THREE.Vector3(p.x * k, p.y * k, p.z * k);
  }

  // A mark standing on the ground at p, its up the normal there.
  private standing(p: Vec3, lift: number, scale: number): THREE.Matrix4 {
    const n = new THREE.Vector3(p.x, p.y, p.z).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(UP, n);
    return new THREE.Matrix4().compose(
      this.point(p, lift),
      q,
      new THREE.Vector3(scale, scale, scale),
    );
  }

  private slerp(a: Vec3, b: Vec3, t: number): Vec3 {
    const va = new THREE.Vector3(a.x, a.y, a.z).normalize();
    const vb = new THREE.Vector3(b.x, b.y, b.z).normalize();
    const angle = va.angleTo(vb);
    if (angle < 1e-6) return a;
    const s = Math.sin(angle);
    const out = va
      .multiplyScalar(Math.sin((1 - t) * angle) / s)
      .add(vb.multiplyScalar(Math.sin(t * angle) / s))
      .multiplyScalar(this.radius);
    return { x: out.x, y: out.y, z: out.z };
  }

  // Keep the full snapshot for the minimap and events. Only submit the
  // two meshes and glow on tiles that could also show their plinths.
  setCacheTiles(tiles: Readonly<Uint8Array>): void {
    if (tiles === this.cacheTiles) return;
    this.cacheTiles = tiles;
    if (this.shownCaches) this.placeCaches(this.shownCaches);
  }

  private placeCaches(caches: readonly SnapCache[]): void {
    const colors = this.cacheGlow.geometry.getAttribute('color') as THREE.BufferAttribute;
    const positions = this.cacheGlow.geometry.getAttribute('position') as THREE.BufferAttribute;
    // A cache the list no longer carries needs hiding no more.
    const listed = new Set(caches.map((c) => c[0]));
    for (const id of this.hidden) if (!listed.has(id)) this.hidden.delete(id);
    let n = 0;
    for (const c of caches) {
      if (n >= MAX_CACHES) break;
      const [id, x, y, z, kind] = c;
      if (this.hidden.has(id)) continue;
      const look = cacheLook(kind);
      const p = { x, y, z };
      if (this.cacheTiles && !this.cacheTiles[tileOf(p)]) continue;
      const m = this.standing(p, 0, look.scale);
      this.chests.setMatrixAt(n, m);
      this.lids.setMatrixAt(n, m);
      this.chests.setColorAt(n, new THREE.Color(look.body));
      this.lids.setColorAt(n, new THREE.Color(look.lid));
      const g = this.point(p, look.lift);
      positions.setXYZ(n, g.x, g.y, g.z);
      colors.setXYZ(n, look.glow[0], look.glow[1], look.glow[2]);
      n++;
    }
    this.chests.count = n;
    this.lids.count = n;
    this.chests.instanceMatrix.needsUpdate = true;
    this.lids.instanceMatrix.needsUpdate = true;
    if (this.chests.instanceColor) this.chests.instanceColor.needsUpdate = true;
    if (this.lids.instanceColor) this.lids.instanceColor.needsUpdate = true;
    positions.needsUpdate = true;
    colors.needsUpdate = true;
    this.cacheGlow.geometry.setDrawRange(0, n);
  }

  // A cue from the HUD (render/royale_cues.ts): a cache opened, or an
  // opening broken.
  private onCue(cue: RoyaleCue): void {
    if (cue.kind === 'cache_open') this.openNow(cue.cacheId);
    else if (cue.kind === 'cache_crack') this.crackAt(cue.cacheId);
    else if (cue.kind === 'seedfall_land') this.impactAt(cue.at);
    else if (cue.kind === 'pad_slam') this.slamAt(cue.at);
  }

  private cacheById(cacheId: number): SnapCache | undefined {
    return this.shownCaches?.find((c) => c[0] === cacheId);
  }

  // A cache opened: it goes at once, before the next list says so, and
  // bursts where it stood.
  openNow(cacheId: number): void {
    const c = this.cacheById(cacheId);
    if (!c || this.hidden.has(cacheId)) return;
    this.hidden.add(cacheId);
    if (this.shownCaches) this.placeCaches(this.shownCaches);
    this.burst({ x: c[1], y: c[2], z: c[3] }, c[4]);
  }

  // The lid flips back, gold sparks fly, a column stands for 1.2 s: twice
  // as tall and gold for a golden cache and a Seedfall's.
  private burst(p: Vec3, kind: number, startMs = this.startNow()): void {
    while (this.bursts.length >= MAX_BURSTS) this.endBurst(this.bursts.shift()!);
    const look = cacheLook(kind);
    const rich = kind > 0;
    const normal = new THREE.Vector3(p.x, p.y, p.z).normalize();
    const base = this.point(p, 0);
    const q = new THREE.Quaternion().setFromUnitVectors(UP, normal);

    const lidMat = new THREE.MeshLambertMaterial({
      color: look.lid,
      vertexColors: true,
      emissive: rich ? 0x493017 : 0x241709,
      transparent: true,
    });
    const lid = new THREE.Mesh(this.burstLidGeo, lidMat);
    lid.position.copy(CACHE_HINGE).multiplyScalar(look.scale).applyQuaternion(q).add(base);
    lid.quaternion.copy(q);
    lid.scale.setScalar(look.scale);
    this.group.add(lid);

    const columnMat = new THREE.MeshBasicMaterial({
      color: rich ? 0xffd34a : 0xfff0c0,
      map: this.column,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
    });
    const column = new THREE.Mesh(this.burstColumnGeo, columnMat);
    column.position.copy(base);
    column.quaternion.copy(q);
    column.userData.h = rich ? 12 : 6;
    column.scale.set(look.scale, 0.05, look.scale);
    this.group.add(column);

    const sparkGeo = new THREE.BufferGeometry();
    const pos = new Float32Array(SPARKS * 3);
    const vel = new Float32Array(SPARKS * 3);
    const start = this.point(p, 0.7);
    const a = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    const b = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    for (let i = 0; i < SPARKS; i++) {
      pos[i * 3] = start.x;
      pos[i * 3 + 1] = start.y;
      pos[i * 3 + 2] = start.z;
      const ang = Math.random() * Math.PI * 2;
      const out = 1.2 + Math.random() * 2.2;
      const up = 3.5 + Math.random() * 4.5;
      const v = normal
        .clone()
        .multiplyScalar(up)
        .addScaledVector(a, Math.cos(ang) * out)
        .addScaledVector(b, Math.sin(ang) * out);
      vel[i * 3] = v.x;
      vel[i * 3 + 1] = v.y;
      vel[i * 3 + 2] = v.z;
    }
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const sparkMat = new THREE.PointsMaterial({
      size: rich ? 0.75 : 0.55,
      map: this.sparkTexture,
      color: 0xffd060,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    const sparks = new THREE.Points(sparkGeo, sparkMat);
    sparks.frustumCulled = false;
    this.group.add(sparks);

    this.bursts.push({
      startMs,
      lid,
      column,
      sparks,
      velocities: vel,
      base,
      normal,
      turn: q.clone(),
    });
  }

  private endBurst(b: Burst): void {
    for (const o of [b.lid, b.column, b.sparks]) {
      this.group.remove(o);
      (o.material as THREE.Material).dispose();
    }
    b.sparks.geometry.dispose();
  }

  // A broken opening: a red ring swells and fades at the cache.
  crackAt(cacheId: number): void {
    const c = this.cacheById(cacheId);
    if (!c) return;
    this.wave(
      { x: c[1], y: c[2], z: c[3] },
      this.crackGeo,
      0xff3a2a,
      true,
      CRACK_MS,
      0.8,
      2.6,
      0.9,
    );
  }

  // A Quakestep landing: an amber shockwave out to the Graft's reach and
  // a ring of dust, no column (a champion's blow, not a seed's).
  slamAt(p: Vec3): void {
    const reach = QUAKESTEP_REACH_M;
    this.wave(p, this.crackGeo, 0xffb45a, true, SHOCK_MS, 0.5, reach * 1.4, 1);
    this.wave(p, this.dustGeo, 0xb89a70, false, DUST_MS, reach * 0.4, reach * 1.6, 0.6);
  }

  // A seed crashed down: a gold-white shockwave runs out past its reach,
  // dust rolls after it, and a flash goes up its column.

  impactAt(p: Vec3): void {
    const reach = SEEDFALL_IMPACT_M;
    this.wave(p, this.crackGeo, 0xfff0c0, true, SHOCK_MS, 1, reach * 3, 1);
    this.wave(p, this.dustGeo, 0xb89a70, false, DUST_MS, reach * 0.5, reach * 2.4, 0.6);
    while (this.flashes.length >= MAX_BURSTS) this.endFlash(this.flashes.shift()!);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xfff6d8,
      map: this.column,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
    });
    const column = new THREE.Mesh(this.burstColumnGeo, mat);
    const normal = new THREE.Vector3(p.x, p.y, p.z).normalize();
    column.position.copy(this.point(p, 0));
    column.quaternion.setFromUnitVectors(UP, normal);
    column.scale.set(3, 0.05, 3);
    this.group.add(column);
    this.flashes.push({ startMs: this.startNow(), column });
  }

  // A champion come down fresh (an Arrival, a return): a pale ring and a
  // puff of dust at its feet.
  arrivalDust(p: Vec3): void {
    this.wave(p, this.crackGeo, 0xe8dcc0, true, 600, 0.8, 2.8, 0.7);
    this.wave(p, this.dustGeo, 0xcbb48a, false, 1100, 0.6, 3.6, 0.6);
  }

  private endFlash(f: Flash): void {
    this.group.remove(f.column);
    (f.column.material as THREE.Material).dispose();
  }

  private wave(
    p: Vec3,
    geo: THREE.RingGeometry,
    color: number,
    additive: boolean,
    ms: number,
    r0: number,
    r1: number,
    peak: number,
  ): void {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: peak,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      side: THREE.DoubleSide,
      fog: false,
    });
    const ring = new THREE.Mesh(geo, mat);
    ring.matrixAutoUpdate = false;
    ring.matrix.copy(this.standing(p, 0.12, r0));
    this.group.add(ring);
    this.cracks.push({ startMs: this.startNow(), ring, ms, r0, r1, peak });
  }

  // When an effect built now starts.
  private startNow(): number {
    return this.lastNow ?? this.clock();
  }

  // The bursts and the cracks, every frame.
  private stepEffects(now: number): void {
    const dt = Math.min(0.05, Math.max(0, (now - (this.lastNow ?? now)) / 1000));
    this.lastNow = now;
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i]!;
      const age = now - b.startMs;
      if (age >= BURST_MS) {
        this.endBurst(b);
        this.bursts.splice(i, 1);
        continue;
      }
      const k = age / BURST_MS;
      // The lid swings back on its hinge, then fades.
      const swing = Math.min(1, age / LID_MS);
      const open = -1.9 * (1 - (1 - swing) * (1 - swing));
      b.lid.quaternion.copy(b.turn).multiply(SWING.setFromAxisAngle(X_AXIS, open));
      (b.lid.material as THREE.MeshLambertMaterial).opacity = 1 - k * k;
      // The column rises fast and fades.
      const rise = Math.min(1, age / 220);
      b.column.scale.y = Math.max(0.05, (b.column.userData.h as number) * rise);
      (b.column.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - k);
      // The sparks fly and fall back toward the planet.
      const pos = b.sparks.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = pos.array as Float32Array;
      for (let j = 0; j < SPARKS; j++) {
        const o = j * 3;
        b.velocities[o] = (b.velocities[o] ?? 0) - b.normal.x * 9 * dt;
        b.velocities[o + 1] = (b.velocities[o + 1] ?? 0) - b.normal.y * 9 * dt;
        b.velocities[o + 2] = (b.velocities[o + 2] ?? 0) - b.normal.z * 9 * dt;
        arr[o] = (arr[o] ?? 0) + (b.velocities[o] ?? 0) * dt;
        arr[o + 1] = (arr[o + 1] ?? 0) + (b.velocities[o + 1] ?? 0) * dt;
        arr[o + 2] = (arr[o + 2] ?? 0) + (b.velocities[o + 2] ?? 0) * dt;
      }
      pos.needsUpdate = true;
      (b.sparks.material as THREE.PointsMaterial).opacity = 1 - k;
    }
    for (let i = this.cracks.length - 1; i >= 0; i--) {
      const c = this.cracks[i]!;
      const age = now - c.startMs;
      if (age >= c.ms) {
        this.group.remove(c.ring);
        (c.ring.material as THREE.Material).dispose();
        this.cracks.splice(i, 1);
        continue;
      }
      const k = age / c.ms;
      // Fast out, easing: a wave, not a slide.
      const r = c.r0 + (c.r1 - c.r0) * (1 - (1 - k) * (1 - k));
      const m = c.ring.matrix.clone();
      const pos = new THREE.Vector3();
      const q = new THREE.Quaternion();
      m.decompose(pos, q, new THREE.Vector3());
      c.ring.matrix.compose(pos, q, new THREE.Vector3(r, 1, r));
      (c.ring.material as THREE.MeshBasicMaterial).opacity = c.peak * (1 - k);
    }
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i]!;
      const age = now - f.startMs;
      if (age >= FLASH_MS) {
        this.endFlash(f);
        this.flashes.splice(i, 1);
        continue;
      }
      const k = age / FLASH_MS;
      f.column.scale.y = Math.max(0.05, FLASH_H * Math.min(1, age / 120));
      (f.column.material as THREE.MeshBasicMaterial).opacity = (1 - k) * (1 - k);
    }
  }

  // The pillars of the frame, from the mode's blocks: each Seedfall not
  // yet opened, counting down to its landing and lit once landed; each
  // Rising, and each mark while shown (ui/royale_hunted.ts), at `time`.
  static pillarsOf(royale: SnapRoyale | null, time = 0): Pillar[] {
    const out: Pillar[] = [];
    if (royale?.st !== 'play') return out;
    for (const s of royale.sf ?? []) {
      out.push({
        kind: 'seedfall',
        at: { x: s[1], y: s[2], z: s[3] },
        until: s[4],
        lit: s[5] === 1,
      });
    }
    out.push(...huntedPillars(royale, time));
    return out;
  }

  update(
    now: number,
    caches: readonly SnapCache[],
    royale: SnapRoyale | null,
    dropping: boolean,
    time = 0,
    // Where the renderer draws a champion, when the stage tells it: the
    // Grace's shimmer stands there (else at the snapshot's point, eased).
    unitAt?: (unitId: number) => Vec3 | null,
    // In the Respawn wait (planet_stage.ts, ui/royale_return.ts waitMarks):
    // the own pick of where to come back, where the drop's tall light
    // stands, where the champion fell, one dot of the drop's in the fall's
    // red, and the own Burr's carrier, a larger dot in the Burr's color.
    wait: { pick: Vec3 | null; fell: Vec3 | null; burr: Vec3 | null } | null = null,
  ): void {
    if (caches !== this.shownCaches) {
      this.shownCaches = caches;
      this.placeCaches(caches);
    }
    this.stepEffects(now);
    const t = now / 1000;
    this.cacheGlowMat.size = 3 + 0.5 * Math.sin(t * 2.4);
    this.cacheGlowMat.opacity = 0.75 + 0.2 * Math.sin(t * 2.4);
    this.beaconMat.opacity = 0.42 + 0.12 * Math.sin(t * 1.3);
    this.padGlowMat.opacity = 0.4 + 0.2 * Math.sin(t * 3.1);
    const drop = dropping ? royale?.drop : undefined;
    const own = drop ? { x: drop[0], y: drop[1], z: drop[2] } : (wait?.pick ?? null);
    this.pickBeam.visible = own !== null;
    if (own) {
      this.pickBeam.matrix.copy(this.standing(own, 0, 1));
      this.pickBeam.matrix.decompose(
        this.pickBeam.position,
        this.pickBeam.quaternion,
        this.pickBeam.scale,
      );
    }
    const fell = wait?.fell;
    const others: readonly WirePoint[] = dropping
      ? (royale?.picks ?? [])
      : fell
        ? [[fell.x, fell.y, fell.z]]
        : [];
    this.pickMat.color.setHex(dropping || !fell ? PICK_COLOR : FELL_COLOR);
    const positions = this.picks.geometry.getAttribute('position') as THREE.BufferAttribute;
    const n = Math.min(MAX_PICKS, others.length);
    for (let i = 0; i < n; i++) {
      const [x, y, z] = others[i]!;
      const g = this.point({ x, y, z }, 1.2);
      positions.setXYZ(i, g.x, g.y, g.z);
    }
    positions.needsUpdate = true;
    this.picks.geometry.setDrawRange(0, n);
    this.pickMat.size = 15 + 3 * Math.sin(t * 5);
    const mates: readonly WirePoint[] = dropping ? (royale?.cp ?? []) : [];
    const matePositions = this.matePicks.geometry.getAttribute('position') as THREE.BufferAttribute;
    const m = Math.min(MAX_MATE_PICKS, mates.length);
    for (let i = 0; i < m; i++) {
      const [x, y, z] = mates[i]!;
      const g = this.point({ x, y, z }, 1.4);
      matePositions.setXYZ(i, g.x, g.y, g.z);
    }
    matePositions.needsUpdate = true;
    this.matePicks.geometry.setDrawRange(0, m);
    this.matePickMat.size = 19 + 3 * Math.sin(t * 5);
    const burr = wait?.burr ?? null;
    this.burrDot.visible = burr !== null;
    if (burr) {
      const g = this.point(burr, 1.6);
      const at = this.burrDot.geometry.getAttribute('position') as THREE.BufferAttribute;
      at.setXYZ(0, g.x, g.y, g.z);
      at.needsUpdate = true;
      this.burrMat.size = 20 + 4 * Math.sin(t * 3.3);
    }
    this.pillars.setPillars(PlanetMarks.pillarsOf(royale, time), time, now);
    this.grace.update(royale?.st === 'play' ? gracesOf(royale) : [], time, now, unitAt);
  }

  dispose(): void {
    this.stopCues();
    for (const b of this.bursts) this.endBurst(b);
    this.bursts.length = 0;
    for (const c of this.cracks) (c.ring.material as THREE.Material).dispose();
    this.cracks.length = 0;
    for (const f of this.flashes) this.endFlash(f);
    this.flashes.length = 0;
    for (const o of this.owned) o.dispose();
  }
}
