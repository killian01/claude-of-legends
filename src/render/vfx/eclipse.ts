// Ashvyn's R. All flights and debris sample zone time, including late reveals.
import * as THREE from 'three';
import { figure, instances } from '../figures/duel';
import type { SpellVisual } from './catalog';
import { flatDisc, zoneBorder } from './shapes';
import type { VfxSystem } from './system';

const FIRST = 500;
const END = 3000;
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => 1 - (1 - clamp(x)) ** 3;
const accents = new Set([4, 10, 15, 23, 30, 38, 43, 50, 57]);
const shafts = Array.from({ length: 59 }, (_, index) => {
  const i = index - 1;
  const first = index === 0;
  const heavy = first || accents.has(i);
  const land = first
    ? FIRST
    : FIRST + 48 + 40.55 * i + Math.sin(i * 2.39) * 10 + 16 * Math.sin(i * 0.68);
  const radius = first ? 0 : 0.82 * Math.sqrt((i * 0.381966 + 0.24) % 1);
  const angle = 2.754 * i + 0.29 * Math.sin(i * 5.13);
  const slope = 0.42 + 0.16 * Math.sin(i * 1.41);
  const yaw = 0.38 * Math.cos(i * 0.77);
  return {
    first,
    heavy,
    land,
    reduced: heavy || i % 6 === 2,
    flight: first ? 410 : 268 + 46 * Math.cos(1.76 * i + 0.77),
    hold: heavy ? 820 : 445 + 90 * Math.sin(i * 2.17),
    x: radius * Math.cos(angle),
    z: radius * Math.sin(angle),
    height: first ? 12 : 8.5 + 1.32 * Math.cos(i * 1.43),
    size: first ? 1.45 : (heavy ? 1.03 : 0.72) + 0.11 * Math.sin(i * 1.61),
    yaw,
    pitch: Math.atan2(1, slope),
    dx: slope * Math.cos(yaw),
    dz: -slope * Math.sin(yaw),
  };
});

const pose = new THREE.Object3D();
const tint = new THREE.Color();
function place(batch: ReturnType<typeof instances>) {
  pose.updateMatrix();
  batch.setMatrixAt(batch.count++, pose.matrix);
}

class Bombardment extends THREE.Group {
  private readonly mark = figure('deathmark');
  private readonly ribs = figure('ribs');
  private readonly cracks = figure('eclipseFaults');
  private readonly arrows = instances('starfall', shafts.length);
  private readonly tails = instances('meteor', shafts.length);
  private readonly blasts = instances('impactCrown', shafts.length);
  private readonly rocks = instances('eclipseShard', 128);
  private readonly batches = [this.arrows, this.tails, this.blasts, this.rocks];
  private time?: number;

  constructor(radius: number, hostile: boolean) {
    super();
    this.mark.position.y = 0.087;
    this.mark.scale.set(radius, 1, radius);
    this.ribs.scale.set(radius, 0.01, radius);
    this.cracks.position.y = 0.13;
    this.arrows.name = 'rain';
    this.tails.renderOrder = 7;
    this.tails.material.blending = this.blasts.material.blending = THREE.AdditiveBlending;
    this.tails.material.opacity = 0.6;
    this.add(
      flatDisc(radius, 0x080311, 0.69, 0.07),
      zoneBorder(radius, hostile, 0x996aff),
      this.mark,
      this.ribs,
      this.cracks,
      ...this.batches,
    );
  }

  update(fx: VfxSystem, x: number, z: number, r: number, age: number) {
    const last = this.time ?? age;
    const time = Math.max(last, age);
    this.time = time;
    const reduced = fx.reducedEffects;
    const open = ease((time - FIRST) / 230);
    const close = clamp((END - time) / 205);
    const pulse = reduced || time < FIRST ? 0 : (1 - clamp((time % FIRST) / 260)) ** 2;
    this.ribs.visible = !reduced && open > 0;
    this.ribs.scale.y = open * close * (0.53 + 0.19 * pulse);
    this.ribs.material.opacity = 0.83 * open * close;
    this.mark.material.opacity = reduced ? 0.55 : (0.23 + open * (0.13 + 0.29 * pulse)) * close;
    this.cracks.visible = !reduced && open > 0;
    this.cracks.scale.set(r * open, 1, r * open);
    this.cracks.material.opacity = (0.13 + 0.73 * pulse) * close;
    for (const batch of this.batches) batch.count = 0;

    for (const arrow of shafts) {
      if (reduced && !arrow.reduced) continue;
      const since = time - arrow.land;
      const hold = reduced ? 154 : arrow.hold;
      if (since < -arrow.flight || since >= hold || time >= END) continue;
      const tx = arrow.x * r,
        tz = arrow.z * r;
      const t = clamp(1 + since / arrow.flight);
      const burn = clamp((hold - since) / (reduced ? 95 : 245)) * close;
      const size = arrow.size * ease(t * 4) * burn * (reduced ? 0.72 : 1);
      const height = arrow.height * (1 - t) * (1 + 0.58 * t) * (reduced ? 0.57 : 1);
      // The mesh points along +X. Keep the point on its line of travel
      // while the head sinks in and the shaft burns back to ground level.
      const y = height + size * (0.55 - 0.37 * ease(since / 45)) * Math.sin(arrow.pitch);
      pose.position.set(tx - y * arrow.dx, y + 0.04, tz - y * arrow.dz);
      pose.rotation.set(0, arrow.yaw, -arrow.pitch, 'YXZ');
      pose.scale.set(size, size * 1.85, size * 1.85);
      const heat = 1 - clamp(since / 190);
      tint.setRGB(0.87 + heat, 0.68 + heat, 1.36 + heat);
      fx.painting?.color(tint);
      this.arrows.setColorAt(this.arrows.count, tint);
      place(this.arrows);

      if (!reduced && since < 85) {
        const fade = 1 - clamp(since / 85);
        pose.position.set(tx - height * arrow.dx, height + 0.1, tz - height * arrow.dz);
        pose.rotateX(5 * t + arrow.land);
        pose.scale.set(7.4 * size * fade, size * fade, size * fade);
        place(this.tails);
      }
      if (
        !reduced &&
        burn < 1 &&
        burn > 0 &&
        time < END - 205 &&
        fx.particles.roomForTrails &&
        Math.floor(since / 55) > Math.floor((last - arrow.land) / 55)
      ) {
        const h = y + 3.4 * size * Math.sin(arrow.pitch);
        fx.particles.spawn({
          x: x + tx - h * arrow.dx,
          y: h,
          z: z + tz - h * arrow.dz,
          vy: 2.4,
          vx: -1.5,
          life: 0.23,
          color0: 0xffc7ff,
          color1: 0x7d2aff,
          size0: 0.45,
          size1: 0.07,
        });
      }
      if (since < 0) continue;
      if (!reduced) this.impact(arrow, tx, tz, since, close);
      // Fire once on crossing contact. Don't replay stale sounds after a hitch.
      if (last >= arrow.land || since > 85) continue;
      const px = x + tx,
        pz = z + tz;
      if (arrow.first) {
        fx.onSound('eclipse_break', px, pz);
        if (!reduced) {
          fx.lightPulse(px, pz, 0x651aff, 39, 329);
          fx.glowFlash(px, 0.27, pz, 4.5, 0x692aff, 0.22);
          fx.rings.spawn(px, pz, r * 0.98, 0x995aff, 375, { width: 0.12, alpha: 0.82 });
        }
      } else {
        if (arrow.heavy) fx.onSound('moon_rain', px, pz);
        fx.sparkBurst(px, 0.12, pz, 0xe7d9ff, arrow.heavy ? 8 : 3, 4.8, {
          life: 0.26,
          size: 0.28,
          gravity: 22,
          up: 5.8,
        });
        if (!reduced) fx.glowFlash(px, 0.2, pz, arrow.heavy ? 2.45 : 1.18, 0x8e40ff, 0.16);
      }
      if (!reduced && arrow.heavy) fx.smokePuffs(px, pz, 0x401885, 2, 0.33);
    }
    for (const batch of this.batches) batch.instanceMatrix.needsUpdate = true;
    if (this.arrows.instanceColor) this.arrows.instanceColor.needsUpdate = true;
  }

  private impact(arrow: (typeof shafts)[number], x: number, z: number, age: number, close: number) {
    const life = age / (arrow.heavy ? 420 : 290);
    if (life >= 1) return;
    if (age < 215) {
      const t = age / 215;
      const w = arrow.size * 1.37 * ease(t * 2) * (1 - t ** 3) * close;
      pose.position.set(x, 0.16, z);
      pose.rotation.set(0, arrow.land, 0);
      pose.scale.set(w, w * (1.7 - 1.6 * t), w);
      place(this.blasts);
    }
    const count = arrow.first ? 17 : arrow.heavy ? 8 : 3;
    for (let j = 0; j < count; j++) {
      const a = arrow.land + j * 2.4;
      const d = arrow.size * (1.28 + 0.58 * Math.cos(a * 3)) * life;
      const h = arrow.size * (1.12 + 0.64 * Math.sin(a * 2)) * 4 * life * (1 - life);
      const scale = arrow.size * (0.19 + 0.055 * Math.cos(a)) * (1 - life ** 3) * close;
      pose.position.set(x + d * Math.cos(a), h, z + d * Math.sin(a));
      pose.rotation.set(a + 5 * life, a, 3 * life - a);
      pose.scale.set(scale, scale * 2, scale);
      place(this.rocks);
    }
  }
}

export const bombardment: SpellVisual = {
  zone: (r, _, hostile) => new Bombardment(r, hostile),
  zoneTick: (fx, holder, x, z, r, age) => (holder as Bombardment).update(fx, x, z, r, age),
};
