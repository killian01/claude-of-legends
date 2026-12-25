// The per-spell VFX catalog: authored visuals keyed by the cosmetic vfx tag
// ('championId_KEY'). Anything not listed falls back to the ability's own
// spell look if it declared one (looks.ts) and then to the school-derived
// generics, so coverage never breaks while identity lands incrementally
// (the woc declining-claim pattern). Data-as-code: this table is the art.
// A champion this client never heard of, which is every forged one, can
// only be served by the look; the table is for the champions we ship.

import * as THREE from 'three';
import type { SfxName } from '../../game/sfx';
import type { IWorld } from '../../world_api';
import { resolveLook } from '../ability_vfx';
import { wallContact } from '../champions/heavy_melee';
import { buildEmberfallComet, type EmberfallComet, emberfallEruption } from './dain_emberfall';
import { flurryClash } from './dain_flurry';
import { blazingJab } from './dain_fx';
import { cinderLeap } from './dain_guard';
import { DUEL_SPELLS } from './duel';
import {
  buildAttackWisp,
  buildMistLance,
  buildVeil,
  buildWhiteout,
  driftingStep,
  lanceImpact,
  MIST,
  missileTick,
  veilTick,
  whiteoutTick,
  wispImpact,
} from './elowen_fx';
import { lookVisual } from './looks';
import {
  bittertipCoat,
  buildCloud,
  buildDart,
  buildPod,
  cloudTick,
  hightailBurst,
  PEPPER,
  pepperImpact,
  pepperTrail,
  podTick,
  SOUR,
  sourSplash,
} from './nisk_fx';
import {
  buildGauntlet,
  buildLancePoint,
  buildStandard,
  driveImpact,
  gauntletImpact,
  gauntletTrail,
  lanceThrust,
  OATH,
  oathfieldRise,
  standardTick,
} from './ostrand_fx';
import { arrowTravel } from './pinning_arrow';
import {
  barrowScar,
  boltImpact,
  boltTrail,
  clodImpact,
  crackCharge,
  crackEnd,
  crackScar,
  GRAVE,
  knockScar,
  sinkScar,
  wakeCrack,
} from './sabran_fx';
import { graveClod, graveLight } from './sabran_shots';
import { basicMat, growSweep, pulseRim, telegraphZone } from './shapes';
import { SNOWBALL_VISUAL } from './snowball';
import { SPRITE } from './sprites';
import {
  attackSeedImpact,
  bramblePulse,
  buildAttackSeed,
  buildBrambleField,
  buildOvergrowthTelegraph,
  buildThornBolt,
  buildVerdantShell,
  overgrowthDetonate,
  thornBoltImpact,
  tickBrambleField,
  tickOvergrowthTelegraph,
  tickVerdantShell,
  verdantShellBurst,
  verdantShellCast,
} from './sylra_fx';
import type { VfxSystem } from './system';
import { disposeEffect } from './timed';
import {
  buildHungLantern,
  buildSpark,
  buildWick,
  LAMP,
  lanternTick,
  SPARK,
  sparkImpact,
  sparkTick,
  steadRaise,
  wickImpact,
  wickTrail,
} from './ysmer_fx';
import { steadTrade } from './ysmer_stead';

// The caster's drawn body, for an effect that rides it (a dash): its holder
// in the scene, and where the sim has the caster now (null once it is gone).
export interface CasterBody {
  holder: THREE.Object3D;
  muzzle?(): THREE.Vector3 | null;
  at(): { x: number; z: number } | null;
}

export interface SchoolColors {
  main: number;
  glow: number;
}

// Every hook is optional; the renderer runs the generic instead when a hook
// is absent. Positions are world-space ground coordinates.
export interface SpellVisual {
  projectilePalette?: SchoolColors;
  // A continuous ribbon already travels with this weapon.
  modeledTrail?: boolean;
  // A wall that rises from the terrain has its base at the mesh origin.
  groundProjectile?: boolean;
  // Replace the default projectile mesh. Set holder.userData.stretch =
  // false to opt out of the renderer's generic bolt stretch.
  projectile?: (radius: number, colors: SchoolColors) => THREE.Object3D;
  // Per-frame while the projectile flies.
  projectileTick?: (
    fx: VfxSystem,
    x: number,
    z: number,
    dtMs: number,
    colors: SchoolColors,
    nowMs: number,
    holder: THREE.Object3D,
  ) => void;
  // Fired where the projectile despawned.
  impact?: (fx: VfxSystem, x: number, z: number, colors: SchoolColors) => void;
  // Fired at the caster on a visible instant cast; dir points at the aim.
  // (x, z) is where the caster stands once the cast resolved, `from`
  // where the renderer last drew them: the two differ after a blink.
  castFx?: (
    fx: VfxSystem,
    x: number,
    z: number,
    dirX: number,
    dirZ: number,
    colors: SchoolColors,
    fromX?: number,
    fromZ?: number,
    body?: CasterBody,
  ) => void;
  // Fired where two have traded places by this spell: (x, z) is where the
  // caster stands now. The renderer plays a match's own, which knows who is
  // held; this is the preview's and the warm-up's.
  trade?: (fx: VfxSystem, x: number, z: number, otherX: number, otherZ: number) => void;
  // Replace the default zone mesh; hostile tells the viewer's foes apart.
  zone?: (radius: number, colors: SchoolColors, hostile: boolean) => THREE.Object3D;
  // Per-frame while the zone lives; holder is the mesh this entry built.
  zoneTick?: (
    fx: VfxSystem,
    holder: THREE.Object3D,
    x: number,
    z: number,
    radius: number,
    ageMs: number,
    colors: SchoolColors,
    dtMs: number,
  ) => void;
  // Fired when a delayed zone detonates.
  detonate?: (fx: VfxSystem, x: number, z: number, radius: number, colors: SchoolColors) => void;
  chargeAtMuzzle?: boolean;
  // Per-frame at the caster while a windup charges; progress runs 0 to 1.
  windupTick?: (
    fx: VfxSystem,
    x: number,
    z: number,
    progress: number,
    colors: SchoolColors,
    dtMs: number,
    exit?: THREE.Vector3 | null,
  ) => void;
  // Fired when a windup resolves (dash windups land here).
  release?: (
    fx: VfxSystem,
    fromX: number,
    fromZ: number,
    aimX: number,
    aimZ: number,
    colors: SchoolColors,
    exit?: THREE.Vector3 | null,
  ) => void;
  // Sound played by the renderer when the windup resolves, distance
  // attenuated like combat sfx (a rifle shot banging at release).
  releaseSfx?: SfxName;
  // A shield's body riding its holder for the shield's life: built when
  // the cast lands (the renderer reads who took it, shield_holder.ts),
  // ticked with its age and the time left, ended when the status leaves
  // by break or expiry, at the holder's last position.
  shield?: () => THREE.Object3D;
  shieldTick?: (holder: THREE.Object3D, ageMs: number, remainingMs: number) => void;
  shieldEnd?: (fx: VfxSystem, x: number, z: number) => void;
}

// ---------------------------------------------------------------- generics

export function genericImpact(
  fx: VfxSystem,
  x: number,
  z: number,
  colors: SchoolColors,
  dx: number,
  dz: number,
): void {
  fx.glowFlash(x, 1, z, 1.6, colors.glow, 0.22);
  fx.contact(x, z, dx, dz, colors.main, 1.35);
  fx.rings.spawn(x, z, 1.2, colors.main, 380, { alpha: 0.5 });
}

export function genericDetonate(
  fx: VfxSystem,
  x: number,
  z: number,
  radius: number,
  colors: SchoolColors,
): void {
  fx.glowFlash(x, 1, z, radius * 1.2, colors.glow, 0.3);
  fx.sparkBurst(x, 0.8, z, colors.main, 14, 9, { life: 0.5 });
  fx.rings.spawn(x, z, radius * 1.15, colors.main, 520);
  fx.schedule(140, () => fx.rings.spawn(x, z, radius * 1.35, colors.glow, 460, { alpha: 0.5 }));
  fx.lightPulse(x, z, colors.main, 14, 400);
  fx.onShake(0.2);
}

export function genericWindupTick(
  fx: VfxSystem,
  x: number,
  z: number,
  progress: number,
  colors: SchoolColors,
  height = 1.5,
): void {
  // Sparks pulled inward, tightening as the cast fills.
  const r = 2 - progress * 0.9;
  for (let i = 0; i < 2; i++) {
    const a = (progress * 3 + i) * Math.PI;
    const radialX = Math.cos(a);
    const radialZ = Math.sin(a);
    fx.particles.spawn({
      x: x + radialX * r,
      y: 0.45 + progress * 0.75,
      z: z + radialZ * r,
      vx: -radialX * r * 3.6 - radialZ * 1.8,
      vy: 1.6,
      vz: -radialZ * r * 3.6 + radialX * 1.8,
      life: 0.26,
      size0: 0.55 + progress * 0.25,
      size1: 0.1,
      color0: colors.main,
      color1: colors.glow,
      rot: Math.atan2(radialX, -radialZ * 0.85),
      rotVel: -3,
      alpha0: 0.9,
      sprite: SPRITE.spark,
    });
  }
  fx.glowFlash(x, height, z, 0.8 + progress * 1.6, colors.glow, 0.09);
}

// ------------------------------------------------------------- the catalog

const FIRE = { main: 0xff7a2a, glow: 0xffc07a };
const EARTH = { main: 0xc89a58, glow: 0xe8d0a0 };
const WATER = { main: 0x4aa8e8, glow: 0xbfe8ff };
const GOLD = { main: 0xffd94a, glow: 0xfff0b0 };
// Sylra's palette, taken from her reference renders: the emerald sap of
// her casts and the golden pollen they shed.
const BRAMBLE = { sap: 0x2fbf4a, pollen: 0x8ce629 };

// A rifle bullet: a slim bright tracer with a thin additive sheath,
// authored along X (the flight axis) with its own proportions. Used for
// Vesk's auto bolts and his Q.
export function buildBulletMesh(color: number): THREE.Object3D {
  const holder = new THREE.Group();
  holder.userData.stretch = false;
  const core = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.3),
    new THREE.MeshBasicMaterial({ color: 0xfff6d8 }),
  );
  (core.material as THREE.MeshBasicMaterial).toneMapped = false;
  core.scale.set(2.6, 0.22, 0.22);
  holder.add(core);
  const sheath = new THREE.Mesh(new THREE.OctahedronGeometry(0.4), basicMat(color, 0.4, true));
  sheath.scale.set(3.4, 0.4, 0.4);
  holder.add(sheath);
  return holder;
}

// The tracer is centered on the round. Reveal the tail over distance
// already flown, so a long shot never reaches back through the rifle.
const rifleTracer: NonNullable<SpellVisual['projectileTick']> = (
  _fx,
  x,
  z,
  dt,
  _colors,
  _now,
  mesh,
) => {
  mesh.scale.x = Math.min(1, (0.24 + arrowTravel(mesh, x, z, dt)) / 1.36);
};

// Sylra's brambles: her W, and the patch that follows her ultimate at rank 3.
const BRAMBLES: SpellVisual = {
  zone: (radius, _colors, hostile) => buildBrambleField(radius, hostile),
  zoneTick: (fx, holder, x, z, radius, ageMs) => {
    tickBrambleField(holder, radius, ageMs);
    bramblePulse(fx, holder, x, z, radius, ageMs);
  },
};

export const SPELL_VFX: Readonly<Record<string, SpellVisual>> = {
  ...DUEL_SPELLS,
  // Sabran, the Graveknock (sabran_fx.ts): grave earth and the cold light of
  // the grave-glass.
  sabran_A: {
    ...graveClod,
    impact: (fx, x, z) => clodImpact(fx, x, z),
  },
  // The zones are the sim's scars: nothing of the default ring is wanted.
  sabran_P: {
    zone: () => new THREE.Group(),
    zoneTick: (fx, holder, x, z) => knockScar(fx, holder, x, z),
  },
  sabran_Q: {
    zone: () => new THREE.Group(),
    zoneTick: (fx, holder, x, z) => crackScar(fx, holder, x, z),
    releaseSfx: 'grave_crack',
    windupTick: (fx, x, z, progress) => crackCharge(fx, x, z, progress),
    release: (fx, fromX, fromZ, aimX, aimZ) => {
      const end = crackEnd(fromX, fromZ, aimX, aimZ);
      wakeCrack(fx, fromX, fromZ, end.x, end.z);
    },
  },
  sabran_W: {
    ...graveLight,
    castFx: (fx, x, z) => fx.glowFlash(x, 2.2, z, 2.4, GRAVE.light, 0.2),
    projectileTick: (fx, x, z, dtMs, colors, nowMs, holder) => {
      graveLight.projectileTick?.(fx, x, z, dtMs, colors, nowMs, holder);
      boltTrail(fx, x, z, dtMs);
    },
    impact: (fx, x, z) => boltImpact(fx, x, z),
  },
  sabran_E: {
    zone: () => new THREE.Group(),
    zoneTick: (fx, holder, x, z) => sinkScar(fx, holder, x, z),
  },
  sabran_R: {
    zone: () => new THREE.Group(),
    releaseSfx: 'barrow_open',
    zoneTick: (fx, holder, x, z) => barrowScar(fx, holder, x, z),
  },
  rhoka_W: {
    releaseSfx: 'claw_arc',
    release: (fx, x, z) => {
      fx.rings.spawn(x, z, 3, 0xff794a, 290);
    },
  },
  torv_W: { releaseSfx: 'challenge_call' },
  korrath_Q: { releaseSfx: 'shield_wave' },
  // Dain Q: Blazing Jab, built in Blender (dain_fx.ts). The fist catches fire
  // as it is thrown, a ram of flame rides it down the dash, a bell of fire
  // bursts where he stops, and the furrow it burnt glows on behind him.
  dain_Q: {
    castFx: (fx, x, z, dirX, dirZ, _colors, fromX, fromZ, body) =>
      blazingJab(fx, x, z, dirX, dirZ, body, fromX, fromZ),
  },

  // Dain R: a comet called down on a telegraphed zone. The rock falls in at
  // an angle for the whole fuse, then the impact: a flash, a wave, sparks and
  // smoke round the eruption built in Blender (dain_emberfall.ts), and a scorch
  // that outlives the fight.
  dain_R: {
    zone: (radius, _colors, hostile) => {
      const holder = telegraphZone(radius, hostile ? 0xff5a3a : 0xffa53e, 0xff8a4a);
      const rock = new THREE.Group();
      const core = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.95, 0),
        new THREE.MeshLambertMaterial({
          color: 0x3a2a24,
          emissive: 0xff5a20,
          emissiveIntensity: 1,
          flatShading: true,
        }),
      );
      rock.add(core);
      rock.position.y = 40;
      holder.add(rock);
      holder.userData.rock = rock;
      // The authored comet (dain_emberfall.ts) takes the plain rock's place once
      // its file is in; the rock stays as the fallback.
      const comet = buildEmberfallComet();
      if (comet) {
        rock.remove(core);
        core.geometry.dispose();
        (core.material as THREE.Material).dispose();
        rock.add(comet.root);
        rock.userData.comet = comet;
      }
      return holder;
    },
    zoneTick: (fx, holder, x, z, _radius, ageMs, _colors, _dtMs) => {
      // The fuse is 1.3 s (playtest round 2) and the rock now falls from
      // the stratosphere: twice the comet deserves twice the sky.
      const p = Math.min(1, ageMs / 1300);
      pulseRim(holder, ageMs, p);
      growSweep(holder, p);
      const rock = holder.userData.rock as THREE.Group | undefined;
      if (!rock) return;
      // A zone built before the comet's file came in takes it up now.
      if (!rock.userData.comet) {
        const comet = buildEmberfallComet();
        if (comet) {
          for (const child of rock.children) disposeEffect(child);
          rock.clear();
          rock.rotation.set(0, 0, 0);
          rock.add(comet.root);
          rock.userData.comet = comet;
        }
      }
      const fall = 1 - (1 - p) ** 2;
      rock.position.set(9 * (1 - fall), 0.7 + 42 * (1 - fall), 0);
      const comet = rock.userData.comet as EmberfallComet | undefined;
      if (comet) {
        comet.tick(ageMs);
      } else {
        rock.rotation.x += 0.11;
        rock.rotation.y += 0.07;
      }
      // Ember wake behind the falling rock.
      for (let i = 0; i < 2; i++) {
        fx.particles.spawn({
          x: x + rock.position.x + (Math.random() - 0.5) * 0.7,
          y: rock.position.y + (Math.random() - 0.5) * 0.7,
          z: z + (Math.random() - 0.5) * 0.7,
          vy: 1.5,
          life: 0.4,
          size0: 1.4,
          size1: 0.3,
          color0: 0xffc07a,
          color1: 0xff5a20,
          alpha0: 0.9,
          sprite: SPRITE.glow,
        });
      }
    },
    detonate: (fx, x, z, radius) => {
      // The flash is short and warm, so the fire under it is seen, not a
      // white disc.
      fx.glowFlash(x, 1.4, z, 7, FIRE.glow, 0.16);
      fx.sparkBurst(x, 0.8, z, FIRE.main, 40, 16, { life: 0.8, gravity: 20, size: 0.7 });
      fx.rings.spawn(x, z, radius * 1.1, FIRE.main, 620, { width: 0.3, alpha: 0.6 });
      fx.decals.spawn(x, z, radius * 1.1, 'scorch', 9000, { alpha: 0.7 });
      fx.smokePuffs(x, z, 0x8a6a52, 8, radius * 0.7);
      fx.lightPulse(x, z, 0xff8a3a, 26, 700);
      fx.onShake(0.55);
      // The blast, the spikes and the column's two seconds, in one sound
      // (played here, so it never waits on the eruption's file).
      fx.onSound('emberfall_impact', x, z);
      emberfallEruption(fx, x, z, radius);
    },
  },

  // Korrath R: a true leap now (kits-v2, speed 14 in korrath.ts), so the
  // release kicks takeoff dust and the earthbreak itself waits out the
  // flight: rock shrapnel, cracked earth, a staggered double ring at the
  // moment the mountain actually lands.
  korrath_R: {
    releaseSfx: 'stone_leap',
    windupTick: (fx, x, z, progress) => {
      genericWindupTick(fx, x, z, progress, EARTH);
    },
    release: (fx, fromX, fromZ, aimX, aimZ) => {
      fx.sparkBurst(fromX, 0.5, fromZ, 0xb9a888, 8, 6, { life: 0.35, gravity: 16 });
      fx.smokePuffs(fromX, fromZ, 0xb09878, 3, 1.2);
      const flightMs = (Math.hypot(aimX - fromX, aimZ - fromZ) / 14) * 1000;
      fx.schedule(flightMs, () => {
        fx.onSound('earthbreak_land', aimX, aimZ);
        fx.glowFlash(aimX, 1, aimZ, 5, EARTH.glow, 0.26);
        fx.sparkBurst(aimX, 0.6, aimZ, 0xd8b890, 18, 9, { life: 0.5, gravity: 24 });
        fx.debris.burst(aimX, aimZ, 0x6a5a48, 14, { speed: 8, up: 11 });
        fx.rings.spawn(aimX, aimZ, 3.4, EARTH.main, 520);
        fx.schedule(150, () => fx.rings.spawn(aimX, aimZ, 4.4, EARTH.glow, 480, { alpha: 0.55 }));
        fx.decals.spawn(aimX, aimZ, 3.2, 'cracks', 6500, { alpha: 0.8 });
        fx.pillars.spawn(aimX, aimZ, 1.6, 5, 0xd8b06a, 460, 0.24);
        fx.smokePuffs(aimX, aimZ, 0xb09878, 5, 2.2);
        fx.lightPulse(aimX, aimZ, 0xe8c886, 20, 420);
        fx.onShake(0.5);
      });
    },
  },

  // Torv Q (kits-v2): a real plowing charge (speed 13 in torv.ts). Gravel
  // and dust march along the path in time with the run; the landing burst
  // fires where and when the horn actually arrives.
  torv_Q: {
    releaseSfx: 'horn_run',
    release: (fx, fromX, fromZ, aimX, aimZ) => {
      const dx = aimX - fromX;
      const dz = aimZ - fromZ;
      const len = Math.hypot(dx, dz) || 1;
      const flightMs = (len / 13) * 1000;
      const steps = Math.max(2, Math.round(len / 1.6));
      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        fx.schedule(flightMs * t, () => {
          const px = fromX + dx * t;
          const pz = fromZ + dz * t;
          fx.debris.burst(px, pz, 0x6a5a48, 3, { speed: 4, up: 7, size: 0.14 });
          fx.smokePuffs(px, pz, 0xb09878, 2, 0.8);
        });
      }
      fx.schedule(flightMs, () => {
        fx.onSound('horn_land', aimX, aimZ);
        fx.sparkBurst(aimX, 0.7, aimZ, EARTH.main, 10, 8, { life: 0.4, gravity: 22 });
        fx.debris.burst(aimX, aimZ, 0x6a5a48, 6, { speed: 6, up: 9, size: 0.16 });
        fx.rings.spawn(aimX, aimZ, 2.4, EARTH.main, 440, { alpha: 0.6 });
        fx.onShake(0.25);
      });
    },
  },

  // The Snowfall's snowball (CONTEXT.md: Snowball), anyone's.
  snowball: SNOWBALL_VISUAL,

  // Vesk autos: rifle rounds. A slim golden tracer, unmistakably a bullet,
  // never the generic team orb the minions share.
  vesk_A: {
    projectile: () => buildBulletMesh(GOLD.main),
    projectileTick: rifleTracer,
    impact: (fx, x, z) => {
      fx.sparkBurst(x, 1.0, z, GOLD.main, 6, 5, { life: 0.25, size: 0.3 });
      fx.glowFlash(x, 1.1, z, 1.0, 0xfff0b0, 0.12);
    },
  },

  // Vesk Q: a piercing rifle round. A supersonic tracer, not a magic orb;
  // the release is the muzzle flash.
  vesk_Q: {
    projectilePalette: GOLD,
    projectileTick: (fx, x, z, dt, colors, now, mesh) => {
      if (mesh.userData.distance === undefined)
        fx.glowFlash(x, mesh.position.y - fx.groundAt(x, z), z, 1.5, 0xfff0b0, 0.1);
      rifleTracer(fx, x, z, dt, colors, now, mesh);
    },
    releaseSfx: 'rifle_crack',
    projectile: () => buildBulletMesh(GOLD.main),
    impact: (fx, x, z) => {
      fx.sparkBurst(x, 1.1, z, GOLD.main, 10, 8, { life: 0.3, size: 0.3 });
      fx.glowFlash(x, 1.2, z, 1.6, 0xfff0b0, 0.14);
    },
  },

  // Vesk R: the map-crossing shot. The charge converges on the rifle, the
  // tracer is a meter-long golden lance shedding sonic rings, the hit is a
  // gold detonation.
  vesk_R: {
    projectilePalette: GOLD,
    chargeAtMuzzle: true,
    windupTick: (fx, x, z, progress, _colors, _dt, exit) => {
      const px = exit?.x ?? x,
        pz = exit?.z ?? z;
      const height = exit ? exit.y - fx.groundAt(px, pz) : 1.3;
      genericWindupTick(fx, px, pz, progress, GOLD, height);
      fx.glowFlash(px, height, pz, 0.6 + progress * 2.2, 0xfff0b0, 0.08);
    },
    releaseSfx: 'horizon_blast',
    projectile: () => {
      const holder = new THREE.Group();
      holder.userData.stretch = false;
      const core = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.5),
        new THREE.MeshBasicMaterial({ color: 0xfff0b0 }),
      );
      (core.material as THREE.MeshBasicMaterial).toneMapped = false;
      core.scale.set(7, 0.5, 0.5);
      holder.add(core);
      const sheath = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.62),
        basicMat(0xffd94a, 0.4, true),
      );
      sheath.scale.set(8.5, 0.9, 0.9);
      holder.add(sheath);
      return holder;
    },
    projectileTick: (fx, x, z, dtMs, _colors, nowMs, holder) => {
      holder.scale.x = Math.min(1, (0.34 + arrowTravel(holder, x, z, dtMs)) / 5.27);
      const last = (holder.userData.lastRingAt as number | undefined) ?? 0;
      if (nowMs - last > 150) {
        holder.userData.lastRingAt = nowMs;
        fx.rings.spawn(x, z, 1.7, 0xffd94a, 360, { alpha: 0.35, width: 0.3 });
      }
      fx.particles.spawn({
        x: x + (Math.random() - 0.5) * 0.4,
        y: holder.position.y,
        absoluteY: true,
        z: z + (Math.random() - 0.5) * 0.4,
        life: 0.28,
        size0: 0.8,
        size1: 0.15,
        color0: 0xfff0b0,
        color1: 0xffd94a,
        alpha0: 0.9,
        sprite: SPRITE.spark,
        rot: Math.PI / 2,
      });
    },
    impact: (fx, x, z) => {
      fx.glowFlash(x, 1.2, z, 6, 0xfff0b0, 0.28);
      fx.sparkBurst(x, 1, z, GOLD.main, 22, 12, { life: 0.55 });
      fx.rings.spawn(x, z, 3.4, GOLD.main, 520);
      fx.schedule(120, () => fx.rings.spawn(x, z, 4.6, GOLD.glow, 480, { alpha: 0.5 }));
      fx.pillars.spawn(x, z, 1.2, 6, 0xffe08a, 460, 0.3);
      fx.decals.spawn(x, z, 1.8, 'scorch', 5000, { alpha: 0.6 });
      fx.lightPulse(x, z, 0xffd94a, 24, 420);
      fx.onShake(0.35);
    },
  },

  // Maera R: a wall of water. The crest is a real curved shell, the wake
  // sprays droplets, and the hit is a foaming splash.
  maera_R: {
    groundProjectile: true,
    releaseSfx: 'wave_crest',
    projectilePalette: WATER,
    windupTick: (fx, x, z, progress) => {
      genericWindupTick(fx, x, z, progress, WATER);
    },
    projectile: () => {
      const holder = new THREE.Group();
      holder.userData.stretch = false;
      const crest = new THREE.Mesh(
        new THREE.CylinderGeometry(2, 2.3, 1.9, 20, 1, true, Math.PI / 2 - 1, 2),
        basicMat(0x5ab8e8, 0.5),
      );
      crest.position.set(-1.1, 0.95, 0);
      holder.add(crest);
      const foam = new THREE.Mesh(
        new THREE.CylinderGeometry(2.05, 2.2, 0.5, 20, 1, true, Math.PI / 2 - 1, 2),
        basicMat(0xbfe8ff, 0.7, true),
      );
      foam.position.set(-1.1, 1.9, 0);
      holder.add(foam);
      return holder;
    },
    projectileTick: (fx, x, z) => {
      for (let i = 0; i < 2; i++) {
        fx.particles.spawn({
          x: x + (Math.random() - 0.5) * 2.6,
          y: 1.6 + Math.random() * 0.8,
          z: z + (Math.random() - 0.5) * 2.6,
          vy: 2.5,
          life: 0.4,
          size0: 0.5,
          size1: 0.15,
          color0: 0xbfe8ff,
          alpha0: 0.8,
          sprite: SPRITE.fleck,
          gravity: 12,
        });
      }
    },
    impact: (fx, x, z) => {
      fx.glowFlash(x, 1, z, 4.5, WATER.glow, 0.26);
      fx.sparkBurst(x, 0.7, z, 0x8fd8ff, 20, 8, { life: 0.6, gravity: 24, up: 9 });
      fx.rings.spawn(x, z, 3.2, WATER.main, 560);
      fx.schedule(140, () => fx.rings.spawn(x, z, 4.2, WATER.glow, 500, { alpha: 0.5 }));
      fx.lightPulse(x, z, 0x6ac9e8, 16, 380);
      fx.onShake(0.3);
    },
  },

  // Elowen's kit is her own module (elowen_fx.ts): the authored files of
  // her mist, cold and slow, never thunder. The auto is the wisp of the
  // file (its mist spinning about the flight axis) and its small burst.
  elowen_A: {
    projectile: () => buildAttackWisp(),
    projectileTick: (_fx, _x, _z, dtMs, _colors, _nowMs, holder) => missileTick(holder, dtMs),
    impact: (fx, x, z) => wispImpact(fx, x, z),
  },

  // Elowen Q: the lance of the file, its mist spinning about the flight
  // axis, and its unfurling impact.
  elowen_Q: {
    projectilePalette: { main: MIST.body, glow: MIST.light },
    projectile: () => buildMistLance(),
    projectileTick: (_fx, _x, _z, dtMs, _colors, _nowMs, holder) => missileTick(holder, dtMs),
    impact: (fx, x, z) => lanceImpact(fx, x, z),
  },

  // Elowen W: the veil. The file's domes, wisps, ground mist and flecks
  // grow from the cast, turn slowly and fade over the veil's last beats.
  elowen_W: {
    zone: (radius, _colors, hostile) => buildVeil(radius, hostile),
    zoneTick: (fx, holder, x, z, radius, ageMs) => veilTick(fx, holder, x, z, radius, ageMs),
  },

  // Elowen R: the whiteout. The file's wall of wind, ribbons, eye, vortex,
  // ground mist and snow grow from the cast, turn at their own speeds and
  // fade over the storm's last beats; one gentle shake as it lands.
  elowen_R: {
    zone: (radius, _colors, hostile) => buildWhiteout(radius, hostile),
    zoneTick: (fx, holder, x, z, radius, ageMs) => whiteoutTick(fx, holder, x, z, radius, ageMs),
  },

  // Sylra R: the reference's overgrowth. The warning ring, the sap
  // converging on the primal seed over the fuse, then sixteen giant roots
  // erupt in three beats with the torn roots and the glowing cracks, the
  // pollen bursts and the spores fall, and the roots sink back.
  sylra_R: {
    zone: (radius, _colors, hostile) => buildOvergrowthTelegraph(radius, hostile),
    zoneTick: (fx, holder, x, z, radius, ageMs) =>
      tickOvergrowthTelegraph(fx, holder, x, z, radius, ageMs),
    detonate: overgrowthDetonate,
  },
  // Rank 3: the brambles that stay for two seconds after the eruption.
  sylra_R_left: BRAMBLES,

  // Sylra Q: the reference's thorn shot off the staff's tip, shedding
  // pollen; the hit is its burst expanding at chest height. The chain hop
  // is the sim's second projectile and wears the same thorn.
  sylra_Q: {
    projectilePalette: { main: BRAMBLE.sap, glow: BRAMBLE.pollen },
    projectile: () => buildThornBolt(),
    projectileTick: (fx, x, z, _dt, _colors, _now, mesh) => {
      if (Math.random() < 0.6) return;
      fx.particles.spawn({
        x: x + (Math.random() - 0.5) * 0.3,
        absoluteY: true,
        y: mesh.position.y + (Math.random() - 0.5) * 0.3,
        z: z + (Math.random() - 0.5) * 0.3,
        vy: 0.8,
        life: 0.3,
        size0: 0.22,
        size1: 0.05,
        color0: BRAMBLE.pollen,
        alpha0: 0.8,
        sprite: SPRITE.fleck,
        drag: 2,
      });
    },
    impact: thornBoltImpact,
  },

  // The basic attack uses the seed authored in Blender, separate from Q.
  sylra_A: {
    projectile: () => buildAttackSeed(),
    projectileTick: (fx, x, z, dtMs, _colors, _now, mesh) => {
      fx.particles.spawn({
        x,
        absoluteY: true,
        y: mesh.position.y,
        z,
        vy: 0.3,
        life: 0.18,
        size0: 0.085,
        size1: 0.015,
        color0: BRAMBLE.sap,
        alpha0: Math.min(0.7, dtMs / 24),
        sprite: SPRITE.glow,
        drag: 1,
      });
    },
    impact: attackSeedImpact,
  },

  // The reference's 24 branching brambles, leaves, roots, seeds and pollen.
  sylra_W: BRAMBLES,

  // Sylra E: the reference's verdant shell closes round whoever took it
  // (membrane, veins, leaves) and rides them for the shield's life; when it
  // breaks or expires its shards burst and fourteen thorns fly out.
  sylra_E: {
    castFx: (fx, x, z) => verdantShellCast(fx, x, z),
    shield: buildVerdantShell,
    shieldTick: tickVerdantShell,
    shieldEnd: verdantShellBurst,
  },

  // Torv R: the faultline tears the ground open along its whole path:
  // cracks and rubble stay behind the wavefront.
  torv_R: {
    projectilePalette: EARTH,
    projectile: () => {
      const holder = new THREE.Group();
      holder.userData.stretch = false;
      const rockMat = new THREE.MeshLambertMaterial({ color: 0x7a6852, flatShading: true });
      for (const [ox, oz, h] of [
        [0.35, 0, 1.5],
        [-0.25, 0.55, 1.1],
        [-0.25, -0.55, 1.2],
      ] as const) {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.42, h, 5), rockMat);
        spike.position.set(ox, h / 2 - 1.1, oz);
        spike.rotation.z = -0.25;
        holder.add(spike);
      }
      return holder;
    },
    projectileTick: (fx, x, z, _dtMs, _colors, nowMs, holder) => {
      const last = (holder.userData.lastCrackAt as number | undefined) ?? 0;
      if (nowMs - last > 240) {
        holder.userData.lastCrackAt = nowMs;
        fx.decals.spawn(x, z, 1.3, 'cracks', 3600, { alpha: 0.75 });
        fx.debris.burst(x, z, 0x6a5a48, 3, { speed: 4, up: 8, size: 0.16 });
      }
      fx.particles.spawn({
        x: x + (Math.random() - 0.5) * 1.4,
        y: 0.3,
        z: z + (Math.random() - 0.5) * 1.4,
        vy: 3 + Math.random() * 2,
        life: 0.4,
        size0: 0.5,
        size1: 0.15,
        color0: 0xd8c0a0,
        alpha0: 0.7,
        sprite: SPRITE.fleck,
        gravity: 14,
      });
    },
    impact: (fx, x, z) => {
      fx.glowFlash(x, 0.9, z, 4, EARTH.glow, 0.24);
      fx.sparkBurst(x, 0.6, z, EARTH.main, 14, 9, { life: 0.5, gravity: 22 });
      fx.debris.burst(x, z, 0x6a5a48, 9, { speed: 7, up: 10 });
      fx.rings.spawn(x, z, 3, EARTH.main, 520);
      fx.decals.spawn(x, z, 2.2, 'cracks', 6000, { alpha: 0.8 });
      fx.lightPulse(x, z, 0xd8b06a, 16, 380);
      fx.onShake(0.4);
    },
  },

  // Rhoka R: the frenzy ignites in a red nova around the body.
  rhoka_R: {
    castFx: (fx, x, z) => {
      fx.glowFlash(x, 1.2, z, 3.4, 0xff8a6a, 0.26);
      fx.sparkBurst(x, 1, z, 0xe8443a, 16, 8, { life: 0.5 });
      fx.rings.spawn(x, z, 3, 0xe8443a, 480);
      fx.pillars.spawn(x, z, 1, 4.5, 0xff6a4a, 420, 0.26);
      fx.lightPulse(x, z, 0xe8443a, 14, 380);
      fx.onShake(0.15);
    },
  },

  // Dain E: Ember Flurry, built in Blender (dain_flurry.ts). His fists meet
  // in a burst of fire; the cinder worn on both hands while the strike is armed
  // and the blow that breaks it follow the armed strike itself (embers.ts).
  dain_E: {
    castFx: (fx, x, z, dirX, dirZ, _colors, _fromX, _fromZ, body) =>
      flurryClash(fx, x, z, dirX, dirZ, body?.holder),
  },

  // Korrath W (kits-v2): the maul hits the ground at his feet and a dust
  // seam races downrange to where the rampart rises (the wall itself gets
  // its rise and crumble in the renderer's wall tracking).
  korrath_W: {
    castFx: (fx, x, z, dirX, dirZ) => {
      const hit = wallContact(x, z, dirX, dirZ);
      fx.rings.spawn(hit.x, hit.z, 1.8, EARTH.main, 420, { alpha: 0.6 });
      fx.schedule(2000 / 24, () => {
        fx.sparkBurst(hit.x, 0.4, hit.z, 0xd8b890, 10, 6, { life: 0.4, gravity: 20 });
        fx.debris.burst(hit.x, hit.z, 0x6a5a48, 6, { speed: 5, up: 8, size: 0.16 });
        fx.onShake(0.18);
      });
      for (let i = 1; i <= 4; i++) {
        fx.schedule(i * 45, () => {
          fx.smokePuffs(x + dirX * i * 1.5, z + dirZ * i * 1.5, 0xb09878, 2, 0.7);
        });
      }
    },
  },

  // Dain W: Cinder Guard. The ground he leaps from cracks and spits sparks
  // (dain_guard.ts); the landing, the ward of cinders and its burst open on
  // the shield's edge in Embers.sync.
  dain_W: {
    castFx: (fx, x, z, _dx, _dz, _colors, fromX, fromZ) => cinderLeap(fx, fromX ?? x, fromZ ?? z),
  },

  // Torv E: a stomp that kicks dust and gravel.
  torv_E: {
    releaseSfx: 'stomp_wave',
    release: (fx, x, z, _ax, _az, _colors, boot) => {
      fx.rings.spawn(x, z, 3.2, EARTH.main, 480, { alpha: 0.6 });
      fx.debris.burst(boot?.x ?? x, boot?.z ?? z, 0x6a5a48, 6, { speed: 5, up: 8, size: 0.16 });
      fx.smokePuffs(boot?.x ?? x, boot?.z ?? z, 0xb09878, 4, 1.8);
      fx.onShake(0.18);
    },
  },

  // Elowen E: the blink. The file's flash where she left, its streak to
  // where she landed, the same flash there one beat later.
  elowen_E: {
    castFx: (fx, x, z, dirX, dirZ, _colors, fromX, fromZ) =>
      driftingStep(fx, x, z, dirX, dirZ, fromX, fromZ),
  },

  // Nisk (nisk_fx.ts): darts from a tube, sour poison, a hidden pod.
  // The autos: a short dart tipped in sour green, a spit of droplets.
  nisk_A: {
    projectile: () => buildDart(SOUR.main, 0.8),
    impact: (fx, x, z) => sourSplash(fx, x, z),
  },
  // Pepper Dart: a dart shedding stinging orange dust, bursting in a puff
  // at the victim's eyes.
  nisk_Q: {
    projectilePalette: PEPPER,
    projectile: () => buildDart(PEPPER.main, 1.1),
    projectileTick: (fx, x, z, _dt, _colors, _now, mesh) => pepperTrail(fx, x, z, mesh.position.y),
    impact: (fx, x, z) => pepperImpact(fx, x, z),
  },
  // Hightail: dust at the heels and wind streaks behind.
  nisk_W: {
    castFx: (fx, x, z, dirX, dirZ) => hightailBurst(fx, x, z, dirX, dirZ),
  },
  // Bittertip: the darts dipped, a green welling around the tube.
  nisk_E: {
    castFx: (fx, x, z, _dx, _dz, _colors, _fromX, _fromZ, body) =>
      bittertipCoat(fx, x, z, body?.muzzle),
  },
  // A Sourpod lying in wait: a half-buried bulb, ringed for its own team,
  // warning-rimmed for an enemy whose reveal zone shows it.
  nisk_R_trap: {
    zone: (radius, _colors, hostile) => buildPod(radius, hostile),
    zoneTick: (_fx, holder, _x, _z, _radius, ageMs) => podTick(holder, ageMs),
  },
  // The cloud a pod bursts into: it pops, then rolls and bubbles.
  nisk_R: {
    zone: (radius, _colors, hostile) => buildCloud(radius, hostile),
    zoneTick: (fx, holder, x, z, radius, ageMs, _colors, dtMs) =>
      cloudTick(fx, holder, x, z, radius, ageMs, dtMs),
    castFx: (fx, x, z) => fx.sparkBurst(x, 0.6, z, SOUR.main, 6, 3, { life: 0.4, size: 0.3 }),
  },

  // Ostrand (ostrand_fx.ts): battered steel and the oath's crimson.
  // Lance Drive: a steel point driven down the line on a crimson streak.
  ostrand_Q: {
    projectilePalette: OATH,
    projectile: () => buildLancePoint(),
    projectileTick: (fx, x, z, _dt, _colors, _now, mesh) => {
      if (mesh.userData.thrust) return;
      mesh.userData.thrust = true;
      lanceThrust(fx, x, z, Math.cos(mesh.rotation.y), -Math.sin(mesh.rotation.y), mesh.position.y);
    },
    impact: (fx, x, z) => driveImpact(fx, x, z),
  },
  // Standard: the banner planted at his feet, its ward circle around it.
  ostrand_W: {
    zone: (radius, _colors, hostile) => buildStandard(radius, hostile),
    zoneTick: (fx, holder, x, z, radius, ageMs, _colors, dtMs) =>
      standardTick(fx, holder, x, z, radius, ageMs, dtMs),
  },
  // Gauntlet Throw: a steel fist on a red ribbon, a clang where it swears.
  ostrand_E: {
    projectilePalette: OATH,
    projectile: () => buildGauntlet(),
    projectileTick: (fx, x, z, _dt, _colors, _now, mesh) =>
      gauntletTrail(fx, x, z, mesh.position.y),
    impact: (fx, x, z) => gauntletImpact(fx, x, z),
  },
  // Oathfield: the ground breaks where the stones rise (rampart.ts draws
  // the ring itself).
  ostrand_R: {
    castFx: (fx, x, z) => oathfieldRise(fx, x, z),
  },

  // Ysmer (ysmer_fx.ts): lamplight, an iron lantern, a two-colored spark.
  // The autos: a small bead of lamplight off the lantern.
  ysmer_A: {
    projectile: (radius) => buildWick(radius * 0.7),
    impact: (fx, x, z) => fx.sparkBurst(x, 1.0, z, 0xffb347, 4, 3, { life: 0.25, size: 0.22 }),
  },
  // Wick Shot: a bead of lamplight dropping embers, bursting warm.
  ysmer_Q: {
    projectilePalette: LAMP,
    projectile: (radius) => buildWick(radius),
    projectileTick: (fx, x, z, _dt, _colors, _now, mesh) => wickTrail(fx, x, z, mesh.position.y),
    impact: (fx, x, z) => wickImpact(fx, x, z),
  },
  // Hung Lantern: an iron post and its lantern, light pooled under it.
  ysmer_W: {
    zone: (radius, _colors, hostile) => buildHungLantern(radius, hostile),
    zoneTick: (fx, holder, x, z, radius, ageMs, _colors, dtMs) =>
      lanternTick(fx, holder, x, z, radius, ageMs, dtMs),
  },
  // Changeling Spark: two motes of different light circling each other;
  // the trade itself draws its thread (the renderer's swap notes).
  ysmer_E: {
    projectilePalette: { main: SPARK.warm, glow: SPARK.cool },
    projectile: (radius) => buildSpark(radius),
    projectileTick: (fx, x, z, dtMs, _colors, _nowMs, holder) => sparkTick(fx, x, z, holder, dtMs),
    impact: (fx, x, z) => sparkImpact(fx, x, z),
  },
  // In My Stead: a lantern of iron round each of the two (ysmer_stead.ts).
  ysmer_R: {
    castFx: (fx, x, z, _dirX, _dirZ, _colors, fromX, fromZ) =>
      steadRaise(fx, fromX ?? x, fromZ ?? z),
    trade: (fx, x, z, otherX, otherZ) =>
      void steadTrade(fx, { x, z }, { x: otherX, z: otherZ }, () => true),
  },
};

// The resolution order for one spell's visuals: the authored entry above
// if this client shipped one, then the ability's own look read as data
// (looks.ts), then nothing, which leaves the renderer its school-derived
// generics. A forged champion only ever reaches the second step, and a
// roster spell can now be given a look in content without code here.
export function spellVisualOf(tag: string | null, world?: IWorld): SpellVisual | null {
  if (!tag) return null;
  const authored = SPELL_VFX[tag];
  if (authored) return authored;
  if (!world) return null;
  const look = resolveLook(tag, world);
  return look ? lookVisual(look) : null;
}
