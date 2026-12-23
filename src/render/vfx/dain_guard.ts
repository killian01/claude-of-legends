// Cinder Guard built in Blender (scripts/build_dain_guard.py): Dain leaps to
// an ally and lands in a wall of flame thrown out to the burn's radius, slabs
// of cracked basalt tear up round him with their seams molten and a sheath of
// fire between them, and the ground he landed on is left charred. Broken
// early, the slabs are thrown out to the burst's edge; held out, they sink
// back. Authored at the sim's radius (2.5, src/sim/content/champions/dain.ts),
// so what burns is what is drawn. The sim owns the shield, its burn and its
// burst; this is visual only.
import * as THREE from 'three';
import { redye } from '../dye_object';
import { cinderGuardTemplate, setOpacity, softRim } from './dain_fx';
import { ramp, setMorphPose } from './sylra_fx';
import type { VfxSystem } from './system';
import { disposeEffect } from './timed';

// The file's own numbers, held to the sim's by tests/dain_guard.test.ts.
export const GUARD_AUTHORED_RADIUS = 2.5;
export const GUARD_POSES = { landing: 8, wardStand: 4, ward: 12 } as const;
const FPS = 24;
const FLAME = 0xff7a24;
const MAGMA = 0xff8a2a;
const HOT = 0xffc070;

export const LANDING_MS = 620;
export const SCORCH_MS = 4200;
export const WARD_RISE_MS = 220;
export const WARD_THROW_MS = 900;
export const WARD_SINK_MS = 420;

// The wall of flame thrown from his feet: out to the edge in a quarter of a
// second, then gone.
export function landingAt(ageMs: number): { pose: number; opacity: number } {
  const frame = (ageMs * FPS) / 1000;
  return {
    pose: Math.min(GUARD_POSES.landing, frame * 1.35),
    opacity: 0.95 * (1 - ramp(frame, 5, 10)),
  };
}

// The scorch: hot at once, cooling over its life.
export function scorchAt(ageMs: number): number {
  const rise = Math.min(1, ageMs / 90);
  const fall = 1 - Math.max(0, (ageMs - 1600) / (SCORCH_MS - 1600));
  return Math.max(0, rise * fall);
}

// The slabs tearing up from under him over the landing's first beat.
export function wardRise(sinceMs: number): number {
  const t = Math.min(1, Math.max(0, sinceMs / WARD_RISE_MS));
  return GUARD_POSES.wardStand * (1 - (1 - t) ** 3);
}

// Broken: the slabs thrown out tumbling, fading as they land.
// From the pose the slabs stood at (a break mid-rise throws them from there).
export function wardThrow(
  ageMs: number,
  from: number = GUARD_POSES.wardStand,
): { pose: number; opacity: number } {
  const t = Math.min(1, Math.max(0, ageMs / WARD_THROW_MS));
  const k = Math.min(1, (1 - (1 - t) ** 2) * 1.15);
  // Up to standing first, then out: the poses past the stand are the throw.
  const span = GUARD_POSES.ward - from;
  return {
    pose: from + span * k,
    opacity: 1 - ramp(t * 24, 14, 10),
  };
}

// Held out: the slabs sink back into the ground they came from.
export function wardSink(ageMs: number): { pose: number; opacity: number } {
  const t = Math.min(1, Math.max(0, ageMs / WARD_SINK_MS));
  return { pose: GUARD_POSES.wardStand * (1 - t * t), opacity: 1 - t * t };
}

// Fire that both glows and covers: added over what is behind it, and hiding it
// as far as it burns, so it keeps its orange on pale stone where fire only
// added washes out to white. Its rim goes soft like softRim's.
export const FIRE_COVER = 0.85;
export function coverFire(material: THREE.MeshBasicMaterial): void {
  softRim(material);
  const rim = material.onBeforeCompile;
  material.customProgramCacheKey = () => 'dain-cover-fire';
  material.blending = THREE.CustomBlending;
  material.blendSrc = THREE.OneFactor;
  material.blendDst = THREE.OneMinusSrcAlphaFactor;
  material.onBeforeCompile = (shader, renderer) => {
    rim.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <alphatest_fragment>',
      'diffuseColor.rgb *= diffuseColor.a;\n' +
        // The brightest channel, so blue fire covers as orange does.
        `diffuseColor.a = ${FIRE_COVER} * min(1.0, max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)));\n` +
        '#include <alphatest_fragment>',
    );
  };
}

// One part of an ember file on its own, its geometry shared, its look the
// game's: fire added with soft rims, rock its painted basalt unlit (its light
// is baked into its paint), a scorch drawn over the ground by its paint's
// alpha. Ember Flurry's file (dain_flurry.ts) is made of the same matter.
export function cinderPart(
  template: THREE.Object3D | undefined,
  name: string,
  kind: 'fire' | 'flame' | 'rock' | 'ground',
): THREE.Object3D | undefined {
  const found = template?.getObjectByName(name);
  if (!found) return undefined;
  const copy = found.clone(true);
  copy.position.set(0, 0, 0);
  const ground = kind === 'ground';
  const solid = kind === 'rock';
  copy.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!(mesh as { isMesh?: boolean }).isMesh) return;
    mesh.userData.sharedGeo = true;
    mesh.frustumCulled = false;
    mesh.renderOrder = ground ? 1 : solid ? 2 : 3;
    const authored = mesh.material as THREE.MeshStandardMaterial;
    const material = new THREE.MeshBasicMaterial({
      vertexColors: true,
      map: solid ? (authored.map ?? null) : null,
      // The slabs fade only as they are thrown or sink.
      transparent: true,
      depthWrite: solid,
      side: THREE.DoubleSide,
      blending: ground || solid ? THREE.NormalBlending : THREE.AdditiveBlending,
      toneMapped: false,
    });
    if (kind === 'flame') coverFire(material);
    else if (kind === 'fire') softRim(material);
    mesh.material = material;
  });
  return copy;
}

function guardPart(name: string): THREE.Object3D | undefined {
  const kind = name === 'Dain_GuardScorch' ? 'ground' : name === 'Dain_GuardWard' ? 'rock' : 'fire';
  return cinderPart(cinderGuardTemplate(), name, kind);
}

// Rock fresh out of the fire: its paint lifted toward orange, more the hotter
// it is (0 is the paint as it was made).
export function heatRock(root: THREE.Object3D, heat: number): void {
  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!(mesh as { isMesh?: boolean }).isMesh) return;
    const material = mesh.material as THREE.MeshBasicMaterial;
    material.color.setRGB(1 + 4 * heat, 1 + 1.6 * heat, 1 + 0.5 * heat);
    redye(material, material.color);
  });
}

// The landing, where the sim has him: the wall of flame, the scorch, the
// flash at his feet, the sparks thrown up, a light and a shake.
export function guardLanding(fx: VfxSystem, x: number, z: number, radius: number): void {
  const y = fx.groundAt(x, z);
  const scale = radius / GUARD_AUTHORED_RADIUS;
  // A low flash at his feet: the light is the wall's, never a disc over him.
  fx.glowFlash(x, y + 0.3, z, 1.4, HOT, 0.12);
  fx.sparkBurst(x, y + 0.5, z, FLAME, 28, 9, { life: 0.6, size: 0.42, gravity: 9 });
  fx.lightPulse(x, z, FLAME, 10, 420);
  fx.onShake(0.16);
  const wall = guardPart('Dain_GuardLanding');
  if (wall) {
    const holder = new THREE.Group();
    holder.name = 'Dain_GuardLandingAt';
    holder.position.set(x, y, z);
    holder.scale.setScalar(scale);
    holder.add(wall);
    fx.timed.attach(holder, LANDING_MS, (age) => {
      const at = landingAt(age);
      setMorphPose(wall, at.pose);
      setOpacity(wall, at.opacity);
    });
  }
  const scorch = guardPart('Dain_GuardScorch');
  if (scorch) {
    const holder = new THREE.Group();
    holder.name = 'Dain_GuardScorchAt';
    holder.position.set(x, y + 0.05, z);
    holder.scale.setScalar(scale);
    holder.rotation.y = Math.random() * Math.PI * 2;
    holder.add(scorch);
    fx.timed.attach(holder, SCORCH_MS, (age) => setOpacity(scorch, scorchAt(age)));
  }
  // The cracks breathe embers while they cool.
  for (let i = 0; i < 5; i++) {
    fx.schedule(200 + i * 300, () =>
      fx.sparkBurst(x, fx.groundAt(x, z) + 0.3, z, MAGMA, 5, radius * 0.8, {
        life: 0.9,
        size: 0.3,
        gravity: -2.5,
      }),
    );
  }
}

// The leap's gather: the ground he leaves cracks and spits sparks, and a puff
// of heat follows him into the air.
export function cinderLeap(fx: VfxSystem, x: number, z: number): void {
  const y = fx.groundAt(x, z);
  fx.glowFlash(x, y + 1.2, z, 1.6, HOT, 0.14);
  fx.sparkBurst(x, y + 0.3, z, FLAME, 14, 6, { life: 0.45, size: 0.32, gravity: 12 });
  fx.rings.spawn(x, z, 1.4, FLAME, 300, { alpha: 0.6, width: 0.2 });
  fx.decals.spawn(x, z, 1.1, 'scorch', 2400, { alpha: 0.7 });
}

// The slabs and the sheath standing round him while the guard holds: on his
// body (they turn as he does not, slowly round him), torn up on the landing,
// thrown on a break, sunk on the expiry. Undefined until the file is in (the
// shared guard glow stands in then).
export class CinderWard {
  private readonly root = new THREE.Group();
  private readonly ward?: THREE.Object3D;
  private readonly sheath?: THREE.Object3D;
  private bornAt = -1;
  private pose = 0;

  private constructor(private readonly holder: THREE.Object3D) {
    this.root.name = 'Dain_GuardWardOn';
    this.ward = guardPart('Dain_GuardWard');
    this.sheath = guardPart('Dain_GuardSheath');
    if (this.ward) this.root.add(this.ward);
    if (this.sheath) this.root.add(this.sheath);
    holder.add(this.root);
  }

  static on(holder: THREE.Object3D): CinderWard | undefined {
    if (!cinderGuardTemplate()?.getObjectByName('Dain_GuardWard')) return undefined;
    return new CinderWard(holder);
  }

  tick(now: number, remainingS: number): void {
    if (this.bornAt < 0) this.bornAt = now;
    const since = now - this.bornAt;
    this.pose = wardRise(since);
    if (this.ward) setMorphPose(this.ward, this.pose);
    this.root.rotation.y = now * 0.0009;
    if (this.sheath) {
      this.sheath.rotation.y = -now * 0.0024;
      const open = Math.min(1, since / WARD_RISE_MS);
      const fade = Math.min(1, Math.max(0, remainingS) * 4);
      this.sheath.scale.set(1, 0.4 + 0.6 * open + 0.05 * Math.sin(now * 0.013), 1);
      setOpacity(this.sheath, 0.85 * open * fade);
    }
  }

  // Broken early: the slabs leave his body and fly out where the world has
  // them, to the burst's edge.
  burst(fx: VfxSystem, x: number, z: number, radius: number): void {
    const ward = this.ward;
    ward?.removeFromParent();
    const turned = this.root.rotation.y + this.holderYaw();
    const from = this.pose;
    this.drop();
    if (!ward) return;
    const flung = new THREE.Group();
    flung.name = 'Dain_GuardThrown';
    flung.position.set(x, fx.groundAt(x, z), z);
    flung.rotation.y = turned;
    flung.scale.setScalar(radius / GUARD_AUTHORED_RADIUS);
    flung.add(ward);
    fx.timed.attach(flung, WARD_THROW_MS, (age) => {
      const at = wardThrow(age, from);
      setMorphPose(ward, at.pose);
      setOpacity(ward, at.opacity);
      // Broken open, they fly hot and cool as they land.
      heatRock(ward, 1 - age / WARD_THROW_MS);
      ward.visible = at.opacity > 0.02;
    });
    fx.glowFlash(x, fx.groundAt(x, z) + 0.4, z, 1.6, HOT, 0.12);
    fx.lightPulse(x, z, FLAME, 12, 380);
    fx.onShake(0.14);
  }

  // Held out: the slabs sink back on his body, the sheath goes out. Returns
  // what still rides the body, for a death or a hide to take off at once.
  sink(fx: VfxSystem): THREE.Object3D | undefined {
    const ward = this.ward;
    ward?.removeFromParent();
    const turned = this.root.rotation.y;
    this.drop();
    if (!ward) return undefined;
    const sinking = new THREE.Group();
    sinking.rotation.y = turned;
    sinking.add(ward);
    fx.timed.attachTo(this.holder, sinking, WARD_SINK_MS, (age) => {
      const at = wardSink(age);
      setMorphPose(ward, at.pose);
      setOpacity(ward, at.opacity);
    });
    return sinking;
  }

  drop(): void {
    this.root.removeFromParent();
    disposeEffect(this.root);
  }

  private holderYaw(): number {
    return new THREE.Euler().setFromQuaternion(
      this.holder.getWorldQuaternion(new THREE.Quaternion()),
      'YXZ',
    ).y;
  }
}
