// The Snowfall's rule (CONTEXT.md; docs/design/snowfall.md; ADR 0037), on
// when the host asks for it (SimOptions.snow): snowdrifts along the three
// lanes, a snowball for the champion that walks over a full one, thrown by
// itself at the first enemy champion its holder attacks. No draw from the
// rng and no key to press: a person and a bot play it by walking and
// attacking.

import { isStealthed, isStunned, isUntargetable, type Status } from './combat/status';
import type { GameMap, LaneId } from './content/map';
import {
  DRIFT_ALONG,
  DRIFT_ASIDE,
  DRIFT_REACH,
  DRIFT_REFILL_S,
  SNOWBALL_BASE,
  SNOWBALL_HELD_S,
  SNOWBALL_PER_LEVEL,
  SNOWBALL_RADIUS,
  SNOWBALL_RANGE,
  SNOWBALL_SLOW,
  SNOWBALL_SLOW_S,
  SNOWBALL_SPEED,
  SNOWBALL_VFX,
} from './content/snowfall';
import { copy, dirTo, dist, offset, turnLeft, within } from './geo';
import { type Ground, landingOn } from './ground';
import type { CombatCtx } from './sim_context';
import type { TeamId, Vec2 } from './types';
import { hostile, type Unit } from './unit';

export interface Drift {
  x: number;
  z: number;
  // The match time it lies full again; full from then on.
  fullAt: number;
}

// A drift as anyone sees it, both teams alike.
export interface DriftView {
  x: number;
  z: number;
  full: boolean;
}

const LANES: readonly LaneId[] = ['top', 'mid', 'bot'];

// The point `s` meters along a lane's line and the way it runs there.
function onLane(line: readonly Vec2[], s: number): { at: Vec2; dir: Vec2 } | null {
  let left = s;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!;
    const b = line[i]!;
    const dir = dirTo(a, b);
    if (!dir) continue;
    const length = dist(a, b);
    if (left <= length || i === line.length - 1) return { at: offset(a, dir, left), dir };
    left -= length;
  }
  return null;
}

export function createDrifts(map: GameMap, ground: Ground): Drift[] {
  const drifts: Drift[] = [];
  for (const lane of LANES) {
    const line = map.lanes[lane];
    let length = 0;
    for (let i = 1; i < line.length; i++) length += dist(line[i - 1]!, line[i]!);
    for (const along of DRIFT_ALONG) {
      const spot = onLane(line, length / 2 + along);
      if (!spot) continue;
      const side = along < 0 ? -DRIFT_ASIDE : DRIFT_ASIDE;
      const want = offset(spot.at, turnLeft(spot.dir, spot.at), side);
      const at = landingOn(ground, want) ?? spot.at;
      drifts.push({ x: at.x, z: at.z, fullAt: 0 });
    }
  }
  return drifts;
}

export function driftViews(drifts: readonly Drift[], time: number): DriftView[] {
  return drifts.map((d) => ({ x: d.x, z: d.z, full: d.fullAt <= time }));
}

// The full ones as bits, the first drift's the lowest: the wire's own form.
export function fullDrifts(drifts: readonly Drift[], time: number): number {
  return drifts.reduce((bits, d, i) => (d.fullAt <= time ? bits | (1 << i) : bits), 0);
}

export function snowballOf(u: Readonly<Unit>, time: number): Status | null {
  return u.statuses.find((s) => s.kind === 'snowball' && s.until > time) ?? null;
}

// Each drift goes to the nearest champion on it with empty hands, the lower
// id on a tie; then each holder that attacks an enemy champion its team sees
// throws.
export function stepSnowfall(
  ctx: CombatCtx,
  drifts: Drift[],
  sees: (team: TeamId, unitId: number) => boolean,
): void {
  const standing: Unit[] = [];
  for (const u of ctx.units.values()) {
    if (u.kind === 'champion' && !u.dead && !ctx.dead.has(u.id)) standing.push(u);
  }
  for (const d of drifts) {
    if (d.fullAt > ctx.time) continue;
    let taker: Unit | null = null;
    let near = Number.POSITIVE_INFINITY;
    for (const u of standing) {
      if (!within(u.pos, d, DRIFT_REACH) || snowballOf(u, ctx.time)) continue;
      const away = dist(u.pos, d);
      if (away < near || (away === near && taker && u.id < taker.id)) {
        near = away;
        taker = u;
      }
    }
    if (!taker) continue;
    taker.statuses.push({ kind: 'snowball', until: ctx.time + SNOWBALL_HELD_S });
    d.fullAt = ctx.time + DRIFT_REFILL_S;
  }
  for (const u of standing) {
    if (u.attackTargetId === null || !snowballOf(u, ctx.time)) continue;
    // A hidden champion keeps it: the throw would give it away.
    if (isStunned(u, ctx.time) || isStealthed(u, ctx.time) || isUntargetable(u, ctx.time)) continue;
    const target = ctx.units.get(u.attackTargetId);
    if (target?.kind !== 'champion' || !hostile(u, target)) continue;
    if (target.dead || ctx.dead.has(target.id) || !sees(u.team, target.id)) continue;
    if (isStealthed(target, ctx.time) || isUntargetable(target, ctx.time)) continue;
    if (!within(u.pos, target.pos, SNOWBALL_RANGE)) continue;
    throwSnowball(ctx, u, target);
  }
}

function throwSnowball(ctx: CombatCtx, u: Unit, target: Unit): void {
  u.statuses = u.statuses.filter((s) => s.kind !== 'snowball');
  const id = ctx.allocId();
  ctx.projectiles.set(id, {
    id,
    sourceId: u.id,
    by: u.kind,
    team: u.team,
    pos: copy(u.pos),
    dir: { x: 0, z: 0 },
    speed: SNOWBALL_SPEED,
    radius: SNOWBALL_RADIUS,
    maxRange: Number.POSITIVE_INFINITY,
    traveled: 0,
    homingTargetId: target.id,
    pierce: false,
    hitIds: new Set(),
    power: { ad: u.stats.ad, ap: u.stats.ap },
    onHit: [
      {
        kind: 'damage',
        base: SNOWBALL_BASE + SNOWBALL_PER_LEVEL * u.level,
        dtype: 'magic',
      },
      { kind: 'slow', pct: SNOWBALL_SLOW, duration: SNOWBALL_SLOW_S },
    ],
    allyEffects: [],
    chain: null,
    leaveWall: null,
    aftershock: null,
    splashOnHit: null,
    // Neither a spell nor an attack: nothing a kit does on one answers it.
    via: 'other',
    vfx: SNOWBALL_VFX,
  });
}
