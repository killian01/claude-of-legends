// One tick of every pack (ADR 0038): the knock, the mark and the barrow
// running out, the one search of a pack for its prey, and each body's walk
// and strike order. The blows themselves ride the shared auto-attack system,
// which only ever sees an order on a foe already in reach.

import {
  effectiveMoveSpeed,
  isRecalling,
  isStealthed,
  isStunned,
  isUntargetable,
} from '../combat/status';
import { delta, dirTo, dist, dot, offset, rotate } from '../geo';
import { landingOn } from '../ground';
import type { CombatCtx } from '../sim_context';
import { isInvulnerable } from '../structure_rules';
import { DT, type TeamId } from '../types';
import { hostile, type Unit } from '../unit';
import { crumble, summonerOf } from './hooks';
import { refreshBody, rise, setMourner } from './rise';
import { drawScar } from './scar';
import type { PackState } from './state';
import { crescentPlace, headingOf, noteHeading, spread, walkToward, wayTo } from './steer';

// What the packs read of the match beyond the combat context.
export interface PackWorld {
  sees(team: TeamId, unitId: number): boolean;
  // The dead hunt the neutral bodies on sight (the battle royale); elsewhere
  // only one already struck, or their summoner's own target.
  huntsNeutrals: boolean;
  // Nothing knocks before a match's play begins.
  playing: boolean;
}

// How long a neutral body struck stays the dead's business.
const ROUSED_S = 3;

export function stepWights(ctx: CombatCtx, tick: number, world: PackWorld): void {
  const owners: Unit[] = [];
  const packs = new Map<number, Unit[]>();
  for (const u of ctx.units.values()) {
    if (ctx.dead.has(u.id)) continue;
    if (u.pack) owners.push(u);
    if (u.kind !== 'wight') continue;
    const owner = summonerOf(ctx, u);
    // They fall with their summoner.
    if (!owner?.pack || owner.dead || ctx.dead.has(owner.id)) {
      crumble(ctx, u);
      continue;
    }
    const mine = packs.get(u.ownerId);
    if (mine) mine.push(u);
    else packs.set(u.ownerId, [u]);
  }
  for (const owner of owners) {
    const pack = owner.pack!;
    const bodies = packs.get(owner.id) ?? [];
    if (owner.dead) {
      pack.mark = null;
      pack.barrow = null;
      pack.owed = 0;
      pack.trail.length = 0;
      continue;
    }
    noteHeading(ctx, owner, pack);
    runOut(ctx, pack, bodies);
    if (world.playing) knock(ctx, owner, pack, bodies.length);
    const search = (tick + owner.id) % pack.spec.searchEvery === 0;
    if (search) {
      pack.prey = preyFor(ctx, owner, pack, world);
      pack.around = championsAround(ctx, owner, pack, world);
      for (const w of bodies) refreshBody(owner, pack, w);
    }
    let place = 0;
    for (const w of bodies) {
      if (ctx.dead.has(w.id)) continue;
      stepBody(ctx, owner, pack, w, place++, search, tick, world);
    }
    spread(
      ctx,
      bodies.filter((w) => !ctx.dead.has(w.id)),
    );
  }
}

// The mark and the barrow end; a Mourner of the barrow alone stands plain
// again.
function runOut(ctx: CombatCtx, pack: PackState, bodies: readonly Unit[]): void {
  if (pack.mark) {
    const t = ctx.units.get(pack.mark.targetId);
    if (pack.mark.until <= ctx.time || !t || t.dead || ctx.dead.has(t.id)) pack.mark = null;
  }
  if (pack.barrow && pack.barrow.until <= ctx.time) {
    pack.barrow = null;
    for (const w of bodies) if (!w.wight!.fused) setMourner(w, pack, false);
  }
}

// The staff strikes the ground and a body climbs out, with what the fallen
// nearby owe.
function knock(ctx: CombatCtx, owner: Unit, pack: PackState, standing: number): void {
  const spec = pack.spec.knock;
  const fought = Math.max(owner.lastDamagedAt, owner.lastDealtDamageAt, pack.foughtAt);
  const fighting = ctx.time - fought <= spec.fightS;
  if (!fighting && standing >= spec.idleBelow) return;
  const due = pack.knockAt + (fighting ? spec.fightEvery : spec.idleEvery);
  if (ctx.time + 1e-9 < due) return;
  if (isStunned(owner, ctx.time) || isRecalling(owner, ctx.time)) return;
  // Flying, or in the Grace of a fresh champion: nothing rises.
  if (isUntargetable(owner, ctx.time) || owner.activeDash) return;
  // A cast in the hands finishes first, within a limit.
  if (owner.pendingSpell && ctx.time < due + spec.castWait) return;
  const count = 1 + pack.owed;
  pack.owed = 0;
  pack.knockAt = ctx.time;
  const ahead = headingOf(owner, pack);
  const struck = offset(owner.pos, ahead, spec.ahead);
  for (let i = 0; i < count; i++) {
    const side = i === 0 ? 0 : (i % 2 === 1 ? 1 : -1) * Math.ceil(i / 2);
    rise(ctx, owner, offset(owner.pos, rotate(ahead, side * 0.6, owner.pos), spec.ahead));
  }
  const at = landingOn(ctx.ground, struck) ?? owner.pos;
  drawScar(ctx, owner, at, 0.7, 0.6, `${owner.championId}_P`);
}

// Whether the dead may go for this unit at all.
function fair(ctx: CombatCtx, owner: Unit, u: Unit, world: PackWorld): boolean {
  if (u.dead || ctx.dead.has(u.id) || !hostile(owner, u) || u.kind === 'post') return false;
  // A planted gate only on the summoner's order.
  if (u.kind === 'gate' && owner.attackTargetId !== u.id) return false;
  if (isStealthed(u, ctx.time) || isUntargetable(u, ctx.time)) return false;
  if ((u.kind === 'tower' || u.kind === 'sanctum') && isInvulnerable(ctx.units, u)) return false;
  if (u.neutral && !world.huntsNeutrals) {
    if (ctx.time - u.lastDamagedAt > ROUSED_S && owner.attackTargetId !== u.id) return false;
  }
  return world.sees(owner.team, u.id);
}

// The pack's one look around: every foe near its summoner it could walk to.
function preyFor(ctx: CombatCtx, owner: Unit, pack: PackState, world: PackWorld): number[] {
  const out: number[] = [];
  for (const u of ctx.units.values()) {
    if (dist(owner.pos, u.pos) - u.radius > pack.spec.searchRadius) continue;
    if (!fair(ctx, owner, u, world)) continue;
    // A structure stands on shut ground: no straight way ends on it.
    const structure = u.kind === 'tower' || u.kind === 'sanctum';
    if (!structure && !ctx.ground.lineOfWalk(owner.pos, u.pos)) continue;
    out.push(u.id);
  }
  return out;
}

// The other champions its summoner sees within the search: the crowd.
function championsAround(ctx: CombatCtx, owner: Unit, pack: PackState, world: PackWorld): number {
  let n = 0;
  for (const u of ctx.units.values()) {
    if (u.kind !== 'champion' || u.id === owner.id || u.dead || ctx.dead.has(u.id)) continue;
    if (dist(owner.pos, u.pos) <= pack.spec.searchRadius && world.sees(owner.team, u.id)) n++;
  }
  return n;
}

// The foe champion with the least health within this body's finishing reach.
function weakest(ctx: CombatCtx, pack: PackState, w: Unit): number | null {
  let low: number | null = null;
  let lowHp = Number.POSITIVE_INFINITY;
  for (const id of pack.prey) {
    const u = ctx.units.get(id);
    if (u?.kind !== 'champion' || u.dead || ctx.dead.has(id) || u.hp >= lowHp) continue;
    if (dist(w.pos, u.pos) > pack.spec.finishReach) continue;
    low = id;
    lowHp = u.hp;
  }
  return low;
}

function choose(ctx: CombatCtx, owner: Unit, pack: PackState, w: Unit): number | null {
  const spec = pack.spec;
  const finish = weakest(ctx, pack, w);
  if (finish !== null) return finish;
  const ahead = headingOf(owner, pack);
  let best: number | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const id of pack.prey) {
    const u = ctx.units.get(id);
    if (!u || u.dead || ctx.dead.has(id)) continue;
    let score = dist(w.pos, u.pos);
    if (u.kind === 'champion') score += spec.championReach;
    if (dot(delta(owner.pos, u.pos), ahead) < 0) score += spec.behindReach;
    if (score < bestScore) {
      bestScore = score;
      best = id;
    }
  }
  return best;
}

function preyOf(
  ctx: CombatCtx,
  owner: Unit,
  pack: PackState,
  w: Unit,
  search: boolean,
  world: PackWorld,
): Unit | null {
  const state = w.wight!;
  const mark = pack.mark ? ctx.units.get(pack.mark.targetId) : undefined;
  if (mark && fair(ctx, owner, mark, { ...world, huntsNeutrals: true })) {
    state.preyId = mark.id;
  } else {
    const held = state.preyId === null ? undefined : ctx.units.get(state.preyId);
    const gone = !held || held.dead || ctx.dead.has(held.id);
    if (search || gone) state.preyId = choose(ctx, owner, pack, w);
  }
  const prey = state.preyId === null ? undefined : ctx.units.get(state.preyId);
  if (!prey || prey.dead || ctx.dead.has(prey.id)) return null;
  if (isStealthed(prey, ctx.time) || isUntargetable(prey, ctx.time)) return null;
  return prey;
}

function stepBody(
  ctx: CombatCtx,
  owner: Unit,
  pack: PackState,
  w: Unit,
  place: number,
  search: boolean,
  tick: number,
  world: PackWorld,
): void {
  const spec = pack.spec;
  const state = w.wight!;
  const far = dist(w.pos, owner.pos);
  if (far > spec.lostAt || (state.returnUntil !== null && state.returnUntil <= ctx.time)) {
    crumble(ctx, w);
    return;
  }
  // A strike in the air is finished; climbing out takes its moment.
  if (w.pendingAttack || ctx.time < w.bornAt + spec.riseS) return;
  if (isStunned(w, ctx.time)) {
    w.attackTargetId = null;
    return;
  }
  const speed = effectiveMoveSpeed(w, ctx.time) * (1 + (pack.mark?.msPct ?? 0));
  // Past the leash it turns back; a foe past it is left alone.
  let prey = far > spec.leash ? null : preyOf(ctx, owner, pack, w, search, world);
  if (prey && dist(owner.pos, prey.pos) > spec.leash) prey = null;
  if (prey) {
    state.via = null;
    if (dist(w.pos, prey.pos) - w.radius - prey.radius <= w.stats.attackRange) {
      w.attackTargetId = prey.id;
      w.facing = dirTo(w.pos, prey.pos) ?? w.facing;
      return;
    }
    w.attackTargetId = null;
    walkToward(ctx, w, prey.pos, speed, DT);
    return;
  }
  w.attackTargetId = null;
  const goal = crescentPlace(owner, pack, place);
  if (dist(w.pos, goal) < 0.4) {
    state.via = null;
    w.facing = headingOf(owner, pack);
    return;
  }
  // Whether the straight way holds is read a few times a second.
  if ((tick + w.id) % spec.searchEvery === 0) {
    const way = ctx.ground.lineOfWalk(w.pos, goal) ? null : wayTo(ctx, pack, w, owner.pos);
    state.via = way ? { ...way } : null;
  }
  if (state.via && dist(w.pos, state.via) < 0.3) state.via = null;
  walkToward(ctx, w, state.via ?? goal, speed, DT);
}
