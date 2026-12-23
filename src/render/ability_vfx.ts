// Per-ability projectile and zone visuals driven by the cosmetic vfx tag:
// the school color derives from the ability's own effect record (the same
// derivation family as the HUD icons) and the shape from its cast spec, so
// every skillshot and zone reads as ITS spell instead of a team-colored
// blob. Auto attacks carry no tag and keep the small team bolt.

import * as THREE from 'three';
import type { AbilityDef, CastSpec } from '../sim/combat/casting';
import { SIGILS } from '../sim/content/sigils';
import type { Projectile } from '../sim/projectiles';
import type { SpellLook } from '../sim/spell_look';
import { LEFT_VFX_SUFFIX, type Zone } from '../sim/zones';
import type { IWorld } from '../world_api';
import type { Paint } from './dye';
import { zoneBorder } from './vfx/shapes';

interface School {
  main: number;
  glow: number;
}

const SCHOOLS: Readonly<Record<string, School>> = {
  arcane: { main: 0x9a6cf0, glow: 0xcdb2ff },
  steel: { main: 0xe07a4a, glow: 0xffb28a },
  life: { main: 0x7ad05a, glow: 0xc8ff9a },
  control: { main: 0xe8c145, glow: 0xffe9a0 },
  wind: { main: 0x54c8d8, glow: 0xaef2f8 },
  fire: { main: 0xef8a3c, glow: 0xffc07a },
};

// The school color for a cast spec, for one-shot cast flashes (instant
// abilities have no projectile or zone to carry their identity). A look
// that named its own palette outranks the derivation: the creator chose.
export function schoolColorOf(spec: CastSpec, look?: SpellLook | null): School {
  return look?.palette ?? schoolOf(spec);
}

// The school tag for a cast spec; also keys the per-school cast sounds.
export function schoolTagOf(spec: CastSpec): string {
  const json = JSON.stringify(spec);
  const has = (w: string): boolean => json.includes(`"${w}"`);
  if (has('dot') || has('burn')) return 'fire';
  if (has('heal') || has('shield')) return 'life';
  if (has('stun') || has('taunt') || has('knockback') || has('pull') || has('knockup'))
    return 'control';
  if (spec.kind === 'dash' || has('haste')) return 'wind';
  if (json.includes('adRatio')) return 'steel';
  return 'arcane';
}

function schoolOf(spec: CastSpec): School {
  return SCHOOLS[schoolTagOf(spec)] ?? SCHOOLS.arcane!;
}

// 'championId_KEY' back to the ability it came from; null for sigil tags,
// auto-attack tracers, and anything malformed.
function resolveAbility(tag: string | null, world: IWorld): AbilityDef | null {
  if (!tag || tag.startsWith('sigil_')) return null;
  // A field left behind keeps its spell's colours and look.
  const vfx = tag.endsWith(LEFT_VFX_SUFFIX) ? tag.slice(0, -LEFT_VFX_SUFFIX.length) : tag;
  const sep = vfx.lastIndexOf('_');
  if (sep <= 0) return null;
  const key = vfx.slice(sep + 1);
  if (key !== 'Q' && key !== 'W' && key !== 'E' && key !== 'R') return null;
  return world.championDef(vfx.slice(0, sep))?.abilities[key] ?? null;
}

// 'championId_KEY' or 'sigil_id' back to the cast spec it came from.
export function resolveSpec(vfx: string | null, world: IWorld): CastSpec | null {
  if (!vfx) return null;
  if (vfx.startsWith('sigil_')) return SIGILS[vfx.slice(6)]?.spec ?? null;
  return resolveAbility(vfx, world)?.spec ?? null;
}

// The mirror never hears of a detonation: a delayed zone's end is its
// blast. The field that stays after the blast only runs out.
export function endsInBlast(vfx: string | null, world: IWorld): boolean {
  if (vfx?.endsWith(LEFT_VFX_SUFFIX)) return false;
  const spec = resolveSpec(vfx, world);
  return spec?.kind === 'zone' && spec.detonateDelay !== undefined;
}

// The spell look riding on the tagged ability, if it declared one. This
// is the whole reach of a forged champion's own art: its id cannot appear
// in the authored catalog, but its abilities travel with their looks.
export function resolveLook(vfx: string | null, world: IWorld): SpellLook | null {
  return resolveAbility(vfx, world)?.look ?? null;
}

// The display palette for a tagged projectile or zone: the school color
// blended a third toward the team tint (friend and foe casting the same
// spell must read apart). Untagged effects keep the plain team tint.
export function spellColorsOf(
  vfx: string | null,
  world: IWorld,
  teamTint: number,
  projectilePalette?: School,
  paint: Paint | null = null,
): { main: number; glow: number } {
  const spec = resolveSpec(vfx, world);
  const towardTeam = (color: number): number =>
    new THREE.Color(color).lerp(new THREE.Color(teamTint), 0.35).getHex();
  if (!spec) {
    // An attack wears the team's colour; an earned skin's wears its own,
    // still a third the team's.
    if (!paint) return { main: teamTint, glow: teamTint };
    return { main: paint.keep(towardTeam(paint.main)), glow: paint.keep(paint.light) };
  }
  const school = projectilePalette ?? resolveLook(vfx, world)?.palette ?? schoolOf(spec);
  if (!paint) return { main: towardTeam(school.main), glow: school.glow };
  // Dyed before the team's third, which stays on top of the skin's colour.
  return {
    main: paint.keep(towardTeam(paint.hex(school.main))),
    glow: paint.keep(paint.hex(school.glow)),
  };
}

let glowTex: THREE.Texture | null = null;
function glowTexture(): THREE.Texture {
  if (glowTex) return glowTex;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const g = canvas.getContext('2d');
  if (g) {
    const grad = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,0.9)');
    grad.addColorStop(0.4, 'rgba(255,255,255,0.32)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  }
  glowTex = new THREE.CanvasTexture(canvas);
  return glowTex;
}

// The renderer orients projectiles along +x and stretches the whole holder
// while they fly, so the core is authored pointing down +x.
export function buildProjectileMesh(
  p: Pick<Projectile, 'radius' | 'vfx'>,
  world: IWorld,
  teamLight: number,
  paint: Paint | null = null,
): THREE.Object3D {
  const spec = resolveSpec(p.vfx, world);
  if (!spec) {
    const color = spellColorsOf(p.vfx, world, teamLight, undefined, paint).main;
    return new THREE.Mesh(
      new THREE.SphereGeometry(Math.max(0.25, p.radius), 10, 8),
      new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.5 }),
    );
  }
  // Blend a third of the team color into the school color: friend and foe
  // casting the same spell must read differently (player review).
  const school = schoolOf(spec);
  const main = new THREE.Color(paint?.hex(school.main) ?? school.main);
  main.lerp(new THREE.Color(teamLight), 0.35);
  const holder = new THREE.Group();
  const r = Math.max(0.32, p.radius * 0.85);
  const coreMat = new THREE.MeshLambertMaterial({
    color: main,
    emissive: main,
    emissiveIntensity: 0.8,
    flatShading: true,
  });
  // VFX skip tone mapping so school colors stay saturated instead of
  // washing out to white under ACES.
  coreMat.toneMapped = false;
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(r), coreMat);
  core.scale.set(2.1, 0.8, 0.8);
  holder.add(core);
  const glowMat = new THREE.SpriteMaterial({
    map: glowTexture(),
    color: paint?.hex(school.glow) ?? school.glow,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    opacity: 0.85,
  });
  glowMat.toneMapped = false;
  const glow = new THREE.Sprite(glowMat);
  glow.scale.setScalar(r * 5);
  holder.add(glow);
  return holder;
}

// Generic zones pulse only inside the fixed gameplay radius. The same
// contrast border works for effects without a spell tag, too.
export function buildZoneMesh(
  z: Pick<Zone, 'radius' | 'vfx'>,
  world: IWorld,
  teamColor: number,
  hostile: boolean,
  paint: Paint | null = null,
): THREE.Group {
  const spec = resolveSpec(z.vfx, world);
  const main = new THREE.Color(teamColor);
  if (spec) {
    const school = schoolOf(spec).main;
    main.lerp(new THREE.Color(paint?.hex(school) ?? school), 0.65);
  }
  const holder = new THREE.Group();
  const fillMat = new THREE.MeshBasicMaterial({
    color: main,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
    toneMapped: false,
  });
  const fill = new THREE.Mesh(new THREE.CircleGeometry(z.radius, 48), fillMat);
  fill.rotation.x = -Math.PI / 2;
  fill.position.y = 0.08;
  fill.renderOrder = 4;
  holder.renderOrder = 4;
  holder.userData.fill = fillMat;
  holder.add(fill, zoneBorder(z.radius, hostile, 0x68ddff));
  return holder;
}
