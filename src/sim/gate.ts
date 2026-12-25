// The gate a champion bears (CONTEXT.md: Gate; docs/design/vorrund.md, ADR
// 0039): in hand it guards its bearer's front, planted it is a unit of its
// own that stands until a foe breaks it or its bearer takes it back. This
// module is its life: planted, lifted, broken, fallen with its bearer, and
// the ultimate that opens it. Who it stops, and how, is gate_line.ts. Plane
// and sphere alike (geo.ts).

import { applyEffects, type EffectSpec, type Power } from './combat/effects';
import { isStunned, isUntargetable, refreshBuff } from './combat/status';
import type { GateSpec } from './content/gate';
import {
  away,
  basis,
  carry,
  copy,
  delta,
  dirTo,
  dist,
  dot,
  offset,
  turnLeft,
  turnRight,
  unit,
} from './geo';
import { type Ground, landingOn } from './ground';
import type { CombatCtx } from './sim_context';
import { isSpellTarget } from './spell_targets';
import { effectiveRank, MAX_LEVEL, RANK_CD_SCALE } from './stats';
import { DT, type Vec2 } from './types';
import { createGate, hostile, type Unit } from './unit';

// What the ultimate does while the gate is open (casting.ts, `open_gate`).
export interface OpenGateSpec {
  // Foes this near on the side it faces are drawn to it, this fast, for
  // `duration`; then it slams on those within `slamRadius`.
  reach: number;
  pull: number;
  duration: number;
  slamRadius: number;
  onSlam: readonly EffectSpec[];
}

// The bearer's side of it.
export interface GateState {
  spec: GateSpec;
  // The planted door's unit, null while it is in hand.
  plantedId: number | null;
  // The way the bearer last went, struck or cast: its front.
  heading: Vec2 | null;
  open: { until: number; dir: Vec2; power: Power; spec: OpenGateSpec } | null;
}

// The planted door's own: the way it was set, and which of its two ends (the
// left of that way first) has ground to walk round it.
export interface GateLeaf {
  dir: Vec2;
  half: number;
  ends: readonly [boolean, boolean];
}

export function newGateState(spec: GateSpec): GateState {
  return { spec, plantedId: null, heading: null, open: null };
}

export function plantedGate(ctx: Pick<CombatCtx, 'units' | 'dead'>, bearer: Unit): Unit | null {
  const id = bearer.gate?.plantedId ?? null;
  const g = id === null ? undefined : ctx.units.get(id);
  return g && !g.dead && !ctx.dead.has(g.id) ? g : null;
}

const PROBE_M = 0.25;

function openFrom(ground: Ground, from: Vec2, dir: Vec2, length: number): boolean {
  const steps = Math.ceil(length / PROBE_M);
  for (let i = 1; i <= steps; i++) {
    if (!ground.isWalkableAt(offset(from, dir, (length * i) / steps))) return false;
  }
  return true;
}

// Where a gate aimed at `at` would stand, set across the way from the
// bearer; null where neither end would have a way round.
export function gateFits(
  ground: Ground,
  bearer: Unit,
  spec: GateSpec,
  at: Vec2,
): { pos: Vec2; leaf: GateLeaf } | null {
  const pos = landingOn(ground, at, 4);
  if (!pos) return null;
  const front = unit(away(pos, bearer.pos)) ?? bearer.gate?.heading ?? basis(pos).east;
  const dir = carry(front, pos, pos);
  const left = turnLeft(dir, pos);
  const need = spec.half + spec.clear;
  const ends = [
    openFrom(ground, pos, left, need),
    openFrom(ground, pos, turnRight(dir, pos), need),
  ] as const;
  if (!ends[0] && !ends[1]) return null;
  return { pos: copy(pos), leaf: { dir, half: spec.half, ends } };
}

export function plantGate(ctx: CombatCtx, bearer: Unit, at: Vec2): boolean {
  const state = bearer.gate;
  // One that broke this very tick still holds its place: its wait comes first.
  if (!state || state.plantedId !== null || state.open) return false;
  const fit = gateFits(ctx.ground, bearer, state.spec, at);
  if (!fit) return false;
  const [low, high] = state.spec.hp;
  const hp = low + ((high - low) * (bearer.level - 1)) / (MAX_LEVEL - 1);
  const g = createGate(ctx.allocId(), bearer, fit.pos, fit.leaf, Math.round(hp), ctx.time);
  g.goldBounty = state.spec.bounty;
  ctx.units.set(g.id, g);
  state.plantedId = g.id;
  return true;
}

// The wait before it can be planted again, on the key that plants it.
function wait(ctx: CombatCtx, bearer: Unit, seconds: number): void {
  const def = bearer.champion?.abilities;
  if (!def) return;
  for (const key of ['Q', 'W', 'E', 'R'] as const) {
    if (def[key].spec.kind !== 'gate') continue;
    const rank = Math.max(1, effectiveRank(bearer, key));
    bearer.cooldowns[key] = ctx.time + seconds * (1 - RANK_CD_SCALE * (rank - 1));
  }
}

// Gone without a taker: nothing is paid for it.
function fold(ctx: CombatCtx, g: Unit): void {
  g.hp = 0;
  ctx.dead.add(g.id);
  ctx.killers.set(g.id, 0);
  ctx.events.push({ type: 'death', unitId: g.id, killerId: 0 });
}

// Back into hand: at once from beside it, called back from afar at the
// price of a broken one. Never while it stands open.
export function liftGate(ctx: CombatCtx, bearer: Unit): boolean {
  const state = bearer.gate;
  const g = plantedGate(ctx, bearer);
  if (!state || !g || state.open) return false;
  const near = dist(bearer.pos, g.pos) <= state.spec.liftM + bearer.radius;
  fold(ctx, g);
  state.plantedId = null;
  wait(ctx, bearer, near ? state.spec.liftedS : state.spec.brokenS);
  return true;
}

// The gate swings open toward `aim`, planted or in hand.
export function openGate(
  ctx: CombatCtx,
  bearer: Unit,
  spec: OpenGateSpec,
  aim: Vec2,
  power: Power,
): void {
  const state = bearer.gate;
  if (!state) return;
  const g = plantedGate(ctx, bearer);
  let dir: Vec2;
  if (g) {
    // A planted door has two faces: it opens on the one the aim is on.
    const face = g.leaf!.dir;
    const back = turnLeft(turnLeft(face, g.pos), g.pos);
    dir = dot(delta(g.pos, aim), face) >= 0 ? face : back;
  } else {
    dir = dirTo(bearer.pos, aim) ?? state.heading ?? basis(bearer.pos).east;
  }
  state.open = { until: ctx.time + spec.duration, dir: copy(dir), power, spec };
}

// Whom the open gate draws: whoever walks, never a beast of the map too
// big to be dragged, nor anyone it cannot touch.
function drawn(ctx: CombatCtx, bearer: Unit, u: Unit): boolean {
  if (!hostile(bearer, u) || u.dead || ctx.dead.has(u.id) || !isSpellTarget(u)) return false;
  if (u.kind === 'warden' || u.kind === 'creature' || u.moveSpeed <= 0) return false;
  return !isUntargetable(u, ctx.time);
}

function stepOpen(ctx: CombatCtx, bearer: Unit, state: GateState, g: Unit | null): void {
  const open = state.open!;
  const at = g ?? bearer;
  // Held in both hands, a stun closes it.
  if (!g && isStunned(bearer, ctx.time)) {
    state.open = null;
    return;
  }
  const dir = carry(open.dir, at.pos, at.pos);
  const slam = ctx.time >= open.until;
  const reach = slam ? open.spec.slamRadius : open.spec.reach;
  for (const u of ctx.units.values()) {
    if (!drawn(ctx, bearer, u)) continue;
    const to = delta(at.pos, u.pos);
    if (dot(to, dir) < 0 || dist(at.pos, u.pos) > reach + u.radius) continue;
    if (slam) {
      applyEffects(ctx, bearer.id, open.power, u, open.spec.onSlam);
      continue;
    }
    // A dash is the way out.
    if (u.activeDash) continue;
    const gap = dist(at.pos, u.pos) - u.radius - 1;
    const step = Math.min(gap, open.spec.pull * (u.steady?.pushed ?? 1) * DT);
    const toward = dirTo(u.pos, at.pos);
    if (step <= 0 || !toward) continue;
    const next = offset(u.pos, toward, step);
    if (ctx.ground.isWalkableAt(next)) u.pos = next;
  }
  if (slam) state.open = null;
}

// Once a tick: a door that fell puts its key on the long wait, one whose
// bearer fell falls with it, and what is open draws.
export function stepGates(ctx: CombatCtx): void {
  for (const u of [...ctx.units.values()]) {
    const state = u.gate;
    if (!state) continue;
    if (state.plantedId !== null && !plantedGate(ctx, u)) {
      state.plantedId = null;
      // Broken while it stood open: nothing is left to slam.
      state.open = null;
      wait(ctx, u, state.spec.brokenS);
    }
    const g = plantedGate(ctx, u);
    if (u.dead || ctx.dead.has(u.id)) {
      if (g) fold(ctx, g);
      state.plantedId = null;
      state.open = null;
      continue;
    }
    const foe = u.pendingAttack ? ctx.units.get(u.pendingAttack.targetId) : undefined;
    const to = foe?.pos ?? u.path[0];
    if (to) state.heading = dirTo(u.pos, to) ?? state.heading;
    if (g) refreshBuff(u, ctx.time, 0.1, { asPct: state.spec.freeHands });
    if (state.open) stepOpen(ctx, u, state, g);
  }
}

// What a champion's blow on a bearer is multiplied by: less from the front
// while the door is in hand.
export function gateGuard(source: Readonly<Unit>, target: Readonly<Unit>): number {
  const state = target.gate;
  if (!state || state.plantedId !== null || !state.heading) return 1;
  if (source.kind !== 'champion' || source.id === target.id) return 1;
  return dot(delta(target.pos, source.pos), state.heading) > 0 ? 1 - state.spec.guard : 1;
}
