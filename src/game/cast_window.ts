// A tap in the last three ticks before a spell is available belongs to
// that spell. Keep the release point, never the moving cursor. Abort on
// a late packet or a new lock instead of firing after a stall.
import { clampToRange } from '../sim/combat/aim';
import { allyDashTarget } from '../sim/combat/ally_dash';
import { occupiedUntil } from '../sim/combat/cast_lock';
import type { AbilityDef } from '../sim/combat/casting';
import { DECISION_RATE_PER_S } from '../sim/decision_budget';
import { copy } from '../sim/geo';
import { effectiveRank } from '../sim/stats';
import type { AbilityKey, Vec2 } from '../sim/types';
import type { Unit } from '../sim/unit';
import type { IWorld } from '../world_api';

export const BUFFER_S = 0.15;
const STALE_MS = 260;
export type PendingCast =
  | { kind: 'walk'; key: AbilityKey; aim: Vec2 }
  | { kind: 'buffer'; key: AbilityKey; aim: Vec2; expires: number; ready: number };

// Roots only stop mobility. A second windup would replace the first
// before it lands. Instant casts may still be woven into a windup.
export function castWait(
  u: Readonly<Unit>,
  def: AbilityDef,
  key: AbilityKey,
  time: number,
  recast: boolean,
  dashEnd = 0,
): { ready: number; reason: string } {
  let ready = recast ? time : Math.max(time, u.cooldowns[key] ?? 0);
  let reason = 'Cooldown';
  const store = u.charges[key];
  if (!recast && def.charges && store?.count === 0 && (ready === time || store.nextAt >= ready)) {
    ready = Math.max(time + 1e-6, store.nextAt);
    reason = 'Recharging';
  }
  const busy = recast ? 0 : occupiedUntil(u, key, time, dashEnd);
  if (busy > time && busy >= ready) {
    ready = busy;
    reason = def.windup ? 'Casting' : 'Dashing';
  }
  // Read only. The mirror spends on confirmation, never on a press.
  const tokens = u.decisionTokens + Math.max(0, time - u.decisionRefillAt) * DECISION_RATE_PER_S;
  if (tokens < 1) {
    const next = time + Math.max(1e-6, (1 - tokens) / DECISION_RATE_PER_S);
    if (next > ready) {
      ready = next;
      reason = 'Casting too fast';
    }
  }
  for (const s of u.statuses) {
    if (s.until <= ready) continue;
    const moves = def.spec.kind === 'dash' || def.spec.kind === 'hollow';
    if (s.kind === 'root' && (recast || moves)) reason = 'Rooted';
    else if (s.kind === 'airborne') reason = 'Airborne';
    else if (s.kind === 'stun') reason = 'Stunned';
    else continue;
    ready = s.until;
  }
  return { ready, reason };
}

export function bufferCast(
  key: AbilityKey,
  aim: Vec2,
  time: number,
  ready: number,
  now: number,
): PendingCast | null {
  if (ready <= time || ready - time > BUFFER_S + 1e-6) return null;
  return { kind: 'buffer', key, aim: copy(aim), ready, expires: now + STALE_MS };
}

export function bufferedStep(
  p: Extract<PendingCast, { kind: 'buffer' }>,
  time: number,
  now: number,
  available: number,
) {
  if (now > p.expires || time > p.ready + BUFFER_S) return 'cancel';
  if (available > p.ready + BUFFER_S) return 'cancel';
  return time >= available ? 'fire' : 'wait';
}

// Only suggest a usable follow-up. Hunter's Step is redundant if the
// next attack will already be a double shot.
export function canFollow(u: Readonly<Unit>, key: 'Q' | 'W' | 'E', time: number): boolean {
  const def = u.champion?.abilities[key];
  if (!def || u.dead || effectiveRank(u, key) <= 0 || u.mana < def.manaCost) return false;
  if (key === 'W' && u.championId === 'ashvyn' && u.passiveStacks >= 2) return false;
  return castWait(u, def, key, time, false).ready <= time;
}

// Dain's rescue leap only works on allied champions. The mirror has
// no death queue; the sim still settles a death between here and arrival.
export function missingAlly(
  world: Pick<IWorld, 'units'>,
  caster: Readonly<Unit>,
  def: AbilityDef,
  aim: Vec2,
) {
  const spec = def.spec;
  if (spec.kind !== 'dash' || !spec.toAlly) return false;
  return !allyDashTarget(
    world,
    caster,
    clampToRange(caster.pos, aim, def.castRange),
    spec.range,
    spec.toAlly.searchRadius,
  );
}
