// A body climbs out of the ground (ADR 0038): on open ground near the point
// named, or, past the summoner's cap or the map's budget, into the oldest
// plain body, which becomes a Mourner. Past that the rise is lost.

import { copy } from '../geo';
import { landingOn } from '../ground';
import type { CombatCtx } from '../sim_context';
import type { Vec2 } from '../types';
import { createWight, type Unit } from '../unit';
import type { PackState } from './state';

export function wightsOf(ctx: CombatCtx, ownerId: number): Unit[] {
  const out: Unit[] = [];
  for (const u of ctx.units.values()) {
    if (u.kind === 'wight' && u.ownerId === ownerId && !u.dead && !ctx.dead.has(u.id)) out.push(u);
  }
  return out;
}

function standingOnMap(ctx: CombatCtx): number {
  let n = 0;
  for (const u of ctx.units.values()) {
    if (u.kind === 'wight' && !u.dead && !ctx.dead.has(u.id)) n++;
  }
  return n;
}

// The body's health at its summoner's level, before the Mourner's share.
export function bodyHp(owner: Unit, pack: PackState): number {
  const [low, high] = pack.spec.hp;
  const t = Math.min(17, Math.max(0, owner.level - 1)) / 17;
  return (low + (high - low) * t) * owner.hpScale;
}

// Makes a body a Mourner or a plain one again, its health keeping its share.
export function setMourner(w: Unit, pack: PackState, on: boolean): void {
  if (w.mourner === on) return;
  const k = on ? pack.spec.mourner.hp : 1 / pack.spec.mourner.hp;
  w.mourner = on;
  w.maxHp *= k;
  w.hp *= k;
  w.radius = pack.spec.radius * (on ? pack.spec.mourner.radius : 1);
}

// The body's strike and the summoner's own shares, as they stand now.
export function refreshBody(owner: Unit, pack: PackState, w: Unit): void {
  const spec = pack.spec;
  w.team = owner.team;
  w.dmgScale = owner.dmgScale;
  const crowd = Math.min(spec.crowd.cap, spec.crowd.each * Math.max(0, pack.around - 1));
  const ad =
    (spec.strike.base + spec.strike.apRatio * owner.stats.ap) *
    (w.mourner ? spec.mourner.strike : 1) *
    (1 + crowd);
  w.stats.ad = ad;
  const maxHp = bodyHp(owner, pack) * (w.mourner ? spec.mourner.hp : 1);
  if (maxHp !== w.maxHp) {
    w.hp *= maxHp / w.maxHp;
    w.maxHp = maxHp;
  }
}

// One body more for `owner` at `at`. Returns the body that rose or grew,
// null when the rise was lost.
export function rise(ctx: CombatCtx, owner: Unit, at: Vec2): Unit | null {
  const pack = owner.pack;
  if (!pack) return null;
  const spec = pack.spec;
  const mine = wightsOf(ctx, owner.id);
  if (mine.length >= spec.cap || standingOnMap(ctx) >= spec.mapCap) {
    // Into the oldest plain body: insertion order is birth order.
    const into = mine.find((w) => !w.wight!.fused);
    if (!into) return null;
    into.wight!.fused = true;
    setMourner(into, pack, true);
    into.hp = Math.min(into.maxHp, into.hp + bodyHp(owner, pack));
    refreshBody(owner, pack, into);
    return into;
  }
  // Struck ground that is wall or water: the nearest open ground.
  const pos = landingOn(ctx.ground, at) ?? owner.pos;
  const id = ctx.allocId();
  const w = createWight(id, owner, copy(pos), spec, ctx.time);
  w.hp = bodyHp(owner, pack);
  w.maxHp = w.hp;
  if (pack.barrow && pack.barrow.until > ctx.time) setMourner(w, pack, true);
  refreshBody(owner, pack, w);
  ctx.units.set(id, w);
  return w;
}
