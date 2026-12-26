// The shape of a planted gate (ADR 0039): a point as the door sees it, and
// what lies on its other side. Nothing here moves or hurts anyone
// (gate_line.ts does).

import { GATE } from './content/gate';
import { addScaled, delta, dist, dot, scale, shift, turnLeft } from './geo';
import type { CombatCtx } from './sim_context';
import type { Vec2 } from './types';
import { hostile, type Unit } from './unit';

// Half the door's thickness, and the share of a body kept clear of it.
export const THICK = 0.3;
export const BODY = 0.6;

// Along the door, to the left of the way it was set, and out from it.
export interface Spot {
  t: number;
  n: number;
}

export function gatesOf(ctx: Pick<CombatCtx, 'units' | 'dead'>): Unit[] {
  const out: Unit[] = [];
  for (const u of ctx.units.values()) {
    if (u.kind === 'gate' && !u.dead && !ctx.dead.has(u.id)) out.push(u);
  }
  return out;
}

function spotFrom(pos: Vec2, dir: Vec2, p: Vec2): Spot {
  const d = delta(pos, p);
  return { t: dot(d, turnLeft(dir, pos)), n: dot(d, dir) };
}

export const spotOf = (g: Unit, p: Vec2): Spot => spotFrom(g.pos, g.leaf!.dir, p);

export function pointOf(g: Unit, s: Spot): Vec2 {
  const dir = g.leaf!.dir;
  return shift(g.pos, addScaled(scale(turnLeft(dir, g.pos), s.t), dir, s.n));
}

// Where along the door a straight line passes it, null when it stays on
// one side.
export function crossing(a: Spot, b: Spot): number | null {
  if (a.n === b.n || a.n > 0 === b.n > 0) return null;
  const k = a.n / (a.n - b.n);
  return a.t + (b.t - a.t) * k;
}

// Whether the straight line from a to b crosses the gate standing at `pos`,
// set across `dir`: what an onlooker reads off it.
export function crossesGate(pos: Vec2, dir: Vec2, a: Vec2, b: Vec2): boolean {
  const at = crossing(spotFrom(pos, dir, a), spotFrom(pos, dir, b));
  return at !== null && Math.abs(at) <= GATE.half;
}

export function passes(g: Unit, a: Vec2, b: Vec2): boolean {
  const at = crossing(spotOf(g, a), spotOf(g, b));
  return at !== null && Math.abs(at) <= g.leaf!.half;
}

// Where an enemy's gate stops a body something else moves (a push, a pull,
// a carry) on its straight way from a to b: at the door's face, the first
// one met. Null when none is in the way. A blink never asks.
export function stoppedByGate(
  ctx: Pick<CombatCtx, 'units' | 'dead'>,
  u: Unit,
  a: Vec2,
  b: Vec2,
): Vec2 | null {
  let first: { far: number; at: Vec2 } | null = null;
  for (const g of gatesOf(ctx)) {
    if (!hostile(g, u) || !passes(g, a, b)) continue;
    const from = spotOf(g, a);
    const to = spotOf(g, b);
    const off = (from.n > 0 ? 1 : -1) * Math.min(Math.abs(from.n), THICK + u.radius * BODY);
    const k = (from.n - off) / (from.n - to.n);
    const at = pointOf(g, { t: from.t + (to.t - from.t) * k, n: off });
    const far = dist(a, at);
    if (first === null || far < first.far) first = { far, at };
  }
  return first?.at ?? null;
}
