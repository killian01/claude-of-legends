// Where the rest of the sim meets a pack (ADR 0038): whose a body's blow is,
// what it does when it lands, what a fall near the summoner owes the next
// knock, and the crumbling.

import { addStatus } from '../combat/status';
import { copy, dirTo, dist } from '../geo';
import type { CombatCtx } from '../sim_context';
import { createWight, type Unit } from '../unit';
import { refreshBody, setMourner, wightsOf } from './rise';

// The summoner a summoned body belongs to, while it is still in the match.
export function summonerOf(ctx: CombatCtx, u: Unit | undefined): Unit | null {
  if (!u || u.ownerId === 0) return null;
  return ctx.units.get(u.ownerId) ?? null;
}

// A blow dealt or taken by one of the dead keeps its summoner in the fight.
export function noteFight(ctx: CombatCtx, source: Unit | undefined, target: Unit): void {
  const mine = summonerOf(ctx, source)?.pack;
  if (mine) mine.foughtAt = ctx.time;
  const theirs = summonerOf(ctx, target)?.pack;
  if (theirs) theirs.foughtAt = ctx.time;
}

// What one strike of a body deals to this target: a share of it to a
// structure.
export function bodyStrike(ctx: CombatCtx, body: Unit, target: Unit): number {
  const pack = summonerOf(ctx, body)?.pack;
  const structure = target.kind === 'tower' || target.kind === 'sanctum';
  return body.stats.ad * (structure && pack ? pack.spec.structureShare : 1);
}

export function crumble(ctx: CombatCtx, body: Unit): void {
  if (body.dead || ctx.dead.has(body.id)) return;
  body.hp = 0;
  ctx.dead.add(body.id);
  ctx.killers.set(body.id, 0);
  ctx.events.push({ type: 'death', unitId: body.id, killerId: 0 });
}

export function crumblePack(ctx: CombatCtx, ownerId: number): void {
  for (const w of wightsOf(ctx, ownerId)) crumble(ctx, w);
}

// After a body's strike landed: the open barrow's strikes slow, and a body
// that only got up to strike once goes down.
export function bodyStruck(ctx: CombatCtx, body: Unit, target: Unit): void {
  body.facing = dirTo(body.pos, target.pos) ?? body.facing;
  const barrow = summonerOf(ctx, body)?.pack?.barrow;
  if (barrow && barrow.until > ctx.time && barrow.slowPct > 0 && !ctx.dead.has(target.id)) {
    addStatus(target, { kind: 'slow', until: ctx.time + barrow.slowS, pct: barrow.slowPct });
  }
  if (body.wight!.returnUntil !== null) crumble(ctx, body);
}

// A tower's shot takes a share of a body's health, whatever its own numbers.
export function towerShare(ctx: CombatCtx, body: Unit): number {
  const tower = summonerOf(ctx, body)?.pack?.spec.tower;
  if (!tower) return 1;
  return body.mourner ? tower.mourner : tower.plain;
}

// The one body more a tower's shot also reaches: the nearest of the same
// pack's standing beside the one it hit.
export function towerSplash(ctx: CombatCtx, body: Unit): Unit | null {
  const reach = summonerOf(ctx, body)?.pack?.spec.tower.splash;
  if (reach === undefined) return null;
  let best: Unit | null = null;
  let bestD = reach;
  for (const w of wightsOf(ctx, body.ownerId)) {
    if (w.id === body.id) continue;
    const d = dist(w.pos, body.pos);
    if (d <= bestD) {
      bestD = d;
      best = w;
    }
  }
  return best;
}

// Every fall in the match, as the sim buries it. A unit that is nobody's
// dead, fallen near a summoner, owes its next knock a rise (a champion
// several). A body struck down under an open barrow that brings its dead
// back gets up once more where it fell.
export function noteFallen(ctx: CombatCtx, fallen: Unit, killerId: number): void {
  if (fallen.kind === 'wight') {
    getUpAgain(ctx, fallen, killerId);
    return;
  }
  if (fallen.kind === 'post' || fallen.kind === 'gate') return;
  for (const u of ctx.units.values()) {
    const pack = u.pack;
    if (!pack || u.dead || u.id === fallen.id || ctx.dead.has(u.id)) continue;
    const fed = pack.spec.fed;
    if (dist(u.pos, fallen.pos) > fed.radius) continue;
    const owed = pack.owed + (fallen.kind === 'champion' ? fed.champion : fed.unit);
    pack.owed = Math.min(pack.spec.cap, owed);
  }
}

function getUpAgain(ctx: CombatCtx, fallen: Unit, killerId: number): void {
  // Crumbling on its own is not being struck down.
  if (killerId === 0 || fallen.wight!.returnUntil !== null) return;
  const owner = summonerOf(ctx, fallen);
  const pack = owner?.pack;
  if (!owner || !pack || owner.dead) return;
  const barrow = pack.barrow;
  if (!barrow || barrow.until <= ctx.time || barrow.returnS <= 0) return;
  const id = ctx.allocId();
  const w = createWight(id, owner, copy(fallen.pos), pack.spec, ctx.time);
  setMourner(w, pack, true);
  refreshBody(owner, pack, w);
  w.hp = w.maxHp;
  w.wight!.returnUntil = ctx.time + pack.spec.riseS + barrow.returnS;
  w.attackReadyAt = ctx.time + pack.spec.riseS;
  ctx.units.set(id, w);
}
