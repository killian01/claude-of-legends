// What Sabran's keys do to the ground and the dead (docs/design/sabran.md):
// Wake the Village's crack, Marked for Earth's mark, Hollow Step and Open
// the Barrow. The casts themselves go through combat/casting.ts.

import { clampToRange } from '../combat/aim';
import { addStatus } from '../combat/status';
import { copy, dist, lerp, offset, rotate } from '../geo';
import type { CombatCtx } from '../sim_context';
import type { Vec2 } from '../types';
import type { Unit } from '../unit';
import { crumble, summonerOf } from './hooks';
import { rise, setMourner, wightsOf } from './rise';
import { drawScar } from './scar';
import { headingOf } from './steer';

// How long the struck ground of a spell stays drawn.
const SCAR_S = 1.2;

// Wake the Village: the ground cracks from the staff to the aim and the
// dead climb out along it, the last at the aim.
export function crack(
  ctx: CombatCtx,
  caster: Unit,
  aim: Vec2,
  range: number,
  count: number,
  vfx: string,
): void {
  const end = clampToRange(caster.pos, aim, range);
  for (let i = 1; i <= count; i++) {
    const at = lerp(caster.pos, end, i / count);
    rise(ctx, caster, at);
    drawScar(ctx, caster, at, 0.7, SCAR_S, vfx);
  }
}

// Where Hollow Step climbs out: the farthest of the caster's dead within
// reach, null with none (the cast is then refused, unpaid).
export function farthestBody(ctx: CombatCtx, caster: Unit, range: number): Unit | null {
  let best: Unit | null = null;
  let bestD = -1;
  for (const w of wightsOf(ctx, caster.id)) {
    const d = dist(w.pos, caster.pos);
    if (d <= range && d > bestD) {
      best = w;
      bestD = d;
    }
  }
  return best;
}

// Hollow Step: down into the earth, up where the farthest body stood, which
// goes into the hole.
export function hollowStep(ctx: CombatCtx, caster: Unit, range: number, vfx: string): boolean {
  const body = farthestBody(ctx, caster, range);
  if (!body) return false;
  drawScar(ctx, caster, caster.pos, 0.9, SCAR_S, vfx);
  caster.pos = copy(body.pos);
  caster.path = [];
  caster.activeDash = null;
  caster.attackTargetId = null;
  drawScar(ctx, caster, caster.pos, 0.9, SCAR_S, vfx);
  crumble(ctx, body);
  return true;
}

export interface BarrowSpec {
  radius: number;
  count: number;
  duration: number;
  slowPct: number;
  slowS: number;
  returnS: number;
}

// Open the Barrow: every body is a Mourner while it lasts, and a ring of
// new ones climbs out around the caster.
export function openBarrow(ctx: CombatCtx, caster: Unit, spec: BarrowSpec, vfx: string): void {
  const pack = caster.pack;
  if (!pack) return;
  pack.barrow = {
    until: ctx.time + spec.duration,
    slowPct: spec.slowPct,
    slowS: spec.slowS,
    returnS: spec.returnS,
  };
  for (const w of wightsOf(ctx, caster.id)) setMourner(w, pack, true);
  const ahead = headingOf(caster, pack);
  for (let i = 0; i < spec.count; i++) {
    const dir = rotate(ahead, (i / spec.count) * 2 * Math.PI, caster.pos);
    rise(ctx, caster, offset(caster.pos, dir, spec.radius));
  }
  drawScar(ctx, caster, caster.pos, spec.radius, SCAR_S, vfx);
}

// Marked for Earth: the source's dead all go for this one, faster.
export function markPrey(
  ctx: CombatCtx,
  sourceId: number,
  target: Unit,
  msPct: number,
  duration: number,
): void {
  const source = ctx.units.get(sourceId);
  const pack = (source?.pack ? source : summonerOf(ctx, source))?.pack;
  if (!pack) return;
  const until = ctx.time + duration;
  pack.mark = { targetId: target.id, until, msPct };
  // One mark to a victim: a new one renews it.
  target.statuses = target.statuses.filter((s) => s.kind !== 'hunted');
  addStatus(target, { kind: 'hunted', until });
}
