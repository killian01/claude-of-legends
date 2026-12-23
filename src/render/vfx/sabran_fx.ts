// Sabran's spells (docs/design/sabran.md): the ground opening where the staff
// strikes, silt and clods thrown up, the cold blue light of the grave-glass
// out of every crack. The shapes are sculpted in Blender
// (scripts/build_sabran_effects.py); this plays them. Each shape comes from a
// small pool with a ceiling: past it the oldest is taken back. The simulation
// owns every hit; these are visual only.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { preloadSiltwight } from '../siltwights';
import { toonifyMaterials } from '../toon';
import { SPRITE } from './sprites';
import { ramp, setMorphPose } from './sylra_fx';
import type { VfxSystem } from './system';

// The light of the grave-glass, and the earth it comes out of.
export const GRAVE = { light: 0x5fc4ff, pale: 0xcdeeff, deep: 0x1c5fd0 } as const;
export const SOIL = { clod: 0xa88458, dark: 0x86664a, silt: 0x8a7258, bone: 0xc4b48c } as const;

// The shapes' own measures, as built (tests/sabran_effects.test.ts).
export const AUTHORED = {
  star: 1.4,
  crackLength: 7,
  crackPieces: 8,
  ring: 3.5,
  maw: 0.66,
} as const;

// How long each shape stays, and how many of it stand at once.
export const LIFE_MS = { star: 4500, crack: 3200, ring: 6000, maw: 1600 } as const;
export const CEILING = { star: 14, crack: 4, ring: 3, maw: 8 } as const;
// The crack of Q opens along its whole length in this long.
export const CRACK_OPEN_MS = 250;

let template: THREE.Group | undefined;
let loading: Promise<void> | undefined;

// The shapes of the spells and the body of the dead (siltwights.ts).
export function preloadSabranEffects(): Promise<void> {
  if (loading) return loading;
  const load = (file: string) => new GLTFLoader().loadAsync(`/models/effects/${file}`);
  const shapes = load('sabran.glb')
    .then((gltf) => {
      template = gltf.scene;
    })
    .catch((error: unknown) => {
      console.warn('Sabran effects failed to load:', error);
    });
  loading = Promise.all([shapes, preloadSiltwight()]).then(() => undefined);
  return loading;
}

// A test hands the shapes in without a fetch.
export function setSabranTemplate(scene: THREE.Group | undefined): void {
  template = scene;
}

// ------------------------------------------------------------- the shapes

export type Look = 'glow' | 'char' | 'earth';

export function lookOf(name: string): Look {
  if (/_Earth(_\d+)?$/.test(name)) return 'earth';
  return /_Char(_\d+)?$/.test(name) ? 'char' : 'glow';
}

function paint(look: Look): THREE.Material {
  if (look === 'earth') {
    // Lit like the bodies (toon.ts).
    const holder = new THREE.Mesh(
      undefined,
      new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
    );
    toonifyMaterials(holder);
    const material = holder.material as THREE.Material;
    holder.geometry.dispose();
    material.transparent = true;
    // Earth thrown up is paler than the ground it left, or it reads as holes.
    (material as THREE.MeshToonMaterial).color.setScalar(1.5);
    return material;
  }
  return new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending: look === 'glow' ? THREE.AdditiveBlending : THREE.NormalBlending,
    toneMapped: false,
    // Laid on the ground it darkens: it wins over the ground under it.
    polygonOffset: true,
    polygonOffsetFactor: look === 'char' ? -1 : -2,
    polygonOffsetUnits: -2,
  });
}

// Every node of the file named `prefix...`, copied with materials of its own.
export function shape(prefix: string): THREE.Group | undefined {
  if (!template) {
    void preloadSabranEffects();
    return undefined;
  }
  const group = new THREE.Group();
  group.name = prefix;
  for (const node of template.children) {
    if (!node.name.startsWith(prefix)) continue;
    const copy = node.clone(true);
    copy.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const look = lookOf(node.name);
      mesh.userData.sharedGeo = true;
      mesh.frustumCulled = false;
      mesh.renderOrder = look === 'char' ? 1 : look === 'glow' ? 3 : 0;
      mesh.material = paint(look);
    });
    group.add(copy);
  }
  return group.children.length > 0 ? group : undefined;
}

// Sets how much of each look of a shape is left.
export function fade(root: THREE.Object3D, glow: number, char = glow, earth = char): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const look = lookOf(mesh.name || (mesh.parent?.name ?? ''));
    const material = mesh.material as THREE.Material;
    material.opacity = look === 'glow' ? glow : look === 'char' ? char : earth;
    mesh.visible = material.opacity > 0.004;
  });
}

// ------------------------------------------------------------- the pools

type Kind = keyof typeof CEILING;

interface Piece {
  root: THREE.Group;
  bornAt: number;
  lifeMs: number;
  live: boolean;
  tick: (ageMs: number) => void;
}

interface Pools {
  keeper: THREE.Object3D;
  pieces: Record<Kind, Piece[]>;
}

const pools = new WeakMap<VfxSystem, Pools>();

// One object lives in the effects' timed list for as long as they do: its
// tick runs every piece, and its parent is the scene they stand in, so the
// planet's chart carries each like any effect (renderer rechart).
function poolsOf(fx: VfxSystem): Pools {
  let found = pools.get(fx);
  if (found) return found;
  const keeper = new THREE.Group();
  keeper.name = 'Sabran_Pools';
  keeper.userData.chartFixed = true;
  found = { keeper, pieces: { star: [], crack: [], ring: [], maw: [] } };
  pools.set(fx, found);
  const own = found;
  fx.timed.attach(keeper, Number.MAX_SAFE_INTEGER, () => stepPools(own, performance.now()));
  return found;
}

function stepPools(own: Pools, now: number): void {
  for (const list of Object.values(own.pieces)) {
    for (const piece of list) {
      if (!piece.live) continue;
      const age = now - piece.bornAt;
      if (age >= piece.lifeMs) {
        piece.live = false;
        piece.root.visible = false;
        continue;
      }
      piece.tick(age);
    }
  }
}

// The next piece of a kind: a resting one, a new one under the ceiling, or
// the oldest standing. Null while the file is on its way.
function take(fx: VfxSystem, kind: Kind, prefix: string): Piece | null {
  const own = poolsOf(fx);
  const list = own.pieces[kind];
  let piece = list.find((p) => !p.live);
  if (!piece && list.length < CEILING[kind]) {
    const root = shape(prefix);
    if (!root) return null;
    piece = { root, bornAt: 0, lifeMs: 0, live: false, tick: () => undefined };
    list.push(piece);
    own.keeper.parent?.add(root);
  }
  piece ??= list.reduce((a, b) => (a.bornAt <= b.bornAt ? a : b));
  piece.live = true;
  piece.bornAt = performance.now();
  piece.lifeMs = LIFE_MS[kind];
  piece.root.visible = true;
  piece.root.rotation.set(0, 0, 0);
  piece.root.scale.set(1, 1, 1);
  return piece;
}

function place(fx: VfxSystem, piece: Piece, x: number, z: number, lift = 0.02): void {
  piece.root.position.set(x, fx.groundAt(x, z) + lift, z);
}

function begin(piece: Piece, tick: (ageMs: number) => void): void {
  piece.tick = tick;
  tick(0);
}

// How many of a kind stand, for the tests.
export function standingOf(fx: VfxSystem, kind: Kind): number {
  return pools.get(fx)?.pieces[kind].filter((p) => p.live).length ?? 0;
}

// ------------------------------------------------------------- the beats

// Silt and clods thrown up out of struck ground.
export function throwEarth(fx: VfxSystem, x: number, z: number, much = 1): void {
  fx.debris.burst(x, z, SOIL.clod, Math.round(4 * much), {
    speed: 3.4,
    up: 7.5,
    size: 0.065,
    life: 1,
  });
  fx.debris.burst(x, z, SOIL.dark, Math.round(2 * much), {
    speed: 2.2,
    up: 9,
    size: 0.08,
    life: 0.9,
  });
  fx.smokePuffs(x, z, SOIL.silt, Math.round(2 * much), 0.5 * much);
}

// Motes of the grave-glass's light rising off the ground.
function wisps(fx: VfxSystem, x: number, z: number, radius: number, count: number): void {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * radius;
    fx.particles.spawn({
      x: x + Math.cos(a) * r,
      y: 0.1 + Math.random() * 0.3,
      z: z + Math.sin(a) * r,
      vy: 1.2 + Math.random() * 2.2,
      life: 0.6 + Math.random() * 0.6,
      size0: 0.28 + Math.random() * 0.22,
      size1: 0.03,
      color0: GRAVE.pale,
      color1: GRAVE.light,
      alpha0: 0.9,
      sprite: SPRITE.glow,
      drag: 1,
    });
  }
}

// The light let out all at once: a tight column of motes leaping, soft all the
// way round, so it never shows the edge of a shape.
function column(fx: VfxSystem, x: number, z: number, height: number, count: number): void {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.random() * 0.45;
    fx.particles.spawn({
      x: x + Math.cos(a) * r,
      y: 0.2 + Math.random() * 0.8,
      z: z + Math.sin(a) * r,
      vy: height * (0.8 + Math.random() * 1.6),
      life: 0.35 + Math.random() * 0.35,
      size0: 0.45 + Math.random() * 0.4,
      size1: 0.04,
      color0: GRAVE.pale,
      color1: GRAVE.deep,
      alpha0: 0.75,
      sprite: SPRITE.glow,
      drag: 1.6,
    });
  }
}

// How the star of a knock stands at a moment: its light bright at once and
// going out over seconds, the torn ground staying longer, the clods popping
// up and settling back in.
export function starAt(ageMs: number): {
  glow: number;
  char: number;
  earth: number;
  lift: number;
  size: number;
} {
  const out = Math.min(1, ageMs / 90);
  const glow = out * (0.35 + 0.65 * (1 - ramp(ageMs, 120, 500))) * (1 - ramp(ageMs, 600, 2800));
  const char = out * (1 - ramp(ageMs, LIFE_MS.star - 1500, 1500));
  const up = Math.min(1, ageMs / 140);
  const lift = Math.sin(Math.PI * up) * 0.28 - 0.16 * ramp(ageMs, LIFE_MS.star - 1800, 1800);
  return { glow, char, earth: char, lift, size: 0.55 + 0.45 * (1 - (1 - up) ** 3) };
}

// The knock's mark: the staff's heel (or a wight) breaks the ground here.
export function knockStar(fx: VfxSystem, x: number, z: number, scale = 1): void {
  throwEarth(fx, x, z, scale);
  wisps(fx, x, z, 0.6 * scale, 4);
  fx.glowFlash(x, 0.4, z, 1.7 * scale, GRAVE.light, 0.2);
  const piece = take(fx, 'star', 'Sabran_Star_');
  if (!piece) return;
  place(fx, piece, x, z);
  piece.root.rotation.y = (x * 7.3 + z * 3.1) % (Math.PI * 2);
  const earth = piece.root.children.find((o) => lookOf(o.name) === 'earth');
  begin(piece, (age) => {
    const at = starAt(age);
    piece.root.scale.set(at.size * scale, 1, at.size * scale);
    if (earth) earth.position.y = at.lift;
    fade(piece.root, at.glow, at.char, at.earth);
  });
}

// Which pieces of the crack stand open at a moment, from the staff's foot.
export function crackOpen(ageMs: number): number {
  return Math.min(AUTHORED.crackPieces, Math.ceil((ageMs / CRACK_OPEN_MS) * AUTHORED.crackPieces));
}

// Q: the ground splits from the staff's foot to where it was aimed, a line a
// foe sees open before the dead climb out of it.
export function wakeCrack(
  fx: VfxSystem,
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number,
): void {
  const dx = toX - fromX;
  const dz = toZ - fromZ;
  const length = Math.hypot(dx, dz);
  if (length < 0.2) return;
  fx.glowFlash(fromX, 0.5, fromZ, 2.6, GRAVE.light, 0.22);
  fx.lightPulse(fromX, fromZ, GRAVE.light, 12, 420);
  fx.onShake(0.2);
  for (let i = 0; i < AUTHORED.crackPieces; i++) {
    const t = (i + 0.5) / AUTHORED.crackPieces;
    const x = fromX + dx * t;
    const z = fromZ + dz * t;
    fx.schedule(t * CRACK_OPEN_MS, () => {
      throwEarth(fx, x, z, i % 2 === 0 ? 0.8 : 0.4);
      wisps(fx, x, z, 0.4, 2);
    });
  }
  const piece = take(fx, 'crack', 'Sabran_Crack_');
  if (!piece) return;
  place(fx, piece, fromX, fromZ, 0.03);
  piece.root.rotation.y = Math.atan2(dx, dz);
  piece.root.scale.set(1, 1, length / AUTHORED.crackLength);
  const parts = piece.root.children.map((o) => ({
    o,
    index: Number(o.name.slice(-2)),
    look: lookOf(o.name),
  }));
  begin(piece, (age) => {
    const open = crackOpen(age);
    const glow = 1 - ramp(age, 700, 2100);
    const rest = 1 - ramp(age, LIFE_MS.crack - 1000, 1000);
    for (const p of parts) {
      p.o.visible = p.index < open;
      if (p.look === 'earth') p.o.position.y = -0.25 * ramp(age, LIFE_MS.crack - 1200, 1200);
    }
    // Kept under full: pale light added on pale light burns to a white bar.
    fade(piece.root, glow * 0.6, rest, rest);
  });
}

// How the barrow stands: the earth thrown up and settling (the shape's own
// poses), the curtain of light leaping and then holding low, all of it going
// back as the sim's six seconds end.
export function ringAt(ageMs: number): {
  pose: number;
  curtain: number;
  glow: number;
  char: number;
} {
  const thrown = Math.min(1, ageMs / 220);
  const settle = ramp(ageMs, 220, 260);
  const sink = ramp(ageMs, LIFE_MS.ring - 700, 700);
  const pose = (ageMs < 220 ? thrown : 1 + settle) * (1 - sink);
  const leap = ageMs < 260 ? 1.35 * ramp(ageMs, 40, 220) : 1.35 - 0.95 * ramp(ageMs, 260, 900);
  const out = Math.min(1, ageMs / 80);
  const end = 1 - ramp(ageMs, LIFE_MS.ring - 600, 600);
  return {
    pose,
    curtain: leap * end * (1 + 0.08 * Math.sin(ageMs / 90)),
    glow: out * end * (1 - 0.3 * ramp(ageMs, 500, 900)),
    char: out * end,
  };
}

// R: the ground splits in a ring round the staff, the light stands out of it
// and earth is thrown up all the way round.
export function openBarrow(fx: VfxSystem, x: number, z: number, radius: number): void {
  const scale = radius / AUTHORED.ring;
  fx.glowFlash(x, 0.8, z, radius * 0.9, GRAVE.light, 0.22);
  fx.lightPulse(x, z, GRAVE.light, 22, 900);
  fx.onShake(0.6);
  fx.rings.spawn(x, z, radius * 1.45, GRAVE.light, 620, { alpha: 0.7, width: 0.22 });
  column(fx, x, z, 5, 16);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const px = x + Math.cos(a) * radius;
    const pz = z + Math.sin(a) * radius;
    fx.schedule(i % 3 === 0 ? 0 : (i % 3) * 45, () => {
      throwEarth(fx, px, pz, 1.1);
      wisps(fx, px, pz, 0.7, 4);
    });
  }
  // The dead's light keeps coming up out of the fissure while it stands.
  for (let t = 700; t < LIFE_MS.ring - 900; t += 420) {
    fx.schedule(t, () => {
      const a = Math.random() * Math.PI * 2;
      wisps(fx, x + Math.cos(a) * radius, z + Math.sin(a) * radius, 0.8, 3);
    });
  }
  const piece = take(fx, 'ring', 'Sabran_Ring_');
  if (!piece) return;
  place(fx, piece, x, z, 0.04);
  piece.root.scale.set(scale, scale, scale);
  const light = piece.root.children.find((o) => o.name === 'Sabran_Ring_Light');
  begin(piece, (age) => {
    const at = ringAt(age);
    setMorphPose(piece.root, at.pose);
    // The dead climb inside it: its light is held under what would hide them.
    fade(piece.root, at.glow * 0.65, at.char, at.char);
    if (light) light.scale.y = Math.max(0.01, at.curtain * 0.7);
  });
}

// E: the ground takes Sabran at the staff's foot (`rising` false), and gives
// Sabran back where the farthest wight stood.
export function grave(fx: VfxSystem, x: number, z: number, rising: boolean): void {
  throwEarth(fx, x, z, 2);
  wisps(fx, x, z, 0.8, 8);
  // Small enough that whoever stands there is still seen.
  fx.glowFlash(x, 0.5, z, 2.1, GRAVE.light, 0.16);
  column(fx, x, z, rising ? 4.5 : 3, rising ? 14 : 9);
  fx.lightPulse(x, z, GRAVE.light, 12, 380);
  const piece = take(fx, 'maw', 'Sabran_Maw_');
  if (!piece) return;
  place(fx, piece, x, z, 0.05);
  begin(piece, (age) => {
    const open = Math.min(1, age / 120);
    const close = ramp(age, LIFE_MS.maw - 600, 600);
    const size = 1.55 * (0.4 + 0.6 * open) * (1 - 0.5 * close);
    piece.root.scale.set(size, size, size);
    fade(piece.root, open * (1 - ramp(age, 500, 900)), open * (1 - close), open * (1 - close));
  });
}

// The ground stirring round Sabran while Q is charged.
export function crackCharge(fx: VfxSystem, x: number, z: number, progress: number): void {
  if (Math.random() < 0.25 + progress * 0.5) wisps(fx, x, z, 0.9, 1);
}

// Q's line: from the staff's foot toward the aim, no longer than the spell.
export function crackEnd(
  fromX: number,
  fromZ: number,
  aimX: number,
  aimZ: number,
): { x: number; z: number } {
  const dx = aimX - fromX;
  const dz = aimZ - fromZ;
  const length = Math.hypot(dx, dz);
  const k = length > AUTHORED.crackLength ? AUTHORED.crackLength / length : 1;
  return { x: fromX + dx * k, z: fromZ + dz * k };
}

// Sabran's struck ground reaches the screen as zones the sim only draws
// (sim/wights/scar.ts), where it happened and for whoever sees it there. Each
// lays its shape once, the first tick it is seen, and the shape outlives it.
function once(holder: THREE.Object3D, lay: () => void): void {
  if (holder.userData.struck) return;
  holder.userData.struck = true;
  lay();
}

// The knock: the staff's heel on the ground.
export function knockScar(fx: VfxSystem, holder: THREE.Object3D, x: number, z: number): void {
  once(holder, () => {
    knockStar(fx, x, z);
    fx.onSound('grave_knock', x, z);
  });
}

// Q: a small star where each of the three climbs out along the crack.
export function crackScar(fx: VfxSystem, holder: THREE.Object3D, x: number, z: number): void {
  once(holder, () => knockStar(fx, x, z, 0.8));
}

// E: the ground takes Sabran in one place and gives Sabran back in another.
export function sinkScar(fx: VfxSystem, holder: THREE.Object3D, x: number, z: number): void {
  once(holder, () => grave(fx, x, z, true));
}

// R: how wide the ring is drawn, just outside the 2.2 m where the six climb
// out (content/champions/sabran.ts).
export const BARROW_DRAWN_M = 3.2;

export function barrowScar(fx: VfxSystem, holder: THREE.Object3D, x: number, z: number): void {
  once(holder, () => openBarrow(fx, x, z, BARROW_DRAWN_M));
}

export function tumbleClod(holder: THREE.Object3D, dtMs: number): void {
  const tumble = holder.userData.tumble as THREE.Object3D | undefined;
  if (!tumble) return;
  attachTo(tumble, 'Sabran_Clod_', 1.35);
  tumble.rotation.x += dtMs * 0.011;
  tumble.rotation.z += dtMs * 0.007;
}

export function boltTrail(
  fx: VfxSystem,
  x: number,
  z: number,
  dtMs: number,
  holder: THREE.Object3D,
): void {
  const turned = holder.userData.turned as THREE.Object3D | undefined;
  if (turned) attachTo(turned, 'Sabran_Bolt_', 1.25);
  if (Math.random() > dtMs / 22) return;
  fx.particles.spawn({
    x: x + (Math.random() - 0.5) * 0.3,
    y: 0.9 + Math.random() * 0.4,
    z: z + (Math.random() - 0.5) * 0.3,
    vy: 0.3,
    life: 0.35,
    size0: 0.55,
    size1: 0.05,
    color0: GRAVE.pale,
    color1: GRAVE.deep,
    alpha0: 0.85,
    sprite: SPRITE.glow,
    drag: 1,
  });
}

// ------------------------------------------------------------- what flies

// The attack's clod of grave earth, tumbling.
export function buildClod(): THREE.Group {
  const holder = new THREE.Group();
  holder.userData.stretch = false;
  const tumble = new THREE.Group();
  holder.add(tumble);
  holder.userData.tumble = tumble;
  attachTo(tumble, 'Sabran_Clod_', 1.35);
  return holder;
}

// W's splinter of grave-glass and the light it trails. The renderer lays a
// projectile along its local x.
export function buildGraveBolt(): THREE.Group {
  const holder = new THREE.Group();
  holder.userData.stretch = false;
  const turned = new THREE.Group();
  turned.rotation.y = Math.PI / 2;
  holder.add(turned);
  holder.userData.turned = turned;
  attachTo(turned, 'Sabran_Bolt_', 1.25);
  return holder;
}

// Puts a shape in a holder built before its file was in.
export function attachTo(holder: THREE.Object3D, prefix: string, scale: number): boolean {
  if (holder.children.length > 0) return true;
  const found = shape(prefix);
  if (!found) return false;
  found.scale.setScalar(scale);
  holder.add(found);
  return true;
}

export function clodImpact(fx: VfxSystem, x: number, z: number): void {
  fx.debris.burst(x, z, SOIL.clod, 6, { speed: 4.5, up: 7, size: 0.1, life: 0.8 });
  fx.smokePuffs(x, z, SOIL.silt, 3, 0.9);
  fx.rings.spawn(x, z, 1.3, SOIL.silt, 260, { alpha: 0.45, width: 0.4 });
  fx.glowFlash(x, 0.8, z, 1.1, GRAVE.light, 0.12);
}

export function boltImpact(fx: VfxSystem, x: number, z: number): void {
  fx.glowFlash(x, 1.1, z, 2.4, GRAVE.light, 0.2);
  fx.sparkBurst(x, 1, z, GRAVE.light, 14, 8, { life: 0.4, size: 0.4 });
  fx.lightPulse(x, z, GRAVE.light, 14, 360);
}

// The mark taking: the ground answers under the victim itself, where the bolt
// only says where it was last seen flying.
export function markStruck(fx: VfxSystem, x: number, z: number): void {
  fx.rings.spawn(x, z, 2, GRAVE.light, 420, { alpha: 0.7 });
  column(fx, x, z, 3.5, 10);
  throwEarth(fx, x, z, 0.6);
}

// ------------------------------------------------------------- the mark

// What W leaves on its victim: cracked light round its feet, three
// grave-tags going round and the splinter hanging over its head. It rides
// the victim's holder; `headY` is where the head stands.
export function buildMark(headY: number): THREE.Group {
  const root = new THREE.Group();
  root.name = 'Sabran_MarkRoot';
  root.userData.headY = headY;
  attachTo(root, 'Sabran_Mark_', 1);
  return root;
}

export function tickMark(mark: THREE.Object3D, nowMs: number, size = 1): void {
  if (!attachTo(mark, 'Sabran_Mark_', 1)) return;
  const headY = (mark.userData.headY as number | undefined) ?? 3;
  const found = mark.children[0];
  if (!found) return;
  for (const part of found.children) {
    if (part.name.startsWith('Sabran_Mark_Shard')) {
      part.position.y = headY + 0.55 + 0.14 * Math.sin(nowMs / 170);
      part.rotation.y = nowMs / 420;
    } else {
      part.rotation.y = nowMs / (part.name.startsWith('Sabran_Mark_Tags') ? 620 : -900);
      part.scale.setScalar(size * (1 + 0.06 * Math.sin(nowMs / 140)));
    }
  }
}
