// Ember Flurry built in Blender (scripts/build_dain_flurry.py): Dain knocks
// his fists together and the clash throws fire, cinder closes round both
// hands and burns there while the strike is armed, and the strike that lands
// breaks it on the struck body: the rock flies to pieces, a crown of flame is
// thrown to the splash's edge, the ground keeps a burnt star. Authored at the
// sim's splash radius (2, src/sim/content/champions/dain.ts), so what burns is
// what is drawn. The sim owns the armed strike and its splash; this is visual
// only.
import * as THREE from 'three';
import { emberFlurryTemplate, setOpacity } from './dain_fx';
import { cinderPart, heatRock } from './dain_guard';
import { ramp, setMorphPose } from './sylra_fx';
import type { VfxSystem } from './system';
import { disposeEffect } from './timed';

// The file's own numbers, held to the sim's by tests/dain_flurry.test.ts.
export const FLURRY_AUTHORED_RADIUS = 2;
export const FLURRY_POSES = { flame: 4, clash: 6, blow: 8, shards: 8 } as const;
const FPS = 24;
const FLAME = 0xff7a24;
const MAGMA = 0xff8a2a;
const HOT = 0xffc070;

// His fists meet on frame 2 of the gesture (Cast_E, scripts/dain_motion.py).
export const CLASH_AT_MS = (2 / FPS) * 1000;
export const CLASH_MS = 380;
export const KINDLE_MS = 200;
export const LICK_MS = 420;
export const BLOW_MS = 640;
export const SHARDS_MS = 760;
export const STAR_MS = 3400;

const part = (name: string, kind: 'flame' | 'rock' | 'ground') =>
  cinderPart(emberFlurryTemplate(), name, kind);

export function clashAt(ageMs: number): { pose: number; opacity: number } {
  const t = Math.min(1, Math.max(0, ageMs / CLASH_MS));
  return {
    pose: FLURRY_POSES.clash * (1 - (1 - t) ** 2),
    opacity: 1 - ramp(t, 0.45, 0.55),
  };
}

// The cinder closing round a hand once the fists have met: nothing before,
// then a little past its size and back.
export function kindleAt(sinceMs: number): number {
  const t = Math.min(1, Math.max(0, (sinceMs - CLASH_AT_MS) / KINDLE_MS));
  return t === 0 ? 0 : 1 + 1.9 * (t - 1) ** 3 + 0.9 * (t - 1) ** 2;
}

export function blowAt(ageMs: number): { pose: number; opacity: number } {
  const t = Math.min(1, Math.max(0, ageMs / BLOW_MS));
  return {
    pose: FLURRY_POSES.blow * (1 - (1 - t) ** 1.8),
    opacity: 1 - ramp(t, 0.5, 0.5),
  };
}

// The broken cinder: thrown at white heat, cooling as it flies, gone as it
// lands. The heat lifts its paint, so a flung piece never reads as a black lump.
export function shardsAt(ageMs: number): { pose: number; opacity: number; heat: number } {
  const t = Math.min(1, Math.max(0, ageMs / SHARDS_MS));
  return { pose: FLURRY_POSES.shards * t, opacity: 1 - ramp(t, 0.78, 0.22), heat: 1 - t };
}

export function starAt(ageMs: number): number {
  const rise = Math.min(1, ageMs / 80);
  const fall = 1 - Math.max(0, (ageMs - 1200) / (STAR_MS - 1200));
  return Math.max(0, rise * fall);
}

const HAND = { L: 'L_Hand', R: 'R_Hand' } as const;
const FOREARM = { L: 'L_Forearm', R: 'R_Forearm' } as const;
type Side = keyof typeof HAND;
const SIDES: readonly Side[] = ['L', 'R'];
const FORWARD = new THREE.Vector3(0, 0, 1);
const elbow = new THREE.Vector3();

// A hand in the holder's own space: where it is, and the way the forearm
// points it. False while the body is still loading.
function handPose(
  holder: THREE.Object3D,
  bones: Map<string, THREE.Object3D>,
  side: Side,
  at: THREE.Vector3,
  along: THREE.Vector3,
): boolean {
  const bone = (name: string) => {
    let found = bones.get(name);
    if (!found) {
      found = holder.getObjectByName(name);
      if (found) bones.set(name, found);
    }
    return found;
  };
  const hand = bone(HAND[side]);
  if (!hand) return false;
  holder.worldToLocal(hand.getWorldPosition(at));
  const fore = bone(FOREARM[side]);
  if (fore) along.copy(at).sub(holder.worldToLocal(fore.getWorldPosition(elbow)));
  if (!fore || along.lengthSq() < 1e-6) along.copy(FORWARD);
  along.normalize();
  return true;
}

// The clash, on the cast: the burst waits for the fists to meet and opens
// between them, wherever the gesture has carried them.
export function flurryClash(
  fx: VfxSystem,
  x: number,
  z: number,
  dirX: number,
  dirZ: number,
  body: THREE.Object3D | undefined,
): void {
  const px = x + dirX * 1.1;
  const pz = z + dirZ * 1.1;
  fx.schedule(CLASH_AT_MS, () => {
    const y = fx.groundAt(px, pz) + 2.9;
    fx.glowFlash(px, y, pz, 1.7, HOT, 0.12);
    fx.sparkBurst(px, y, pz, FLAME, 22, 9, { life: 0.45, size: 0.36, gravity: 12 });
    fx.lightPulse(px, pz, FLAME, 12, 360);
    fx.onShake(0.08);
  });
  const burst = body && !fx.reducedEffects ? part('Dain_FlurryClash', 'flame') : undefined;
  if (!body || !burst) return;
  burst.name = 'Dain_FlurryClashAt';
  const bones = new Map<string, THREE.Object3D>();
  const [l, r, way] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  let met = false;
  fx.timed.attachTo(body, burst, CLASH_AT_MS + CLASH_MS, (age) => {
    burst.visible = age >= CLASH_AT_MS;
    if (!burst.visible) return;
    // Thrown from where they met: it does not follow the hands apart.
    if (!met) {
      met = true;
      if (handPose(body, bones, 'L', l, way) && handPose(body, bones, 'R', r, way))
        burst.position.addVectors(l, r).multiplyScalar(0.5);
      else burst.position.set(0, 2.9, 1.1);
    }
    const at = clashAt(age - CLASH_AT_MS);
    setMorphPose(burst, at.pose);
    setOpacity(burst, at.opacity);
  });
}

// The cinder worn on both hands while the strike is armed. Undefined until
// the file is in (the shared fist glow stands in then).
export class CinderFists {
  private readonly hands: { root: THREE.Group; rock?: THREE.Object3D; flame?: THREE.Object3D }[];
  private readonly bones = new Map<string, THREE.Object3D>();
  private readonly along = new THREE.Vector3();
  private bornAt = -1;

  private constructor(private readonly holder: THREE.Object3D) {
    this.hands = SIDES.map((side) => {
      const root = new THREE.Group();
      root.name = `Dain_FlurryFist_${side}`;
      root.visible = false;
      const rock = part('Dain_FlurryGauntlet', 'rock');
      const flame = part('Dain_FlurryFlame', 'flame');
      if (rock) root.add(rock);
      if (flame) root.add(flame);
      holder.add(root);
      return { root, rock, flame };
    });
  }

  static on(holder: THREE.Object3D): CinderFists | undefined {
    if (!emberFlurryTemplate()?.getObjectByName('Dain_FlurryGauntlet')) return undefined;
    return new CinderFists(holder);
  }

  tick(now: number, remainingS: number): void {
    if (this.bornAt < 0) this.bornAt = now;
    const size = kindleAt(now - this.bornAt);
    // Going out unspent, the fire dies first and the rock with it.
    const left = Math.min(1, Math.max(0, remainingS) * 4);
    for (const [i, { root, rock, flame }] of this.hands.entries()) {
      root.visible =
        size > 0 && handPose(this.holder, this.bones, SIDES[i]!, root.position, this.along);
      if (!root.visible) continue;
      root.quaternion.setFromUnitVectors(FORWARD, this.along);
      root.scale.setScalar(size * (0.6 + 0.4 * left));
      if (rock) setOpacity(rock, left);
      if (flame) {
        const lick = ((now + i * LICK_MS * 0.4) % LICK_MS) / LICK_MS;
        setMorphPose(flame, lick * FLURRY_POSES.flame);
        setOpacity(flame, 0.9 * left);
      }
    }
  }

  drop(): void {
    for (const { root } of this.hands) {
      root.removeFromParent();
      disposeEffect(root);
    }
  }
}

// The blow that spends them: at (x, z), the struck body, thrown on the way he
// struck. The rock breaks there, not in the air before him.
export function flurryBlow(fx: VfxSystem, x: number, z: number, dirX: number, dirZ: number): void {
  const y = fx.groundAt(x, z);
  fx.onSound('flurry_blow', x, z);
  fx.glowFlash(x, y + 1.7, z, 1.8, HOT, 0.12);
  fx.sparkBurst(x, y + 1.6, z, FLAME, 26, 11, { life: 0.55, size: 0.42, gravity: 12 });
  fx.rings.spawn(x, z, FLURRY_AUTHORED_RADIUS, FLAME, 320, { alpha: 0.45, width: 0.2 });
  fx.lightPulse(x, z, FLAME, 13, 400);
  fx.onShake(0.18);
  const at = (name: string, lift: number, object: THREE.Object3D) => {
    const root = new THREE.Group();
    root.name = name;
    root.position.set(x, y + lift, z);
    root.rotation.y = Math.atan2(dirX, dirZ);
    root.add(object);
    return root;
  };
  const crown = part('Dain_FlurryBlow', 'flame');
  if (crown)
    fx.timed.attach(at('Dain_FlurryBlowAt', 0, crown), BLOW_MS, (age) => {
      const now = blowAt(age);
      setMorphPose(crown, now.pose);
      setOpacity(crown, now.opacity);
    });
  const star = part('Dain_FlurryScorch', 'ground');
  if (star)
    fx.timed.attach(at('Dain_FlurryStarAt', 0.05, star), STAR_MS, (age) =>
      setOpacity(star, starAt(age)),
    );
  if (fx.reducedEffects) return;
  const shards = part('Dain_FlurryShards', 'rock');
  if (shards)
    fx.timed.attach(at('Dain_FlurryShardsAt', 0, shards), SHARDS_MS, (age) => {
      const now = shardsAt(age);
      setMorphPose(shards, now.pose);
      setOpacity(shards, now.opacity);
      heatRock(shards, now.heat);
    });
  for (let i = 0; i < 4; i++)
    fx.schedule(220 + i * 300, () =>
      fx.sparkBurst(x, fx.groundAt(x, z) + 0.25, z, MAGMA, 4, 1.6, {
        life: 0.9,
        size: 0.28,
        gravity: -2.5,
      }),
    );
}
