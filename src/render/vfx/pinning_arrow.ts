import * as THREE from 'three';
import { redye } from '../dye_object';
import { type Figure, figure, instances } from '../figures/duel';
import type { VfxSystem } from './system';
import { disposeEffect } from './timed';

const clamp = (n: number) => Math.min(1, Math.max(0, n));

export function pinningArrow() {
  const shaft = figure('arrow');
  shaft.scale.setScalar(1.13);
  const wake = figure('meteor');
  wake.position.x = 0.53;
  wake.material.blending = THREE.AdditiveBlending;
  wake.visible = false;
  shaft.add(wake);
  return shaft;
}

// Both arrows have a long trail baked into their geometry. Grow it over
// ground already crossed so the first frame stays clear of the archer.
export function arrowTravel(mesh: THREE.Object3D, x: number, z: number, dtMs: number) {
  const state = mesh.userData;
  const step = Math.hypot(x - (state.lastX ?? x), z - (state.lastZ ?? z));
  state.lastX = x;
  state.lastZ = z;
  // Bound discontinuities when the planet's local coordinate frame moves.
  state.distance = Math.min(6, (state.distance ?? 0) + Math.min(step, (26 * dtMs) / 1000 + 0.1));
  return state.distance as number;
}

// Charge over the visible flight only. The server decides whether a target
// is pinned, even when the shooter or the first part of the shot was hidden.
export function chargeArrow(
  mesh: THREE.Object3D,
  x: number,
  z: number,
  dtMs: number,
  reduced: boolean,
) {
  const travel = arrowTravel(mesh, x, z, dtMs);
  const charge = travel / 6;
  // The arrow tail reaches 4.51 behind its pivot at unit scale.
  const length = Math.min(1.13, (0.55 + travel) / 4.51);
  const wake = mesh.children[0] as Figure;
  wake.visible = !reduced;
  if (reduced) {
    mesh.scale.set(length, 1.13, 1.13);
    return;
  }
  const width = 0.18 + 0.66 * charge;
  wake.scale.set(1.8 + charge * 4.8, width, width);
  wake.rotation.x = charge * 4.7;
  wake.material.opacity = 0.21 + 0.52 * charge;
  mesh.scale.set(length, 1.13 + charge * 0.56, 1.13 + charge * 0.56);
}

const pose = new THREE.Object3D();
const LINKS = 5;
const ANGLES = Array.from({ length: 4 }, (_, i) => Math.PI * (0.25 + 0.5 * i));

// The shackle rides the victim, while the four stakes keep their compass
// bearings when a pinned champion turns to attack.
export class PinChains extends THREE.Group {
  private readonly cuff = figure('pinCuff');
  private readonly links = instances('pinLink', LINKS * ANGLES.length);
  private readonly stakes = instances('pinStake', ANGLES.length);

  constructor(
    body: THREE.Object3D,
    radius: number,
    private readonly startMs: number,
  ) {
    super();
    this.name = 'pinChains';
    this.cuff.rotation.y = Math.PI / 4;
    this.links.material.depthWrite = this.stakes.material.depthWrite = true;
    this.scale.setScalar(Math.min(1.3, Math.max(0.68, radius / 0.6)));
    this.add(this.cuff, this.stakes, this.links);
    body.add(this);
  }

  strike(fx: VfxSystem, x: number, z: number) {
    fx.onSound('chain', x, z);
    fx.rings.spawn(x, z, 2.4 * this.scale.x, 0x9d58ff, 260, { width: 0.14, alpha: 0.78 });
    fx.glowFlash(x, 0.68, z, 2.65, 0x7f31ff, 0.21);
    fx.lightPulse(x, z, 0x7139ff, 14, 228);
    fx.sparkBurst(x, 0.52, z, 0xe9caff, 12, 6, { life: 0.31, up: 6.7, gravity: 32, size: 0.32 });
  }

  tick(now: number, reduced: boolean) {
    const age = now - this.startMs;
    const rise = reduced ? 1 : 1 - (1 - clamp(age / 155)) ** 3;
    const taut = reduced ? 1 : clamp((age - 65) / 135);
    const pulse = reduced ? 0 : 1 - taut + 0.13 * Math.sin(age * 0.017);
    this.rotation.y = -(this.parent?.rotation.y ?? 0);
    this.cuff.position.y = 0.12 + rise * 0.71;
    this.cuff.scale.setScalar(1.32 - 0.32 * rise);
    this.cuff.material.color.setRGB(1 + pulse * 1.5, 1 + pulse, 1.6 + pulse);
    redye(this.cuff.material, this.cuff.material.color);
    this.links.material.color.copy(this.cuff.material.color);
    this.stakes.material.color.setRGB(1 + pulse * 1.6, 1 + pulse * 0.5, 1.75);
    redye(this.stakes.material, this.stakes.material.color);
    this.stakes.count = this.links.count = 0;
    for (const a of ANGLES) {
      const dx = Math.cos(a),
        dz = Math.sin(a);
      pose.position.set(2.12 * dx, 0.04, 2.12 * dz);
      pose.rotation.set(0, -a, 0, 'YXZ');
      pose.scale.set(1, rise, 1);
      pose.updateMatrix();
      this.stakes.setMatrixAt(this.stakes.count++, pose.matrix);
      for (let j = 0; j < LINKS; j++) {
        const u = (j + 0.5) / LINKS;
        const radius = 0.65 + 1.47 * u;
        const slack = (1 - taut) * 0.35;
        const y = 0.83 - u * 0.61 + slack * Math.sin(Math.PI * u);
        const angle = Math.atan2(-0.61 + slack * Math.PI * Math.cos(Math.PI * u), 1.47);
        pose.position.set(radius * dx, 0.05 + y * rise, radius * dz);
        pose.rotation.set(0.46 + (j * Math.PI) / 2, -a, angle, 'YZX');
        pose.scale.setScalar(reduced ? 1 : clamp((age - 16 * (LINKS - j - 1)) / 65));
        pose.updateMatrix();
        this.links.setMatrixAt(this.links.count++, pose.matrix);
      }
    }
    this.links.instanceMatrix.needsUpdate = this.stakes.instanceMatrix.needsUpdate = true;
  }

  release(fx?: VfxSystem) {
    if (fx && !fx.reducedEffects && this.parent) {
      const { x, z } = this.parent.position;
      for (const a of ANGLES) {
        const d = 1.5 * this.scale.x;
        const px = x + d * Math.cos(a),
          pz = z + d * Math.sin(a);
        fx.glowFlash(px, 0.44, pz, 1.18, 0x924fff, 0.15);
        fx.sparkBurst(px, 0.44, pz, 0xd4aaff, 5, 4.8, { life: 0.29, size: 0.28, gravity: 22 });
      }
    }
    this.removeFromParent();
    disposeEffect(this);
  }
}
