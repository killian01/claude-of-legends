import type * as THREE from 'three';
import { type EmberTimes, emberTimes } from '../../net/ember';
import type { Unit } from '../../sim/unit';
import type { Paint } from '../dye';
import { dyeEffect } from '../dye_object';
import { ornament } from '../figures/spellwork';
import { CinderFists, flurryBlow } from './dain_flurry';
import { CinderWard, guardLanding } from './dain_guard';
import type { VfxSystem } from './system';
import { disposeEffect } from './timed';

export const GUARD_RADIUS = 2.5;
// His reach edge to edge and the widest body he strikes, with a step's slack.
const BLOW_REACH = 6;
const ARM = 1.8;
// The longest a swing's windup runs before it lands.
const SWING_S = 1.2;
type Spot = { x: number; z: number };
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
  // The shared glows stand in until the authored cinder's file is in.
  private fists?: [Flame, Flame];
  private cinder?: CinderFists;
  // The swing in the air: where its target stands (null once it is gone), the
  // last place it was seen, from Dain, and when it began.
  private struck?: () => Spot | null;
  private seen?: Spot;
  private swungAt = Number.NEGATIVE_INFINITY;
  private pos: Spot = { x: 0, z: 0 };
  private time = 0;
  private fistEnd = 0;
  private readonly hands: (THREE.Object3D | undefined)[] = [];
  private visible = false;
  constructor(
    private readonly holder: THREE.Object3D,
    private readonly paint: Paint | null = null,
  ) {}

  sync(u: Readonly<Unit> & { fire?: EmberTimes }, time: number, fx: VfxSystem) {
    const { paint } = this;
    if (!paint) {
      this.follow(u, time, fx);
      return;
    }
    // What the sync hangs on his body is painted; the body itself is not.
    const had = new Set(this.holder.children);
    fx.paintAs(paint);
    this.follow(u, time, fx);
    fx.paintAs(null);
    for (const child of this.holder.children) if (!had.has(child)) dyeEffect(child, paint);
  }

  private follow(u: Readonly<Unit> & { fire?: EmberTimes }, time: number, fx: VfxSystem) {
    if (!this.holder.visible || u.dead) {
      this.clear();
      return;
    }
    const active = u.fire ?? emberTimes(u, time);
    const guard = active?.[0] ?? 0;
    const rescue = u.champion?.abilities.W.spec.kind === 'dash';
    const fists = active?.[1] ?? 0;
    const { x, z } = u.pos;
    this.pos = { x, z };
    // A replay taken back: what is gone was never spent.
    const rewound = time < this.time;
    this.time = time;
    this.look();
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
      const broken = rescue && !rewound && this.guardEnd > time + 0.005;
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
    if (fists > time && !this.armed) {
      this.cinder = CinderFists.on(this.holder);
      if (!this.cinder) {
        this.fists = [ornament('fist'), ornament('fist')];
        this.holder.add(...this.fists);
      }
    } else if (this.armed && fists !== this.fistEnd) {
      // Spent before its time, with or without a second one armed behind it.
      if (!rewound && this.fistEnd > time + 0.005) this.spend(fx, x, z);
      if (fists <= time) this.disarm();
    }
    this.guardEnd = guard;
    this.fistEnd = fists;
    this.visible = true;
  }
  // A swing has begun at someone: the blow that spends the fists lands there.
  swing(at: () => Spot | null) {
    this.struck = at;
    this.seen = undefined;
    this.swungAt = this.time;
    this.look();
  }
  // Kept from Dain, not from the map: a target the blow kills is gone by the
  // time it is drawn, and the planet's chart may have shifted under both.
  private look() {
    const at = this.struck?.();
    if (at) this.seen = { x: at.x - this.pos.x, z: at.z - this.pos.z };
  }
  private spend(fx: VfxSystem, x: number, z: number) {
    // No swing in the air: the fire was taken off him, and struck nobody.
    if (this.time - this.swungAt > SWING_S) return;
    const yaw = this.holder.rotation.y;
    let [dx, dz, out] = [Math.sin(yaw), Math.cos(yaw), ARM];
    const far = this.seen ? Math.hypot(this.seen.x, this.seen.z) : 0;
    if (this.seen && far > 0.05 && far < BLOW_REACH)
      [dx, dz, out] = [this.seen.x / far, this.seen.z / far, far];
    flurryBlow(fx, x + dx * out, z + dz * out, dx, dz);
    this.struck = this.seen = undefined;
  }
  private get armed(): boolean {
    return this.fists !== undefined || this.cinder !== undefined;
  }
  private disarm() {
    this.cinder?.drop();
    this.cinder = undefined;
    if (this.fists) for (const flame of this.fists) this.drop(flame);
    this.fists = undefined;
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
    this.cinder?.tick(now, this.fistEnd - time);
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
    this.disarm();
    this.struck = this.seen = undefined;
    this.swungAt = Number.NEGATIVE_INFINITY;
    this.guard = undefined;
    this.hands.length = 0;
    this.visible = false;
  }
}
