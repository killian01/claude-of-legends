// Unit picking for pointer input, generous like the genre. Two paths share
// one pickability gate: pickEnemyOnScreen compares the pointer against each
// unit's PROJECTED body in screen pixels (units are small on screen, so a
// ground-plane test alone misses bodies that rise above their feet), and
// pickEnemyAt is the sim-space fallback for hosts without a projector.
// Dead units, units hidden by the fog of war, and invulnerable structures
// are never pickable. On screen, structures lose to any champion or minion
// candidate (their silhouettes are huge, so a champion standing on a tower
// must stay clickable), direct body hits beat slop hits (a click ON a minion
// is a last-hit order, not a nearby champion's), and champions beat minions
// on overlap.

import { allyDashTarget } from '../sim/combat/ally_dash';
import type { AbilityDef } from '../sim/combat/casting';
import { isStealthed, isUntargetable } from '../sim/combat/status';
import { basis, dist, offset, onSphere } from '../sim/geo';
import { isInvulnerable } from '../sim/structure_rules';
import type { AbilityKey, TeamId, Vec2 } from '../sim/types';
import type { Unit } from '../sim/unit';
import type { IWorld } from '../world_api';

const CLICK_SLOP = 1.6;
const CLICK_SLOP_PX = 24;

// Projects a world point (x, y up, z) to screen pixels, the match stage's
// like the pointer it is compared with (game/match_stage.ts); null when
// behind the camera. The renderer provides this. On the planet the ground
// point is a sphere point and its y comes fourth (ADR 0029).
export type ScreenProjector = (
  x: number,
  y: number,
  z: number,
  groundY?: number,
) => { x: number; y: number } | null;

// A point on the rim of a unit's body, for its size on screen: along +x on
// the plane, along the ground's east on the sphere (adding the radius to a
// sphere point's x would step off the sphere, or along its normal where x
// is the normal, and make the body a dot).
function edgeOf(u: Readonly<Unit>): Vec2 {
  if (onSphere(u.pos)) return offset(u.pos, basis(u.pos).east, u.radius);
  return { x: u.pos.x + u.radius, z: u.pos.z };
}

// Ground distance: the plane's as it always was, the sphere's chord.
function groundDist(a: Vec2, b: Vec2): number {
  return onSphere(a) && onSphere(b) ? dist(a, b) : Math.hypot(a.x - b.x, a.z - b.z);
}

function pickable(world: IWorld, u: Readonly<Unit>, selfTeam: TeamId): boolean {
  if (u.dead) return false;
  // Neutral units (the Warden, the rings' creatures) are attackable by both teams.
  if (!u.neutral && u.team === selfTeam) return false;
  if (!world.isVisible(selfTeam, u.id)) return false;
  if ((u.kind === 'tower' || u.kind === 'sanctum') && isInvulnerable(world.units, u)) return false;
  return true;
}

function kindPriority(u: Readonly<Unit>): number {
  if (u.kind === 'champion') return 0;
  if (
    u.kind === 'minion' ||
    u.kind === 'wight' ||
    u.kind === 'warden' ||
    u.kind === 'camp' ||
    u.kind === 'creature' ||
    u.kind === 'post'
  )
    return 1;
  return 2;
}

// The visual center height of a unit's body, so clicks land on what the
// player sees rather than the patch of ground at its feet.
function bodyHeight(u: Readonly<Unit>): number {
  if (u.kind === 'champion') return 1.2;
  if (u.kind === 'minion') return 0.6;
  if (u.kind === 'wight') return u.mourner ? 1.1 : 0.7;
  if (u.kind === 'warden' || u.kind === 'creature' || u.kind === 'post') return 1.4;
  if (u.kind === 'camp') {
    return u.campKind === 'barkmaw' ? 1.3 : u.campKind === 'brackenlings' ? 0.5 : 0.8;
  }
  return 3.0;
}

// How far a pointer is from a unit's body on screen, 0 or less on it. On a
// giant (The Hunt's hunter, whose body the sim grew) a click on its chest or
// its head counts too.
function bodyGap(
  u: Readonly<Unit>,
  screenX: number,
  screenY: number,
  project: ScreenProjector,
): number | null {
  const low = bodyHeight(u);
  const giant = u.kind === 'champion' && u.radius > (u.champion?.base.radius ?? u.radius) * 1.2;
  let best: number | null = null;
  for (const h of giant ? [low, 2.6, 4] : [low]) {
    const c = project(u.pos.x, h, u.pos.z, u.pos.y);
    if (!c) continue;
    const e = edgeOf(u);
    const edge = project(e.x, h, e.z, e.y);
    const radiusPx = edge ? Math.hypot(edge.x - c.x, edge.y - c.y) : 0;
    const d = Math.hypot(c.x - screenX, c.y - screenY) - radiusPx;
    if (best === null || d < best) best = d;
  }
  return best;
}

// Selection picking: ANY living unit the viewer can see, allies and
// invulnerable structures included (clicking a tower to inspect it is
// legitimate even when it cannot be attacked yet).
export function pickUnitOnScreen(
  world: IWorld,
  selfTeam: TeamId,
  screenX: number,
  screenY: number,
  project: ScreenProjector,
): Readonly<Unit> | null {
  let best: Readonly<Unit> | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const u of world.units.values()) {
    if (u.dead) continue;
    if (u.team !== selfTeam && !world.isVisible(selfTeam, u.id)) continue;
    const d = bodyGap(u, screenX, screenY, project);
    if (d === null || d > CLICK_SLOP_PX) continue;
    const score = (d <= 0 ? 0 : 100000) + kindPriority(u) * 1000 + d;
    if (score < bestScore) {
      bestScore = score;
      best = u;
    }
  }
  return best;
}

export function pickEnemyOnScreen(
  world: IWorld,
  selfTeam: TeamId,
  screenX: number,
  screenY: number,
  project: ScreenProjector,
): Readonly<Unit> | null {
  let best: Readonly<Unit> | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const u of world.units.values()) {
    if (!pickable(world, u, selfTeam)) continue;
    const d = bodyGap(u, screenX, screenY, project);
    if (d === null || d > CLICK_SLOP_PX) continue;
    const structure = u.kind === 'tower' || u.kind === 'sanctum' ? 1 : 0;
    const score = structure * 1e6 + (d <= 0 ? 0 : 100000) + kindPriority(u) * 1000 + d;
    if (score < bestScore) {
      bestScore = score;
      best = u;
    }
  }
  return best;
}

// A reveal zone can show a stealthed champion. Attacks still fail against
// them, just as they do against a champion in Grace (combat/auto_attack.ts).
export function targetable(u: Readonly<Unit>, time: number): boolean {
  return !isUntargetable(u, time) && !isStealthed(u, time);
}

// The enemy a thumb means without pointing at one (thumb_cast.ts): the
// nearest pickable body within reach of the caster, champions before
// everything else, measured to the body's edge like a click.
export function nearestEnemy(
  world: IWorld,
  selfTeam: TeamId,
  from: Vec2,
  reach: number,
): Readonly<Unit> | null {
  let best: Readonly<Unit> | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const u of world.units.values()) {
    if (!pickable(world, u, selfTeam) || !targetable(u, world.time)) continue;
    const d = groundDist(u.pos, from) - u.radius;
    if (d > reach) continue;
    const score = kindPriority(u) * 1000 + d;
    if (score < bestScore) {
      bestScore = score;
      best = u;
    }
  }
  return best;
}

// An un-aimed spell tap. Maera's spring only heals allies, so in Solo
// Respawn put it at her feet even while moving or facing an enemy.
export function thumbAbilityTarget(
  world: IWorld,
  caster: Readonly<Unit>,
  at: Vec2,
  key: AbilityKey,
  ability: AbilityDef,
  marked: Readonly<Unit> | null,
): Vec2 | null {
  if (caster.championId === 'maera' && key === 'W') {
    const r = world.royaleView?.();
    if (r?.v === 'respawn' && !r.cw && !r.tf) return at;
  }
  const { spec, castRange } = ability;
  const target =
    spec.kind === 'dash' && spec.toAlly
      ? allyDashTarget(world, caster, caster.pos, spec.range, spec.range)
      : (marked ?? nearestEnemy(world, caster.team, at, castRange));
  return target?.pos ?? null;
}

export function pickEnemyAt(world: IWorld, p: Vec2, selfTeam: TeamId): Readonly<Unit> | null {
  let best: Readonly<Unit> | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const u of world.units.values()) {
    if (!pickable(world, u, selfTeam)) continue;
    const d = groundDist(u.pos, p) - u.radius;
    if (d > CLICK_SLOP) continue;
    // Sim-space keeps the original genre rule: champions beat everything
    // under the cursor, then closest wins.
    const score = (u.kind === 'champion' ? 0 : 1) * 100 + d;
    if (score < bestScore) {
      bestScore = score;
      best = u;
    }
  }
  return best;
}
