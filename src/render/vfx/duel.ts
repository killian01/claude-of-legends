// Combat figures from scripts/orchard/duel.py. The flight axis is +X.
// Only the geometry is shared. Each cast owns its tint, pose and fade.
import * as THREE from 'three';
import type { Vec2 } from '../../sim/types';
import type { Unit } from '../../sim/unit';
import { bodyEffectScale, championVisualDef } from '../champions/manifest';
import type { Paint } from '../dye';
import { dyeEffect } from '../dye_object';
import { type Figure, figure } from '../figures/duel';
import type { SpellVisual } from './catalog';
import { bombardment } from './eclipse';
import { BOW_SCALE, Nightbow } from './nightbow';
import { arrowTravel, chargeArrow, pinningArrow } from './pinning_arrow';
import { SPRITE } from './sprites';
import type { VfxSystem } from './system';
import { disposeEffect } from './timed';

const ice = 0x7feeff;
const moon = 0xd5a2ff;
const clamp = (x: number) => Math.min(1, Math.max(0, x));

// The weapon follows the turning attacker. The bright edge crosses forward
// on the simulation's strike beat. The hand then releases the arc.
export function meleeCut(
  fx: VfxSystem,
  body: THREE.Object3D,
  champion: string,
  windup: number,
  reach: number,
  alive: () => boolean,
) {
  const cut = championVisualDef(champion)?.cut;
  const color = champion === 'fenn' ? ice : cut?.color;
  if (color === undefined || fx.reducedEffects || fx.timed.count >= 32) return;
  const heavy = cut?.style === 'heavy';
  const lift = bodyEffectScale(champion);
  const fist = cut?.style === 'fist';
  const side = body.userData.backhand ? -1 : 1;
  body.userData.backhand = side > 0;
  const arc = figure('cut', color);
  const radius = Math.max(0.94, Math.min(2.12, reach - 0.26));
  const lead = Math.min(windup, heavy ? 136 : 90);
  const tail = heavy ? 178 : 130;
  fx.timed.attachTo(body, arc, windup + tail, (age) => {
    const d = age - windup;
    arc.visible = d >= -lead && body.visible && alive();
    if (!arc.visible) return;
    const a = clamp(1 + d / Math.max(1, lead));
    const b = clamp(d / tail);
    const sweep = a * a + 0.68 * (1 - (1 - b) ** 3);
    const size = radius * (0.66 + 0.34 * a + 0.12 * b);
    arc.scale.set(size, heavy ? 1.65 * lift : 1, size * (fist ? 0.45 : 0.82) * (0.28 + 0.72 * a));
    arc.rotation.set(
      side * (heavy ? 0.65 : 0.26),
      -Math.PI / 2 + side * (sweep - 1),
      0.32 * (1 - sweep),
    );
    arc.position.y = lift * ((heavy ? 1.28 : 1.02) - 0.42 * sweep);
    arc.material.opacity = 0.94 * a * (1 - b) ** 2;
  });
}

function shatter(
  fx: VfxSystem,
  x: number,
  z: number,
  size: number,
  color: number,
  splinters = false,
) {
  fx.glowFlash(x, 0.68, z, size * 1.7, color, 0.155);
  fx.sparkBurst(x, 0.61, z, color, fx.reducedEffects ? 3 : 8, 6, {
    life: 0.25,
    size: 0.33,
    gravity: 11,
  });
  if (fx.reducedEffects || fx.timed.count >= 32) return;
  const shards = splinters ? figure('splinters') : figure('shatter', color);
  shards.position.set(x, fx.groundAt(x, z) + 0.27, z);
  fx.timed.attach(shards, 242, (age) => {
    const t = age / 242;
    const s = size * (1 - 0.84 * (1 - t) ** 4);
    shards.scale.set(s, s * (1.7 - t), s);
    shards.rotation.y = t * 0.38;
    shards.material.opacity = (1 - t) ** 1.4;
  });
}

function twinCut(fx: VfxSystem, x: number, z: number) {
  shatter(fx, x, z, 0.86, ice);
  if (fx.reducedEffects || fx.timed.count >= 32) return;
  for (const sign of [-1, 1]) {
    const arc = figure('cut', sign < 0 ? ice : moon);
    const delay = sign < 0 ? 0 : 49;
    arc.position.set(x, fx.groundAt(x, z) + 0.94, z);
    fx.timed.attach(arc, delay + 169, (age) => {
      const t = clamp((age - delay) / 169);
      arc.rotation.set(sign * 0.9, sign * (t - 0.4) - Math.PI / 2, 0);
      arc.scale.set(0.32, 1, 0.48 + t);
      arc.material.opacity = clamp(t * 9) * (1 - t);
    });
  }
}

// Small flecks peel away from the ribbons. Bound emission by time,
// including on high refresh displays, with no bursts after a long frame.
const flecks: NonNullable<SpellVisual['projectileTick']> = (fx, _x, _z, _dt, colors, now, mesh) => {
  if (fx.reducedEffects || !fx.particles.roomForTrails || now < (mesh.userData.nextFleck ?? 0))
    return;
  mesh.userData.nextFleck = now + 32;
  const dx = Math.cos(mesh.rotation.y);
  const dz = -Math.sin(mesh.rotation.y);
  const { x, y, z } = mesh.position;
  const span = mesh.name === 'fangs' ? 0.31 : 0.12;
  for (const side of [-1, 1]) {
    fx.particles.spawn({
      x: x - 0.48 * dx - side * span * dz,
      y,
      z: z - 0.48 * dz + side * span * dx,
      absoluteY: true,
      vx: -1.7 * dx - side * dz,
      vz: -1.7 * dz + side * dx,
      vy: 1.9 * Math.random() - 0.73,
      life: 0.18,
      size0: 0.31,
      size1: 0.04,
      color0: colors.glow,
      color1: colors.main,
      sprite: SPRITE.fleck,
      alpha0: 0.81,
    });
  }
};

function quickArrow() {
  const mesh = figure('quick');
  mesh.scale.setScalar(0.69);
  const trail = figure('meteor');
  trail.scale.set(4.65, 0.34, 0.34);
  trail.position.x = 0.54;
  trail.material.blending = THREE.AdditiveBlending;
  trail.material.opacity = 0.47;
  mesh.add(trail);
  return mesh;
}

const ash = { main: 0x6024d9, glow: 0x996aff };
const bone = 0xddd9ea;

// Each echo stays on ground already crossed. A wall, an early return or
// loss of vision stops the sequence without a hit at the original aim.
function shadowCut(fx: VfxSystem, x: number, z: number, yaw: number, side: number) {
  if (fx.reducedEffects || fx.timed.count >= 32) return;
  const slash = figure('shear');
  fx.sparkBurst(x, 0.59, z, ice, 6, 5.6, { life: 0.235, gravity: 6, size: 0.33 });
  fx.glowFlash(x, 0.78, z, 1.3, side === 1 ? ice : moon, 0.157);
  slash.position.set(x, fx.groundAt(x, z) + 0.08, z);
  fx.timed.attach(slash, 307, (age) => {
    const t = age / 307;
    const rise = 1 - (1 - clamp(t * 3.7)) ** 3;
    const width = (0.24 + 0.86 * rise) * (1 - 0.32 * t);
    slash.rotation.y = yaw + side * (0.36 - 0.33 * rise - 0.28 * t);
    slash.scale.set(0.81, 0.08 + rise * (1 - 0.28 * t), width);
    slash.material.opacity = 0.97 * (1 - clamp((t - 0.21) / 0.79)) ** 1.8;
  });
}

export const DUEL_SPELLS: Readonly<Record<string, SpellVisual>> = {
  ashvyn_A: {
    projectilePalette: ash,
    modeledTrail: true,
    projectile: quickArrow,
    projectileTick: (fx, x, z, dt, _, now, mesh) => {
      if (mesh.userData.bowFlash) {
        const at = mesh.position;
        fx.glowFlash(
          at.x,
          at.y - fx.groundAt(at.x, at.z),
          at.z,
          mesh.userData.bowFlash,
          0xa873ff,
          0.129,
        );
        mesh.userData.bowFlash = 0;
      }
      mesh.scale.x = Math.min(0.69, (0.55 + arrowTravel(mesh, x, z, dt)) / 4.11);
      mesh.children[0]!.visible = !fx.reducedEffects;
      flecks(fx, x, z, dt, ash, now, mesh);
    },
    impact: (fx, x, z) => {
      fx.sparkBurst(x, 0.8, z, bone, 5, 5, { life: 0.18, size: 0.26 });
      fx.glowFlash(x, 0.87, z, 1.21, ash.glow, 0.126);
    },
  },
  ashvyn_Q: {
    releaseSfx: 'moon_volley',
    windupTick: (fx, x, z, t) => {
      if (!fx.reducedEffects && fx.particles.roomForTrails) {
        const a = t * 7;
        fx.particles.spawn({
          x: x + Math.cos(a),
          z: z + Math.sin(a),
          y: 0.82,
          vx: -Math.cos(a) * 5,
          vz: -Math.sin(a) * 5,
          life: 0.17,
          size0: 0.24,
          size1: 0.04,
          color0: bone,
          color1: ash.main,
          sprite: SPRITE.fleck,
        });
      }
    },
    release: (fx, x, z, ax, az, _colors, exit) => {
      const shot = figure('volley');
      const center = new THREE.Vector3(x, fx.groundAt(x, z) + 1.08, z);
      const start = exit ?? center;
      shot.position.copy(start);
      shot.rotation.y = -Math.atan2(az - z, ax - x);
      fx.glowFlash(
        start.x,
        start.y - fx.groundAt(start.x, start.z),
        start.z,
        1.91,
        ash.glow,
        0.205,
      );
      if (!fx.reducedEffects) {
        for (let i = -3; i <= 3; i++) {
          const a = i * 0.157 - shot.rotation.y;
          fx.particles.spawn({
            x: start.x,
            y: start.y,
            absoluteY: true,
            z: start.z,
            vx: Math.cos(a) * 38,
            vz: Math.sin(a) * 38,
            life: 0.17,
            color0: bone,
            color1: ash.glow,
            size0: 0.66,
            size1: 0.12,
            sprite: SPRITE.fleck,
          });
        }
      }
      const light = fx.reducedEffects ? null : figure('volleyLight');
      if (light) {
        light.material.blending = THREE.AdditiveBlending;
        light.renderOrder = 6;
        shot.add(light);
        fx.lightPulse(x, z, ash.glow, 9, 175);
      }
      fx.timed.attach(shot, 258, (age) => {
        const t = age / 258;
        // The narrow fan leaves the grip, then opens over the original cone.
        const open = 1 - (1 - clamp(t * 2.7)) ** 2;
        if (exit) shot.position.lerpVectors(start, center, open);
        const s = fx.reducedEffects && !exit ? 1 : 0.13 + 0.87 * open;
        shot.scale.set(s, 1, s);
        if (light) {
          light.material.opacity = 0.86 * (1 - clamp((t - 0.34) / 0.59));
          light.scale.y = 1.4 - t;
        }
        shot.material.opacity = (1 - clamp((t - 0.36) / 0.64)) ** 1.5;
      });
    },
  },
  ashvyn_W: { castFx: (fx, x, z) => fx.sparkBurst(x, 0.5, z, ash.glow, 7, 5, { life: 0.25 }) },
  ashvyn_E: {
    modeledTrail: true,
    projectilePalette: ash,
    projectile: pinningArrow,
    projectileTick: (fx, x, z, dt, _, now, mesh) => {
      chargeArrow(mesh, x, z, dt, fx.reducedEffects);
      flecks(fx, x, z, dt, ash, now, mesh);
    },
    impact: (fx, x, z) => shatter(fx, x, z, 1.12, bone, true),
  },
  ashvyn_R: bombardment,
  fenn_Q: { castFx: (fx, x, z) => fx.glowFlash(x, 0.78, z, 1.6, ice, 0.13) },
  fenn_W: {
    modeledTrail: true,
    projectilePalette: { main: ice, glow: 0xdcc4ff },
    projectile: () => figure('fangs'),
    projectileTick: (fx, x, z, dt, colors, now, mesh) => {
      if (!fx.reducedEffects) mesh.rotation.x = Math.sin(now * 0.023) * 0.38;
      flecks(fx, x, z, dt, colors, now, mesh);
    },
    impact: twinCut,
  },
  fenn_E: {
    castFx: (fx, x, z) => fx.sparkBurst(x, 0.48, z, 0xae87ff, 9, 4, { life: 0.39, size: 0.45 }),
  },
  fenn_R: {
    releaseSfx: 'shadow_rush',
    release: (fx, x, z) => {
      fx.glowFlash(x, 0.85, z, 2.1, moon, 0.19);
      fx.lightPulse(x, z, ice, 14, 240);
      fx.rings.spawn(x, z, 1.4, moon, 224, { width: 0.11, alpha: 0.63 });
    },
  },
};

function release(mesh: Figure | undefined) {
  if (!mesh) return;
  mesh.removeFromParent();
  disposeEffect(mesh);
}

// Retain no absolute coordinates across chart changes. The wake is a child
// of the interpolated body. Only its length and direction come from ticks.
export class DuelMotion {
  nightbow?: Nightbow;
  private wake?: Figure;
  private veil?: Figure;
  private anchor?: Figure;
  private until = 0;
  private tag?: string;
  private yaw = 0;
  private distance = 0;
  private before = 0;
  private echoes = 0;
  private reduced = false;
  private seen = false;

  constructor(
    private readonly body: THREE.Object3D,
    private readonly paint: Paint | null = null,
  ) {}

  land(tag: string, fx: VfxSystem, { x, z }: Vec2) {
    if (tag === 'rhoka_Q') fx.rings.spawn(x, z, 2, 0xff794a, 280);
  }

  sync(
    u: Readonly<Unit> & { trail?: string },
    previous: Vec2,
    time: number,
    fx: VfxSystem,
    own: boolean,
  ) {
    const { paint } = this;
    if (!paint) {
      this.follow(u, previous, time, fx, own);
      return;
    }
    // What the sync hangs on the body is painted; the body itself is not.
    const had = new Set(this.body.children);
    fx.paintAs(paint);
    this.follow(u, previous, time, fx, own);
    fx.paintAs(null);
    for (const child of this.body.children) if (!had.has(child)) dyeEffect(child, paint);
    if (this.anchor) dyeEffect(this.anchor, paint);
  }

  private follow(
    u: Readonly<Unit> & { trail?: string },
    previous: Vec2,
    time: number,
    fx: VfxSystem,
    own: boolean,
  ) {
    if (!this.body.visible || u.dead) {
      this.clear();
      return;
    }
    const { x, z } = u.pos;
    const dx = x - previous.x;
    const dz = z - previous.z;
    const step = this.seen ? Math.hypot(dx, dz) : 0;
    this.seen = true;
    this.reduced = fx.reducedEffects;
    const tag = u.activeDash?.vfx ?? u.trail;
    if (u.championId === 'ashvyn') {
      this.nightbow ??= new Nightbow(this.body, this.paint);
      this.nightbow.sync(
        u.passiveStacks === 2,
        this.tag === 'ashvyn_W' && tag !== this.tag,
        fx,
        x,
        z,
      );
    }
    if (tag !== this.tag) {
      release(this.wake);
      this.wake = undefined;
      if (!tag && this.tag) this.land(this.tag, fx, u.pos);
      if (!tag && this.tag === 'fenn_Q') {
        fx.rings.spawn(x, z, 1.8, ice, 243, { width: 0.105, alpha: 0.72 });
        shatter(fx, x, z, 1.28, ice);
      }
      this.distance = this.echoes = 0;
      this.tag = tag;
    }
    this.before = this.distance;
    if (tag && step > 0.001 && step <= 7.1) {
      this.yaw = -Math.atan2(dz, dx);
      this.distance += step;
      if (tag === 'fenn_R') {
        // Space by travel, independent of the snapshot and frame rates.
        while (this.echoes < 4 && this.distance >= 0.42 + this.echoes * 1.59) {
          const s = (0.42 + this.echoes * 1.59 - this.before) / step;
          shadowCut(
            fx,
            previous.x + s * dx,
            previous.z + s * dz,
            this.yaw,
            this.echoes % 2 ? -1 : 1,
          );
          this.echoes++;
        }
      }
      if (tag === 'ashvyn_W' && !this.reduced && fx.particles.roomForTrails) {
        fx.smokePuffs(previous.x, previous.z, 0x391971, 2, 0.31);
        fx.sparkBurst(previous.x, 0.87, previous.z, moon, 3, 3.8, {
          life: 0.31,
          up: 3.1,
          size: 0.23,
        });
      }
      if (!this.wake) {
        this.wake = figure(tag === 'ashvyn_W' ? 'shroud' : 'wake');
        this.wake.position.y = 0.87 * (tag === 'ashvyn_W' ? BOW_SCALE : 1);
        if (tag === 'ashvyn_W' && !this.reduced) {
          const smoke = figure('soulSmoke');
          smoke.material.blending = THREE.AdditiveBlending;
          smoke.material.opacity = 0.94;
          this.wake.add(smoke);
        }
        this.body.add(this.wake);
      }
    }
    const hidden =
      u.championId === 'fenn' && u.statuses.some((s) => s.kind === 'stealth' && s.until > time);
    if (hidden && !this.veil) {
      this.veil = figure('veil');
      this.body.add(this.veil);
    } else if (!hidden && this.veil) {
      release(this.veil);
      this.veil = undefined;
    }
    // Only the owner sees the precise point to which the second R returns.
    const armed = own && u.championId === 'fenn' ? u.recastArmed : null;
    if (armed?.key === 'R' && armed.until > time && this.body.parent) {
      if (!this.anchor) {
        this.anchor = figure('anchor');
        this.body.parent.add(this.anchor);
      }
      const at = armed.origin;
      this.until = armed.until;
      this.anchor.position.set(at.x, fx.groundAt(at.x, at.z) + 0.135, at.z);
    } else if (this.anchor) {
      if (
        own &&
        time < this.until &&
        step > 1 &&
        Math.hypot(x - this.anchor.position.x, z - this.anchor.position.z) < 0.65
      ) {
        shatter(fx, x, z, 1.18, moon);
        shadowCut(fx, x, z, this.yaw + Math.PI, -1);
      }
      release(this.anchor);
      this.anchor = undefined;
    }
  }

  tick(now: number, time: number, alpha = 1, model?: THREE.Object3D) {
    const length = this.before + (this.distance - this.before) * clamp(alpha);
    this.nightbow?.tick(now, this.tag === 'ashvyn_W', length, model);
    if (this.wake) {
      const width = this.tag === 'fenn_R' ? 1 : 0.73;
      this.wake.rotation.y = this.yaw - this.body.rotation.y;
      const smoke = this.wake.children[0];
      if (smoke) {
        smoke.visible = !this.reduced;
        smoke.rotation.x = length * 1.18;
      }
      this.wake.scale.set(
        Math.min(length, this.tag === 'fenn_R' ? 4.2 : this.tag === 'ashvyn_W' ? 3.8 : 2.85),
        width,
        width,
      );
      this.wake.material.opacity = this.reduced ? 0.36 : 0.91;
    }
    if (this.veil) {
      this.veil.rotation.y = this.reduced ? 0 : now * 0.0024 - this.body.rotation.y;
      this.veil.material.opacity = this.reduced ? 0.41 : 0.7;
    }
    if (this.anchor) {
      this.anchor.visible = this.until > time;
      this.anchor.rotation.y = this.reduced ? 0 : now * 0.00052;
      this.anchor.scale.setScalar(0.68 + 0.32 * clamp((this.until - time) / 0.65));
    }
  }

  clear() {
    this.nightbow?.clear();
    this.distance = this.before = this.echoes = 0;
    release(this.anchor);
    release(this.veil);
    release(this.wake);
    this.anchor = this.veil = this.wake = undefined;
    this.tag = undefined;
    this.seen = false;
  }
}
