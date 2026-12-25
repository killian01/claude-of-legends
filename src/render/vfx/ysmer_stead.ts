// In My Stead built in Blender (scripts/build_ysmer_stead.py): a lantern of
// forged iron taller than the two champions it trades tears up round each of
// them, a lamp flame stands through it, blue at its foot and gold above, and
// two ribbons of light cross between the spots, one each way. A lantern opens
// like a flower and throws its glass at once round Ysmer and a friend; round
// a foe it burns blue and stays shut for as long as the foe is held. The light
// its windows cast stays on the ground a while. The sim owns the trade, the
// shields and the hold; this is visual only.
import * as THREE from 'three';
import { redye } from '../dye_object';
import { coverFire } from './dain_guard';
import { ramp, setMorphPose } from './sylra_fx';
import type { VfxSystem } from './system';
import { LAMP, SPARK, steadTemplate } from './ysmer_fx';

// The file's own numbers, held by tests/ysmer_stead.test.ts.
export const STEAD_POSES = { shut: 3, open: 8, flame: 8, glass: 6, ribbons: 8 } as const;

export const RISE_MS = 170;
// How long a friend's lantern stands shut before it opens.
export const CLASP_MS = 170;
export const OPEN_MS = 760;
// The longest a foe's lantern stands: the ultimate's root and a late frame.
export const HOLD_MAX_MS = 1100;
export const FLAME_MS = 1000;
export const RIBBON_MS = 820;
export const LIGHT_MS = 3800;
const GLASS_MS = 700;
// Deeper than the opened bars stand.
const SINK = 4;
const COLD = 0x5a86ff;

// The iron and its glass at a moment: `openedAt` is when it began to open,
// null while it is shut. Pure, so a test can hold its beats.
export function cageAt(
  ageMs: number,
  openedAt: number | null,
): { pose: number; sunk: number; panes: number; heat: number } {
  const rise = Math.min(1, ageMs / RISE_MS);
  const since = openedAt === null ? 0 : Math.max(0, ageMs - openedAt);
  const open = Math.min(1, since / OPEN_MS);
  return {
    pose:
      openedAt === null || since === 0
        ? STEAD_POSES.shut * rise
        : STEAD_POSES.shut + (STEAD_POSES.open - STEAD_POSES.shut) * open ** 0.6,
    // The opened iron goes back into the ground it came out of, whole: metal
    // that thins to glass on the paving reads as a fault.
    sunk: ramp(open, 0.55, 0.45),
    panes: rise * (1 - ramp(open, 0, 0.3)),
    // Out of the ground hot, black iron by the time it shuts.
    heat: Math.max(0, 1 - ageMs / 420),
  };
}

// A foe's flame climbs clear of whoever is inside and burns on over the head,
// under the crown, for as long as the lantern is shut: the captive is seen.
const BURNING = 0.66;
const CAPTIVE_OPACITY = 0.7;
export function flameAt(
  ageMs: number,
  openedAt: number | null = null,
  foe = false,
): { pose: number; opacity: number } {
  const kept = BURNING * FLAME_MS;
  let age = ageMs;
  let thin = 1;
  if (foe) {
    const since = openedAt === null ? 0 : Math.max(0, ageMs - openedAt);
    age = Math.min(ageMs, kept) + since;
    thin = 1 - (1 - CAPTIVE_OPACITY) * ramp(ageMs, 420, 240);
  }
  const t = Math.min(1, age / FLAME_MS);
  return { pose: STEAD_POSES.flame * t ** 0.8, opacity: thin * (1 - ramp(t, 0.5, 0.5)) };
}

// The windows' light on the ground: in with the cage, bright while a foe is
// held, then slowly out.
export function lightAt(ageMs: number, openedAt: number | null): number {
  const rise = Math.min(1, ageMs / RISE_MS);
  if (openedAt === null) return rise;
  return rise * Math.max(0, 1 - (ageMs - openedAt) / (LIGHT_MS - openedAt)) ** 1.3;
}

export interface Spot {
  x: number;
  z: number;
}

// Whether the one she traded with is her foe. An end nobody on the viewer's
// side sees is not in the viewer's world, and friends always are: whom a
// friend of theirs traded with unseen can only be a foe.
export function steadFoe(
  hers: number | undefined,
  theirs: number | undefined,
  viewer: number,
): boolean {
  if (hers === undefined) return false;
  return theirs === undefined ? hers === viewer : hers !== theirs;
}

// Whether a foe's lantern stays shut. One out of sight tells nothing: its
// lantern keeps to the longest hold.
export function steadHolds(
  foe: { dead: boolean; rooted: boolean; x: number; z: number } | null,
  at: Spot,
): boolean {
  if (!foe) return true;
  return !foe.dead && foe.rooted && Math.hypot(foe.x - at.x, foe.z - at.z) < 1;
}

type Matter = 'iron' | 'fire' | 'light';

// A foe's lantern burns cold: the same shapes, the red and the blue of their
// paint changed over. Made once a part, and shared like the file's own.
const cold = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
export function coldGeometry(warm: THREE.BufferGeometry): THREE.BufferGeometry {
  const known = cold.get(warm);
  if (known) return known;
  const made = new THREE.BufferGeometry();
  made.setIndex(warm.index);
  for (const [name, attribute] of Object.entries(warm.attributes)) {
    made.setAttribute(name, attribute);
  }
  made.morphAttributes = warm.morphAttributes;
  made.morphTargetsRelative = warm.morphTargetsRelative;
  const paint = warm.getAttribute('color');
  if (paint) {
    const swapped = paint.clone();
    for (let i = 0; i < paint.count; i++) {
      swapped.setX(i, paint.getZ(i));
      swapped.setZ(i, paint.getX(i));
    }
    made.setAttribute('color', swapped);
  }
  cold.set(warm, made);
  return made;
}

function part(name: string, matter: Matter, foe: boolean): THREE.Mesh | undefined {
  const found = steadTemplate()?.getObjectByName(name) as THREE.Mesh | undefined;
  if (!found?.isMesh) return undefined;
  const mesh = found.clone() as THREE.Mesh;
  mesh.position.set(0, 0, 0);
  if (foe && matter === 'fire') mesh.geometry = coldGeometry(found.geometry);
  mesh.userData.sharedGeo = true;
  mesh.frustumCulled = false;
  mesh.renderOrder = matter === 'light' ? 1 : matter === 'iron' ? 2 : 3;
  const picture = (found.material as THREE.MeshStandardMaterial).map;
  const material = new THREE.MeshBasicMaterial({
    vertexColors: true,
    map: picture && matter === 'fire' ? slideOf(picture, name) : picture,
    transparent: matter !== 'iron',
    depthWrite: matter === 'iron',
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  if (matter === 'fire') coverFire(material);
  if (matter === 'light') material.color.set(foe ? 0x7fa0ff : 0xffc163);
  mesh.material = material;
  return mesh;
}

const look = (mesh: THREE.Mesh) => mesh.material as THREE.MeshBasicMaterial;

function fade(mesh: THREE.Mesh, opacity: number): void {
  look(mesh).opacity = opacity;
  mesh.visible = opacity > 0.01;
}

// The fire's picture, once for each part that slides it: the parts share the
// file's one picture and climb at speeds of their own.
const slides = new WeakMap<THREE.Texture, Map<string, THREE.Texture>>();
function slideOf(picture: THREE.Texture, name: string): THREE.Texture {
  let made = slides.get(picture);
  if (!made) {
    made = new Map();
    slides.set(picture, made);
  }
  let own = made.get(name);
  if (!own) {
    own = picture.clone();
    made.set(name, own);
  }
  return own;
}

// The fire's picture climbing through its shape.
function climb(mesh: THREE.Mesh, turnsPerSecond: number): void {
  const map = look(mesh).map;
  if (map) map.offset.y = ((performance.now() / 1000) * turnsPerSecond) % 1;
}

// One lantern. `held` is asked of a foe's each frame: it opens when it says no.
function lantern(fx: VfxSystem, { x, z }: Spot, foe: boolean, held?: (at: Spot) => boolean): void {
  const cage = part('Ysmer_SteadCage', 'iron', foe);
  const panes = part('Ysmer_SteadPanes', 'fire', foe);
  const flame = part('Ysmer_SteadFlame', 'fire', foe);
  const glass = part('Ysmer_SteadGlass', 'fire', foe);
  const light = part('Ysmer_SteadLight', 'light', foe);
  if (!cage || !panes || !flame || !glass || !light) return;
  const y = fx.groundAt(x, z);
  const glow = foe ? COLD : LAMP.main;
  const stand = (name: string, lift: number, ...parts: THREE.Object3D[]) => {
    const root = new THREE.Group();
    root.name = name;
    root.position.set(x, y + lift, z);
    root.add(...parts);
    return root;
  };
  let openedAt: number | null = null;
  const life = RISE_MS + (foe ? HOLD_MAX_MS : CLASP_MS) + OPEN_MS;
  const open = (age: number) => {
    openedAt = age;
    // Where the lantern stands now: the planet's chart carries it.
    const at = root.position;
    fx.onSound('stead_open', at.x, at.z);
    fx.glowFlash(at.x, at.y + 2.6, at.z, 2.2, foe ? SPARK.cool : LAMP.glow, 0.16);
    fx.sparkBurst(at.x, at.y + 2.8, at.z, glow, 26, 9, { life: 0.7, size: 0.4, gravity: 7 });
    fx.lightPulse(at.x, at.z, glow, 9, 420);
  };
  fx.onSound('stead_rise', x, z);
  const root = stand('Ysmer_SteadLantern', 0, cage, panes, flame, glass);
  fx.timed.attach(root, life, (age) => {
    if (openedAt === null) {
      const shutFor = age - RISE_MS;
      const over = foe
        ? shutFor > HOLD_MAX_MS || (shutFor > 0 && !held?.(root.position))
        : shutFor > CLASP_MS;
      if (over) open(age);
    }
    const now = cageAt(age, openedAt);
    setMorphPose(cage, now.pose);
    setMorphPose(panes, now.pose);
    cage.position.y = -SINK * now.sunk;
    cage.visible = now.sunk < 1;
    // A foe's glass clears as the fire thins: who is inside shows.
    fade(panes, (foe ? 0.6 - 0.32 * ramp(age, 220, 260) : 0.6) * now.panes);
    climb(panes, 0.9);
    const iron = look(cage);
    iron.color.setRGB(1.7 + 4 * now.heat, 1.7 + 1.4 * now.heat, 1.7);
    if (foe) iron.color.setRGB(1.5, 1.7 + now.heat, 1.95 + 4 * now.heat);
    redye(iron, iron.color);
    const fire = flameAt(age, openedAt, foe);
    setMorphPose(flame, fire.pose);
    fade(flame, 0.8 * fire.opacity);
    climb(flame, 1.7);
    const flown = openedAt === null ? 0 : Math.min(1, (age - openedAt) / GLASS_MS);
    setMorphPose(glass, STEAD_POSES.glass * flown);
    fade(glass, openedAt === null ? 0 : 1 - ramp(flown, 0.7, 0.3));
  });
  fx.timed.attach(stand('Ysmer_SteadLightAt', 0.06, light), LIGHT_MS, (age) =>
    fade(light, 0.95 * lightAt(age, openedAt)),
  );
  fx.sparkBurst(x, y + 0.4, z, glow, 18, 7, { life: 0.5, size: 0.36, gravity: 9 });
  fx.lightPulse(x, z, glow, 12, 520);
  // What is left: motes of lamplight rising out of the windows' light.
  for (let i = 0; i < 7; i++) {
    fx.schedule(520 + i * 380, () =>
      fx.sparkBurst(x, fx.groundAt(x, z) + 0.3, z, glow, 4, 2.6, {
        life: 1.1,
        size: 0.28,
        gravity: -2.2,
      }),
    );
  }
}

// The trade: `at` is where Ysmer stands now, `other` where the one she traded
// with does. `held` is given for a foe, and asked with where its lantern stands. False until the file is in: the
// caller then draws the plain thread.
export function steadTrade(
  fx: VfxSystem,
  at: Spot,
  other: Spot,
  held?: (at: Spot) => boolean,
): boolean {
  const ribbons = part('Ysmer_SteadRibbons', 'fire', false);
  if (!ribbons) return false;
  lantern(fx, at, false);
  lantern(fx, other, held !== undefined, held);
  const long = Math.hypot(other.x - at.x, other.z - at.z);
  const from = fx.groundAt(at.x, at.z);
  const line = new THREE.Group();
  line.name = 'Ysmer_SteadLine';
  line.position.set(at.x, from + 1.6, at.z);
  line.rotation.order = 'YXZ';
  line.rotation.y = Math.atan2(other.x - at.x, other.z - at.z);
  line.rotation.x = -Math.atan2(fx.groundAt(other.x, other.z) - from, Math.max(0.1, long));
  line.scale.set(1, 1, Math.max(0.1, long));
  line.add(ribbons);
  fx.timed.attach(line, RIBBON_MS, (age) => {
    const t = age / RIBBON_MS;
    setMorphPose(ribbons, STEAD_POSES.ribbons * t);
    fade(ribbons, 1 - ramp(t, 0.7, 0.3));
    climb(ribbons, 1.2);
  });
  fx.onShake(0.2);
  return true;
}
