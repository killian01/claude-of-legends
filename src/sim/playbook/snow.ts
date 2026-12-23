// The Snowfall for a bot (docs/design/snowfall.md): it steps aside for a
// full drift near its way, as a person does, when nothing presses on it; the
// throw is the sim's own, at the enemy champion its fight attacks. A reflex
// of the engine rather than a play, so every playbook has it, an account's
// own bot included.

import type { Action } from '../policy';
import { dist, type SlotContext } from './micro';

export const SNOW_DETOUR_M = 7;
// An enemy champion this close is fought, not walked away from.
export const SNOW_CLEAR_M = 8;
export const SNOW_HP_MIN = 0.7;
const BUSY_KINDS: ReadonlySet<string> = new Set(['camp', 'creature', 'warden', 'tower', 'sanctum']);

export function takeSnow(ctx: SlotContext): Action | null {
  const { s, obs } = ctx;
  const snow = obs.snow;
  if (!snow || snow.held || s.recalling || s.hpFrac < SNOW_HP_MIN) return null;
  // An order from its team comes first, and so does whoever stands in a
  // tower's reach or beside a body it may be bringing down.
  if (s.coachOrder || ctx.inTowerReach(s.x, s.z)) return null;
  if (ctx.enemies.some((e) => BUSY_KINDS.has(e.kind) && dist(s.x, s.z, e) <= SNOW_CLEAR_M))
    return null;
  // A swing under way lands first.
  if ((s.attackSwingUntil ?? 0) > obs.time) return null;
  if (ctx.enemyChampions.some((e) => dist(s.x, s.z, e) <= SNOW_CLEAR_M)) return null;
  let best: { x: number; z: number } | null = null;
  let near = SNOW_DETOUR_M;
  for (const d of snow.drifts) {
    if (!d.full || ctx.inTowerReach(d.x, d.z)) continue;
    const away = dist(s.x, s.z, d);
    if (away < near) {
      near = away;
      best = d;
    }
  }
  return best ? { kind: 'move', x: best.x, z: best.z } : null;
}
