import type * as THREE from 'three';
import { type EmberTimes, emberTimes } from '../../net/ember';
import type { Unit } from '../../sim/unit';
import { ornament } from '../figures/spellwork';
import { CinderWard, guardLanding } from './dain_guard';
import type { VfxSystem } from './system';
import { disposeEffect } from './timed';

export const GUARD_RADIUS = 2.5;
type Flame = ReturnType<typeof ornament>;

// One per visible Dain. The two spells can overlap. Guard begins at
// landing in crews. Solo has only a brief flame, with no area damage.
export class Embers {
  // The shared glow stands in until the authored ward's file is in.
  private guard?: Flame;
  private ward?: CinderWard;
  // The slabs sinking after the guard ran out, still on the body.
  private sinking?: THREE.Object3D;
  private guardEnd = 0;
  private fists?: [Flame, Flame];
  private fistEnd = 0;
  private readonly hands: (THREE.Object3D | undefined)[] = [];
  private visible = false;
  constructor(private readonly holder: THREE.Object3D) {}

  sync(u: Readonly<Unit> & { fire?: EmberTimes }, time: number, fx: VfxSystem) {
    if (!this.holder.visible || u.dead) {
      this.clear();
      return;
    }
    const active = u.fire ?? emberTimes(u, time);
    const guard = active?.[0] ?? 0;
    const rescue = u.champion?.abilities.W.spec.kind === 'dash';
    const fists = active?.[1] ?? 0;
    const { x, z } = u.pos;
    if (guard > time && !this.guarding) {
      this.ward = CinderWard.on(this.holder);
      if (!this.ward) {
        this.guard = ornament('guard');
        this.holder.add(this.guard);
      }
      if (this.visible && rescue) {
        fx.rings.spawn(x, z, GUARD_RADIUS, 0xff973e, 370, { width: 0.17, alpha: 0.8 });
        fx.sparkBurst(x, 0.6, z, 0xffbe55, 10, 5, { life: 0.38, up: 5 });
        fx.onSound('guard_land', x, z);
        guardLanding(fx, x, z, GUARD_RADIUS);
      }
    } else if (guard <= time && this.guarding) {
      const broken = rescue && this.guardEnd > time + 0.005;
      if (broken) {
        fx.rings.spawn(x, z, GUARD_RADIUS, 0xff4a22, 300, { width: 0.26, alpha: 0.95 });
        fx.sparkBurst(x, 1, z, 0xffac20, 16, 7, { life: 0.38, size: 0.39 });
        fx.onSound('cinder_break', x, z);
      } else if (rescue) fx.onSound('guard_sink', x, z);
      if (this.ward) {
        if (broken) this.ward.burst(fx, x, z, GUARD_RADIUS);
        else this.sinking = this.ward.sink(fx);
      }
      if (this.guard) this.drop(this.guard);
      this.guard = undefined;
      this.ward = undefined;
    }
    if (fists > time && !this.fists) {
      this.fists = [ornament('fist'), ornament('fist')];
      this.holder.add(...this.fists);
    } else if (fists <= time && this.fists) {
      if (this.fistEnd > time + 0.005) {
        fx.glowFlash(x, 1.56, z, 1.45, 0xffcc66, 0.14);
        fx.sparkBurst(x, 1.48, z, 0xff8a30, 6, 4, { life: 0.25, size: 0.23 });
      }
      for (const flame of this.fists) this.drop(flame);
      this.fists = undefined;
    }
    this.guardEnd = guard;
    this.fistEnd = fists;
    this.visible = true;
  }
  get guarding(): boolean {
    return this.guard !== undefined || this.ward !== undefined;
  }

  tick(now: number, time: number) {
    this.ward?.tick(now, this.guardEnd - time);
    const glow = this.guard;
    if (glow) {
      const remaining = this.guardEnd - time;
      const open = Math.min(1, Math.max(0, 3 - remaining) * 8);
      glow.rotation.y = now * 0.0017;
      glow.scale.set(1, 0.61 + 0.39 * open + 0.031 * Math.sin(now * 0.012), 1);
      glow.material.opacity = 0.63 * Math.min(1, Math.max(0, remaining) * 4);
    }
    if (!this.fists) return;
    for (let i = 0; i < 2; i++) {
      const flame = this.fists[i]!;
      this.hands[i] ??= this.holder.getObjectByName(i === 0 ? 'L_Hand' : 'R_Hand');
      const hand = this.hands[i];
      if (hand) {
        hand.getWorldPosition(flame.position);
        this.holder.worldToLocal(flame.position);
      } else flame.position.set(i === 0 ? 0.85 : -0.85, 1.85, 0.49);
      flame.scale.setScalar(0.96 + 0.09 * Math.sin(now * 0.024 + 3 * i));
      flame.rotation.y = now * 0.009 + i;
      flame.material.opacity = 0.89;
    }
  }
  private drop(mesh: Flame) {
    mesh.removeFromParent();
    disposeEffect(mesh);
  }
  clear() {
    if (this.sinking?.parent) {
      this.sinking.removeFromParent();
      disposeEffect(this.sinking);
    }
    this.sinking = undefined;
    this.ward?.drop();
    this.ward = undefined;
    if (this.guard) this.drop(this.guard);
    if (this.fists) for (const flame of this.fists) this.drop(flame);
    this.guard = this.fists = undefined;
    this.hands.length = 0;
    this.visible = false;
  }
}
