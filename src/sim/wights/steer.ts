// How a pack walks (ADR 0038): straight at its foe, or to its place in a
// loose crescent ahead of its summoner, sliding along what it cannot cross.
// No body searches a path: one with no straight way home follows where the
// summoner has walked.

import { assign, basis, carry, dirTo, dist, offset, rotate } from '../geo';
import type { CombatCtx } from '../sim_context';
import type { Vec2 } from '../types';
import type { Unit } from '../unit';
import { clampThroughWalls } from '../walls';
import type { PackState } from './state';

// The turns tried, in order, when the straight step is shut.
const SLIDES = [0, 0.8, -0.8, 1.6, -1.6];

// The crescent's rows: how far ahead, how wide either side, how many.
const ROWS = [
  { ahead: 1.8, spread: 1.2, places: 5 },
  { ahead: 2.8, spread: 1.4, places: 6 },
  { ahead: 3.8, spread: 1.1, places: 5 },
];
// The summoner's trail: a point each this many meters walked, this many kept.
const TRAIL_STEP = 1.5;
const TRAIL_KEPT = 12;
// The most two bodies of one pack push apart in a tick.
const PUSH = 0.08;

// The way the summoner faces, on the ground it stands on now.
export function headingOf(owner: Unit, pack: PackState): Vec2 {
  const h = pack.heading;
  if (h) return carry(h, owner.pos, owner.pos);
  // Nothing faced yet: east, which lies flat on the ground on either shape.
  return basis(owner.pos).east;
}

export function noteHeading(ctx: CombatCtx, owner: Unit, pack: PackState): void {
  const target = owner.attackTargetId === null ? undefined : ctx.units.get(owner.attackTargetId);
  const to = owner.path[0] ?? owner.pendingSpell?.aim ?? target?.pos;
  if (to) pack.heading = dirTo(owner.pos, to) ?? pack.heading;
  const last = pack.trail[pack.trail.length - 1];
  if (!last || dist(last, owner.pos) >= TRAIL_STEP) {
    pack.trail.push({ ...owner.pos });
    if (pack.trail.length > TRAIL_KEPT) pack.trail.shift();
  }
}

export function crescentPlace(owner: Unit, pack: PackState, index: number): Vec2 {
  let i = index;
  let row = ROWS[0]!;
  for (const r of ROWS) {
    row = r;
    if (i < r.places) break;
    i -= r.places;
  }
  // From the middle out: 0, left, right, further left...
  const side = i === 0 ? 0 : (i % 2 === 1 ? 1 : -1) * Math.ceil(i / 2);
  const angle = (side / Math.ceil((row.places - 1) / 2)) * row.spread;
  const dir = rotate(headingOf(owner, pack), angle, owner.pos);
  return offset(owner.pos, dir, row.ahead);
}

// Where a body walks to reach `goal`: the goal itself on a straight way,
// else the newest point of the summoner's trail it can walk to.
export function wayTo(ctx: CombatCtx, pack: PackState, body: Unit, goal: Vec2): Vec2 {
  if (ctx.ground.lineOfWalk(body.pos, goal)) return goal;
  for (let i = pack.trail.length - 1; i >= 0; i--) {
    const p = pack.trail[i]!;
    if (dist(body.pos, p) > 0.5 && ctx.ground.lineOfWalk(body.pos, p)) return p;
  }
  return goal;
}

export function walkToward(
  ctx: CombatCtx,
  body: Unit,
  goal: Vec2,
  speed: number,
  dt: number,
): void {
  const dir = dirTo(body.pos, goal);
  if (!dir) return;
  const step = Math.min(speed * dt, dist(body.pos, goal));
  if (step <= 0) return;
  for (const turn of SLIDES) {
    const way = turn === 0 ? dir : rotate(dir, turn, body.pos);
    const to = offset(body.pos, way, step);
    if (!ctx.ground.isWalkableAt(to)) continue;
    const from = { ...body.pos };
    assign(body.pos, to);
    if (ctx.walls.size > 0) clampThroughWalls(ctx.ground, from, body);
    body.facing = carry(way, from, body.pos);
    return;
  }
}

// The bodies of one pack push each other apart; nothing else is pushed.
export function spread(ctx: CombatCtx, bodies: readonly Unit[]): void {
  for (let i = 0; i < bodies.length; i++) {
    const a = bodies[i]!;
    for (let j = i + 1; j < bodies.length; j++) {
      const b = bodies[j]!;
      const d = dist(a.pos, b.pos);
      const room = a.radius + b.radius;
      if (d >= room) continue;
      // Two on the very same spot part along the summoner's own axis.
      const dir = d > 1e-6 ? dirTo(a.pos, b.pos) : rotate(a.facing!, 1.6, a.pos);
      if (!dir) continue;
      const push = Math.min(PUSH, (room - d) / 2 + 0.01);
      const aTo = offset(a.pos, dir, -push);
      const bTo = offset(b.pos, carry(dir, a.pos, b.pos), push);
      if (!a.pendingAttack && ctx.ground.isWalkableAt(aTo)) assign(a.pos, aTo);
      if (!b.pendingAttack && ctx.ground.isWalkableAt(bTo)) assign(b.pos, bTo);
    }
  }
}
