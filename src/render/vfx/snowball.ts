// The Snowfall's snowball (CONTEXT.md: Snowball; src/sim/snowfall.ts): a ball
// of packed snow in flight shedding powder, and the burst on whoever it
// hits: a white flash, lumps thrown, a cloud of powder and a splash of snow
// left on the ground. Anyone throws it, so it belongs to no champion's file.

import * as THREE from 'three';
import { lumpGeometry } from '../snowfall';
import type { SpellVisual } from './catalog';
import { SPRITE } from './sprites';

const SNOW = 0xeaf4ff;
const SHADE = 0xa9c4e6;

function buildSnowball(radius: number): THREE.Object3D {
  const holder = new THREE.Group();
  const ball = new THREE.Mesh(
    lumpGeometry(radius, 18, 0.07),
    new THREE.MeshStandardMaterial({
      color: 0xd5e3f6,
      roughness: 0.85,
      emissive: 0x44618c,
      emissiveIntensity: 0.4,
    }),
  );
  ball.castShadow = true;
  holder.add(ball);
  holder.userData.stretch = false;
  return holder;
}

export const SNOWBALL_VISUAL: SpellVisual = {
  projectilePalette: { main: SHADE, glow: SNOW },
  modeledTrail: true,
  projectile: buildSnowball,
  projectileTick: (fx, x, z, dtMs, _colors, _now, holder) => {
    holder.rotation.z -= dtMs * 0.012;
    const y = holder.position.y - fx.groundAt(x, z);
    fx.sparkBurst(x, y, z, SNOW, 1, 0.9, { life: 0.4, size: 0.34, gravity: 3, up: 0.5 });
  },
  impact: (fx, x, z) => {
    fx.glowFlash(x, 1.2, z, 2.6, SNOW, 0.16);
    fx.sparkBurst(x, 1.2, z, SNOW, 22, 7.5, { life: 0.55, size: 0.46, gravity: 15, up: 5 });
    fx.sparkBurst(x, 1.1, z, SHADE, 10, 4, { life: 0.7, size: 0.7, gravity: 11, up: 4 });
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      fx.particles.spawn({
        x: x + Math.cos(a) * 0.4,
        y: 0.9 + (i % 3) * 0.25,
        z: z + Math.sin(a) * 0.4,
        vx: Math.cos(a) * 2.2,
        vz: Math.sin(a) * 2.2,
        vy: 0.6,
        drag: 2.4,
        life: 0.75,
        size0: 0.9,
        size1: 2.3,
        color0: SNOW,
        color1: SHADE,
        alpha0: 0.62,
        alpha1: 0,
        sprite: SPRITE.smoke,
        rot: a,
        rotVel: 0.5,
      });
    }
    fx.rings.spawn(x, z, 1.7, SNOW, 340, { width: 0.3, alpha: 0.7 });
    fx.onSound('spell_hit', x, z);
  },
};
