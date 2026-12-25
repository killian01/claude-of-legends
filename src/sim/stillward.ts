// The Stillward's rule (CONTEXT.md; docs/design/stillward.md): for two seconds
// a dome walks with its holder, and a shot of an enemy champion or minion
// that comes from outside stops at its edge, a spell's bolt and a ranged
// attack alike, whoever inside it was for. A shooter standing inside shoots
// freely: the way past it is to step in. Towers, creatures and camps shoot
// through it, and so does everything that is no shot (a zone, a cone, a
// burst, a blade).

import { STILLWARD_RADIUS, STILLWARD_SECONDS } from './content/stillward';
import { offset, segmentDist, within } from './geo';
import type { Projectile } from './projectiles';
import type { CombatCtx } from './sim_context';
import { DT, type Vec2 } from './types';
import type { Unit } from './unit';

export function hasStillward(u: Readonly<Unit>, time: number): boolean {
  return !u.dead && u.statuses.some((s) => s.kind === 'stillward' && s.until > time);
}

// Who holds one now, gathered once a tick: on nearly every tick, nobody.
export function stillwardHolders(ctx: CombatCtx): Unit[] {
  const holders: Unit[] = [];
  for (const u of ctx.units.values()) {
    if (u.kind === 'champion' && !ctx.dead.has(u.id) && hasStillward(u, ctx.time)) holders.push(u);
  }
  return holders;
}

// Whether a unit stands under a dome this shot was not let into.
export function shielded(
  ctx: CombatCtx,
  holders: readonly Unit[],
  p: Readonly<Projectile>,
  u: Readonly<Unit>,
): boolean {
  if (!stoppable(p)) return false;
  return holders.some(
    (h) => against(ctx, h, p) && !p.under?.includes(h.id) && within(u.pos, h.pos, STILLWARD_RADIUS),
  );
}

// A tower's shot, a creature's and a camp's go through.
const stoppable = (p: Readonly<Projectile>): boolean => p.by === 'champion' || p.by === 'minion';

const against = (ctx: CombatCtx, h: Readonly<Unit>, p: Readonly<Projectile>): boolean =>
  h.team !== p.team && !h.dead && !ctx.dead.has(h.id);

// How far along its step (`step` meters from its place, along `dir`) a dome
// stops this shot, null when none does. A shot is checked once a dome, as it
// meets it: let through when its shooter stands inside, or when it was
// already past the edge as the dome went up, and then for good.
export function stopsAt(
  ctx: CombatCtx,
  holders: readonly Unit[],
  p: Projectile,
  dir: Vec2,
  step: number,
): number | null {
  if (holders.length === 0) return null;
  if (!stoppable(p)) return null;
  // Gone for a minion that died with its shot in the air: it stands nowhere.
  const source = ctx.units.get(p.sourceId);
  const to = offset(p.pos, dir, step);
  let first: number | null = null;
  for (const h of holders) {
    if (!against(ctx, h, p) || p.under?.includes(h.id)) continue;
    const near = segmentDist(h.pos, p.pos, to);
    if (near.d > STILLWARD_RADIUS) continue;
    const past = within(p.pos, h.pos, STILLWARD_RADIUS);
    const inside =
      source !== undefined && !source.dead && within(source.pos, h.pos, STILLWARD_RADIUS);
    if (inside || (past && justRaised(h, ctx.time))) {
      p.under = [...(p.under ?? []), h.id];
      continue;
    }
    // The edge, between here and the nearest point to the holder.
    let [out, reached] = [0, near.t * step];
    if (past) reached = 0;
    for (let i = 0; i < 10; i++) {
      const mid = (out + reached) / 2;
      if (within(offset(p.pos, dir, mid), h.pos, STILLWARD_RADIUS)) reached = mid;
      else out = mid;
    }
    if (first === null || reached < first) first = reached;
  }
  return first;
}

function justRaised(h: Readonly<Unit>, time: number): boolean {
  return h.statuses.some(
    (s) => s.kind === 'stillward' && s.until - STILLWARD_SECONDS >= time - 1.5 * DT,
  );
}
