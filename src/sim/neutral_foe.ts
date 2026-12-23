// Whom a neutral body (a camp, a ring's creature, the Warden) turns on:
// the nearest champion in range, and only with none there the nearest of
// the dead some champion raised, so a pack cannot take one down unanswered.

import { dist } from './geo';
import type { CombatCtx } from './sim_context';
import { hostile, type Unit } from './unit';

export function nearestNeutralFoe(ctx: CombatCtx, from: Unit, range: number): Unit | null {
  let best: Unit | null = null;
  let bestD = Number.POSITIVE_INFINITY;
  let body: Unit | null = null;
  let bodyD = Number.POSITIVE_INFINITY;
  for (const u of ctx.units.values()) {
    if (u.kind !== 'champion' && u.kind !== 'wight') continue;
    if (u.dead || ctx.dead.has(u.id) || !hostile(from, u)) continue;
    const d = dist(u.pos, from.pos);
    if (d > range) continue;
    if (u.kind === 'champion') {
      if (d < bestD) {
        bestD = d;
        best = u;
      }
    } else if (d < bodyD) {
      bodyD = d;
      body = u;
    }
  }
  return best ?? body;
}
