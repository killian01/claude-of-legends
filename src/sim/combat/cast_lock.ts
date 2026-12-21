// A unit has room for one windup and one traveling dash. A second paid
// cast of the same kind would replace the first before its payoff. Check
// human input before dispatch and recording. Existing replays still run
// the exact commands they recorded. A deliberate return recast is exempt.
import { effectiveRank } from '../stats';
import type { AbilityKey } from '../types';
import type { Unit } from '../unit';
import { specForRank } from './casting';

export function castSlot(u: Readonly<Unit>, key: AbilityKey, time: number) {
  const armed = u.recastArmed;
  if (armed?.key === key && armed.until > time) return null;
  const def = u.champion?.abilities[key];
  if (!def?.spec) return null;
  if (def.windup && def.windup > 0) return 'windup';
  const spec = specForRank(def, effectiveRank(u, key));
  return spec.kind === 'dash' && (spec.speed ?? 0) > 0 ? 'dash' : null;
}

export function occupiedUntil(u: Readonly<Unit>, key: AbilityKey, time: number, dashEnd = 0) {
  const slot = castSlot(u, key, time);
  if (slot === 'windup' && u.pendingSpell) {
    // At resolveAt the clock may have advanced but the tick has yet to run.
    return Math.max(time + 1e-6, u.pendingSpell.resolveAt);
  }
  if (slot === 'dash') {
    const dash = u.activeDash;
    return dash ? time + Math.max(1e-6, dash.remaining / dash.speed) : dashEnd;
  }
  return 0;
}
