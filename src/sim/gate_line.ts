// The line a planted gate holds (ADR 0039). It is no ground: a wall of the
// map stops everyone, this one only the foes of whoever planted it, so it
// never touches the ground's cells. A foe's step that would cross it is
// put back on its own side and, when it was walking somewhere, slid along
// the door to the end that is the shorter way round: no path is searched,
// for a champion, a minion or one of the dead alike. A dash stops at it, a
// blink clears it. A foe's shot stops on it and hurts it, a tower's and a
// beast's pass over. Friends walk through, and are faster for it.

import { applyEffects } from './combat/effects';
import { isUntargetable, refreshBuff } from './combat/status';
import { hypot } from './exact';
import { BODY, crossing, gatesOf, passes, pointOf, type Spot, spotOf, THICK } from './gate_geo';
import { copy, dist, scale, shift } from './geo';
import type { Projectile } from './projectiles';
import type { CombatCtx } from './sim_context';
import type { Vec2 } from './types';
import { hostile, type Unit } from './unit';

// Farther than any walk or flight goes in a tick: a blink. A push or a
// pull that long was stopped at the door as it was made (stoppedByGate).
const BLINK_M = 2.2;
// Nobody this far from one is asked about.
const NEAR_M = 9;
const EPS = 1e-3;
// How far ahead a body with no path is taken to be going.
const AHEAD_M = 6;

// Where everybody near a gate stands before the tick moves them.
export function beforeGates(ctx: CombatCtx): Map<number, Vec2> | null {
  const gates = gatesOf(ctx);
  if (gates.length === 0) return null;
  const out = new Map<number, Vec2>();
  for (const u of ctx.units.values()) {
    if (u.moveSpeed <= 0 || u.dead) continue;
    if (gates.some((g) => dist(g.pos, u.pos) <= NEAR_M)) out.set(u.id, copy(u.pos));
  }
  return out;
}

// After everything that moves a body in a tick has moved it.
export function holdAtGates(ctx: CombatCtx, before: ReadonlyMap<number, Vec2> | null): void {
  for (const g of gatesOf(ctx)) {
    const owner = ctx.units.get(g.ownerId);
    for (const u of ctx.units.values()) {
      if (u.moveSpeed <= 0 || u.dead || ctx.dead.has(u.id)) continue;
      if (dist(g.pos, u.pos) > NEAR_M || isUntargetable(u, ctx.time)) continue;
      const was = before?.get(u.id) ?? u.pos;
      const from = dist(was, u.pos) > BLINK_M ? u.pos : was;
      if (hostile(g, u)) hold(ctx, g, u, from);
      else if (u.kind === 'champion' && owner?.gate && passes(g, from, u.pos)) {
        const { msPct, seconds } = owner.gate.spec.through;
        refreshBuff(u, ctx.time, seconds, { msPct });
      }
    }
  }
}

function hold(ctx: CombatCtx, g: Unit, u: Unit, from: Vec2): void {
  const leaf = g.leaf!;
  const long = leaf.half + u.radius * BODY;
  const off = THICK + u.radius * BODY;
  const a = spotOf(g, from);
  const b = spotOf(g, u.pos);
  const within = (s: Spot): boolean => Math.abs(s.t) < long && Math.abs(s.n) < off;
  const cut = crossing(a, b);
  if (!within(b) && !(cut !== null && Math.abs(cut) < long)) return;

  const step = hypot(b.t - a.t, b.n - a.n);
  const goal = goalOf(g, u, a, b, step);
  // Somewhere on the door itself (an order on it, a strike at it) is no way
  // round: it stands at its face.
  const walks = goal !== null && !within(goal) && !u.activeDash;
  const to: Spot = { t: b.t, n: b.n };
  if (Math.abs(a.t) >= long - EPS) {
    // At an end: past it along the thickness of the door.
    to.t = a.t > 0 ? long : -long;
    if (walks) to.n = a.n + (goal.n >= a.n ? step : -step);
  } else {
    const side = a.n >= 0 ? 1 : -1;
    to.n = side * off;
    if (walks) to.t = a.t + turnFor(leaf.ends, long, a.t, side * off, goal) * step;
  }
  // Where a wall gives no room at the door's face, along it from where it is.
  const along: Spot = { t: to.t, n: a.n };
  const face: Spot = { t: a.t, n: to.n };
  const tries = Math.abs(a.t) >= long - EPS ? [to, face] : [to, along, face];
  const at = tries.map((s) => pointOf(g, s)).find((p) => ctx.ground.isWalkableAt(p));
  u.pos = at ?? copy(from);
  if (u.activeDash) u.activeDash.remaining = 0;
  else if (!walks) u.path = [];
}

// Where it was going, null for a body something else moved (a push).
function goalOf(g: Unit, u: Unit, a: Spot, b: Spot, step: number): Spot | null {
  const next = u.path[0];
  if (next) return spotOf(g, next);
  if (u.kind !== 'wight' || step <= 0) return null;
  const k = AHEAD_M / step;
  return { t: a.t + (b.t - a.t) * k, n: a.n + (b.n - a.n) * k };
}

// Which end to turn to: the open one that is the shorter way to the goal.
function turnFor(
  ends: readonly [boolean, boolean],
  long: number,
  t: number,
  n: number,
  goal: Spot,
): 1 | -1 {
  if (!ends[1]) return 1;
  if (!ends[0]) return -1;
  const cost = (e: number): number => Math.abs(e - t) + hypot(goal.t - e, goal.n - n);
  return cost(long) <= cost(-long) ? 1 : -1;
}

// How far along its step (`step` meters from its place, along `dir`) a gate
// stops this shot, and which: the first one met.
export function gateOnLine(
  gates: readonly Unit[],
  p: Readonly<Projectile>,
  dir: Vec2,
  step: number,
): { at: number; gate: Unit } | null {
  if (p.by !== 'champion' && p.by !== 'minion') return null;
  let first: { at: number; gate: Unit } | null = null;
  for (const g of gates) {
    if (g.team === p.team) continue;
    if (dist(g.pos, p.pos) > g.leaf!.half + step) continue;
    const a = spotOf(g, p.pos);
    const b = spotOf(g, shift(p.pos, scale(dir, step)));
    const at = crossing(a, b);
    if (at === null || Math.abs(at) > g.leaf!.half) continue;
    const along = (step * a.n) / (a.n - b.n);
    if (first === null || along < first.at) first = { at: along, gate: g };
  }
  return first;
}

// Whether a gate stands between a shot and this body: a wide one does not
// reach round the door's edge at whoever is behind it.
export function behindGate(
  gates: readonly Unit[],
  p: Readonly<Projectile>,
  from: Vec2,
  to: Vec2,
): boolean {
  if (p.by !== 'champion' && p.by !== 'minion') return false;
  return gates.some((g) => g.team !== p.team && passes(g, from, to));
}

// The shot that stopped on it is a blow it takes.
export function strikeGate(ctx: CombatCtx, p: Projectile, gate: Unit): void {
  if (ctx.dead.has(gate.id)) return;
  applyEffects(ctx, p.sourceId, p.power, gate, p.onHit, p.via ?? 'ability');
}
