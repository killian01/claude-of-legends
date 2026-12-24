// The spell VFX engine: owns every pooled primitive (particles, shock
// rings, pillars, bolts, decals, debris, light pulses), a delayed-beat
// queue (staggered layers read bigger than one simultaneous blob), and the
// camera-shake budget hook. Presentation only; the renderer feeds it time.

import * as THREE from 'three';
import type { SfxName } from '../../game/sfx';
import type { Paint } from '../dye';
import { PULSE_DECAY, SPARING_DECAY } from '../spell_light';
import type { GroundHeight } from '../terrain';
import { LightningBolts } from './bolts';
import { type ChartRemap, framed, type SpawnFrame, tinted } from './chart_shift';
import { DebrisField } from './debris';
import { GroundDecals } from './decals';
import { ParticleCloud } from './particles';
import { LightPillars } from './pillars';
import { ShockRings } from './rings';
import { SPRITE } from './sprites';
import { TimedEffects } from './timed';

const LIGHT_POOL = 3;
const MAX_BEATS = 48;
const LOCAL_BURST = 64;
const LOCAL_RECOVERY_MS = 240;

interface LightSlot {
  light: THREE.PointLight;
  bornAt: number;
  duration: number;
  peak: number;
  active: boolean;
}

export class VfxSystem {
  readonly particles: ParticleCloud;
  readonly rings: ShockRings;
  readonly pillars: LightPillars;
  readonly bolts: LightningBolts;
  readonly decals: GroundDecals;
  readonly debris: DebrisField;
  // Authored effect objects living for a fixed time (timed.ts).
  readonly timed: TimedEffects;
  // Injected by the renderer: adds trauma to the camera shake budget.
  onShake: (strength: number) => void = () => undefined;
  // Injected by the renderer: plays a sound at a beat of an effect, faded
  // with the distance from the camera like every other combat sound.
  onSound: (name: SfxName, x: number, z: number) => void = () => undefined;
  private readonly beats: { at: number; fn: () => void; epoch: number; paint: Paint | null }[] = [];
  private readonly lights: LightSlot[] = [];
  // The planet's chart (vfx/chart_shift.ts): the epoch it is in, bumped by
  // every re-center, and the carry from an earlier epoch's points to now.
  // A beat remembers the epoch it was queued in and fires through the
  // carry, so the points it captured land where they meant. Live beats
  // (epoch -1) read the scene as it is and are never carried. Unused on
  // the plane: the epoch stays 0 and nothing carries.
  chartEpoch = 0;
  chartCarry: ((epoch: number) => ChartRemap | null) | null = null;
  private readonly frame: SpawnFrame = { map: null };
  private firing: number | null = null;
  private reduced = false;
  // A small fixed pool, one budget per cluster of overlapping impacts.
  private readonly bursts = Array.from({ length: 16 }, () => ({ x: 0, z: 0, used: 0 }));

  get reducedEffects() {
    return this.reduced;
  }

  // Whose paint what is spawned from here takes (render/dye.ts: the caster
  // wears an earned skin), and what that spawns later too. Null leaves the
  // colours. The host sets it for each cast and clears it after.
  paintAs(paint: Paint | null): void {
    this.frame.paint = paint;
  }

  get painting(): Paint | null {
    return this.frame.paint ?? null;
  }

  // Only decorative layers change. Keep warnings, zone borders,
  // projectiles and the beat queue on the same timeline.
  setReducedEffects(on: boolean) {
    if (on === this.reduced) return;
    this.reduced = on;
    this.particles.setReduced(on);
    for (const burst of this.bursts) burst.used = 0;
    this.debris.reduced = on;
    if (on) {
      for (const s of this.lights) {
        s.active = false;
        s.light.intensity = 0;
      }
    }
  }

  // `lightPool`: how many pooled lights, none on a lean context
  // (game/quality_memory.ts), where a pulse then lights nothing.
  constructor(
    scene: THREE.Scene,
    private readonly groundHeight?: GroundHeight,
    lightPool = LIGHT_POOL,
  ) {
    this.timed = new TimedEffects(scene, this.frame);
    this.particles = new ParticleCloud(scene, groundHeight, this.frame);
    this.rings = new ShockRings(scene, groundHeight, this.frame);
    this.pillars = new LightPillars(scene, groundHeight, this.frame);
    this.bolts = new LightningBolts(scene, groundHeight, this.frame);
    this.decals = new GroundDecals(scene, groundHeight, this.frame);
    this.debris = new DebrisField(scene, groundHeight, this.frame);
    // The light pool is created eagerly and stays visible at intensity 0:
    // Three bakes the light COUNT into every lit material's program, so a
    // light appearing mid-fight would relink all of them (the woc lesson).
    for (let i = 0; i < lightPool; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 26, PULSE_DECAY);
      light.position.set(0, 3, 0);
      // Placed at each pulse, carried by rechart.
      light.userData.chartFixed = true;
      scene.add(light);
      this.lights.push({ light, bornAt: 0, duration: 1, peak: 0, active: false });
    }
  }

  // A beat queued from inside another inherits its epoch: it captured
  // the same points. `live` marks a beat that reads the scene when it
  // fires (where a body stands then) and must not be carried.
  schedule(delayMs: number, fn: () => void, live = false): void {
    if (this.beats.length >= MAX_BEATS) return;
    const epoch = live ? -1 : (this.firing ?? this.chartEpoch);
    const paint = this.frame.paint ?? null;
    this.beats.push({ at: performance.now() + delayMs, fn, epoch, paint });
  }

  // The planet's chart moved: everything alive carried with the ground.
  rechart(map: ChartRemap): void {
    this.particles.rechart(map);
    for (const burst of this.bursts) burst.used = 0;
    this.debris.rechart(map);
    this.bolts.rechart(map);
    for (const s of this.lights) {
      const q = map(s.light.position.x, s.light.position.z);
      s.light.position.x = q.x;
      s.light.position.z = q.z;
    }
  }

  // The lights of the pool, for a host that has to place them itself.
  pooledLights(): readonly THREE.PointLight[] {
    return this.lights.map((s) => s.light);
  }

  // The ground under a point, for effects placed by absolute height.
  groundAt(x: number, z: number): number {
    return this.groundHeight?.(x, z) ?? 0;
  }

  // `sparing`: a pulse lit at its own caster's feet, which a spared body
  // takes on its edge alone (spell_light.ts).
  lightPulse(
    x: number,
    z: number,
    color: number,
    intensity: number,
    durationMs: number,
    sparing = false,
  ): void {
    if (this.reduced || this.lights.length === 0) return;
    ({ x, z } = framed(this.frame, x, z));
    const now = performance.now();
    // Nearby hits should share one flash. Keep the strongest attack and
    // let it decay even when the windup requests another pulse each frame.
    let slot = this.lights[0]!;
    let weakest = Infinity;
    for (const s of this.lights) {
      const age = (now - s.bornAt) / s.duration;
      const strength = !s.active || age >= 1 ? 0 : age < 0.12 ? s.peak : s.light.intensity;
      const dx = x - s.light.position.x;
      const dz = z - s.light.position.z;
      if (s.active && age < 1 && dx * dx + dz * dz < 4) {
        slot = s;
        weakest = strength;
        break;
      }
      if (strength < weakest) {
        weakest = strength;
        slot = s;
      }
    }
    if (weakest >= intensity) return;
    slot.active = true;
    slot.bornAt = now;
    slot.duration = durationMs;
    slot.peak = intensity;
    slot.light.decay = sparing ? SPARING_DECAY : PULSE_DECAY;
    slot.light.color.set(tinted(this.frame, color));
    slot.light.position.set(x, 3 + (this.groundHeight?.(x, z) ?? 0), z);
  }

  // A short, bright cross at contact and a fan that carries the hit
  // forward. Reuse the particle atlas, including on the shadowless rung.
  contact(
    x: number,
    z: number,
    dx: number,
    dz: number,
    color: number,
    size = 1,
    height = 1.05,
  ): void {
    const heading = Math.atan2(dz, dx);
    const axis = Math.atan2(dx, -dz * 0.85);
    for (const along of [true, false]) {
      this.particles.spawn({
        x,
        y: height,
        z,
        rot: along ? axis : axis + Math.PI / 2,
        sprite: SPRITE.spark,
        life: along ? 0.16 : 0.12,
        size0: (along ? 2.45 : 1.55) * size,
        size1: 0.15,
        color0: along ? 0xfff8d9 : color,
        color1: color,
      });
    }
    for (let i = -2; i <= 2; i++) {
      const angle = heading + i * 0.51;
      const speed = (7 - Math.abs(i)) * size;
      const streak = Math.abs(i) === 1;
      this.particles.spawn({
        x,
        y: height - 0.05,
        z,
        vx: Math.cos(angle) * speed,
        vz: Math.sin(angle) * speed,
        vy: 1 + (i + 2) * 0.6,
        gravity: 13,
        drag: 1.5,
        sprite: streak ? SPRITE.spark : SPRITE.fleck,
        rot: Math.atan2(Math.cos(angle), -Math.sin(angle) * 0.85),
        life: 0.22 + 0.04 * Math.abs(i),
        size0: (streak ? 0.98 : 0.42) * size,
        size1: 0.04,
        color0: streak ? color : 0xffffff,
        color1: color,
      });
    }
  }

  // The quality ladder and a crowded particle pool thin only garnish.
  // Stop before allocating spawn data so busy fights also cost less CPU.
  lean = false;
  private garnish(x: number, z: number, count: number): number {
    if (!this.particles.roomForTrails) count = Math.ceil(count / 4);
    else if (this.lean) count = Math.ceil(count / 2);
    ({ x, z } = framed(this.frame, x, z));
    let cluster = this.bursts[0]!;
    for (const b of this.bursts) {
      const dx = x - b.x;
      const dz = z - b.z;
      if (b.used > 0 && dx * dx + dz * dz < 9) {
        cluster = b;
        break;
      }
      if (b.used < cluster.used) cluster = b;
    }
    if (cluster.used === 0 || (cluster.x - x) ** 2 + (cluster.z - z) ** 2 >= 9) {
      cluster.x = x;
      cluster.z = z;
      cluster.used = 0;
    }
    const n = Math.min(count, Math.floor(LOCAL_BURST - cluster.used));
    cluster.used += n;
    return n;
  }

  // A radial burst of hot sparks; the workhorse impact garnish.
  sparkBurst(
    x: number,
    y: number,
    z: number,
    color: number,
    count: number,
    speed: number,
    opts?: { life?: number; size?: number; gravity?: number; up?: number; sprite?: number },
  ): void {
    const n = this.garnish(x, z, count);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.35 + Math.random() * 0.65);
      this.particles.spawn({
        x,
        y,
        z,
        vx: Math.cos(a) * v,
        vy: (opts?.up ?? speed * 0.55) * (0.3 + Math.random() * 0.7),
        vz: Math.sin(a) * v,
        life: (opts?.life ?? 0.55) * (0.6 + Math.random() * 0.8),
        size0: (opts?.size ?? 0.5) * (0.7 + Math.random() * 0.6),
        size1: 0.08,
        color0: 0xffffff,
        color1: color,
        alpha0: 1,
        alpha1: 0,
        sprite: opts?.sprite ?? SPRITE.fleck,
        gravity: opts?.gravity ?? 16,
        drag: 1.2,
      });
    }
  }

  // One big soft flash; the white-hot center of any explosion.
  glowFlash(x: number, y: number, z: number, size: number, color: number, lifeS = 0.3): void {
    if (this.reduced) return;
    this.particles.spawn({
      x,
      y,
      z,
      life: lifeS,
      size0: size * 0.5,
      size1: size,
      color0: 0xffffff,
      color1: color,
      alpha0: 0.95,
      alpha1: 0,
      sprite: SPRITE.glow,
    });
  }

  // Lazy smoke puffs drifting up; reads as aftermath, tint dim.
  smokePuffs(x: number, z: number, color: number, count: number, radius: number): void {
    const n = this.garnish(x, z, count);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * radius;
      this.particles.spawn({
        x: x + Math.cos(a) * r,
        y: 0.4,
        z: z + Math.sin(a) * r,
        vy: 1.6 + Math.random() * 1.2,
        life: 0.9 + Math.random() * 0.7,
        size0: 0.8,
        size1: 2.4,
        color0: color,
        alpha0: 0.4,
        alpha1: 0,
        sprite: SPRITE.smoke,
        rot: Math.random() * Math.PI * 2,
        rotVel: (Math.random() * 2 - 1) * 0.8,
        drag: 0.6,
      });
    }
  }

  update(now: number, dtMs: number, camDir: THREE.Vector3): void {
    for (let i = this.beats.length - 1; i >= 0; i--) {
      const beat = this.beats[i]!;
      if (now >= beat.at) {
        this.beats.splice(i, 1);
        const stale = beat.epoch >= 0 && beat.epoch !== this.chartEpoch;
        this.frame.map = stale ? (this.chartCarry?.(beat.epoch) ?? null) : null;
        this.firing = beat.epoch >= 0 ? beat.epoch : null;
        this.frame.paint = beat.paint;
        try {
          beat.fn();
        } finally {
          this.frame.map = null;
          this.frame.paint = null;
          this.firing = null;
        }
      }
    }
    const dtS = Math.min(0.1, dtMs / 1000);
    this.timed.update(now);
    this.particles.update(dtS);
    this.rings.update(now);
    this.pillars.update(now);
    this.bolts.update(now, camDir);
    this.decals.update(now);
    this.debris.update(dtS);
    const recovered = (Math.max(0, dtMs) * LOCAL_BURST) / LOCAL_RECOVERY_MS;
    for (const b of this.bursts) b.used = Math.max(0, b.used - recovered);
    for (const s of this.lights) {
      if (!s.active) continue;
      const t = (now - s.bornAt) / s.duration;
      if (t >= 1) {
        s.active = false;
        s.peak = 0;
        s.light.intensity = 0;
        continue;
      }
      // Fast attack, quadratic decay.
      const k = t < 0.12 ? t / 0.12 : (1 - (t - 0.12) / 0.88) ** 2;
      s.light.intensity = s.peak * k;
    }
  }
}
