// Timed statuses on units and the pure helpers that read them. Expiry is
// driven by sim time, never wall-clock. Everything here is generic; champion
// passives compose these helpers through the hooks in passive_types.ts.

import { favorBonus, outOfCombat } from '../favors';
import { marchShare } from '../opening_march';
import type { CombatCtx } from '../sim_context';
import type { DamageType } from '../types';
import type { Unit } from '../unit';
import type { EffectSpec, Power } from './effects';

export type Status =
  | { kind: 'slow'; until: number; pct: number }
  // A cosmetic variant of the root. It expires or clears with the status.
  | { kind: 'root'; until: number; chains?: true }
  | { kind: 'recall'; until: number }
  // A Sapdraught being drunk (draught.ts): `left` is the health still to
  // give, at `perSecond`.
  | { kind: 'draught'; until: number; perSecond: number; left: number }
  | { kind: 'stun'; until: number }
  // Knocked into the air: acts like a stun and renders as a lift.
  | { kind: 'airborne'; until: number }
  // Cannot be damaged or targeted (Fenn's Shadow Flurry).
  | { kind: 'untargetable'; until: number }
  | { kind: 'taunt'; until: number; sourceId: number }
  | { kind: 'stealth'; until: number }
  | { kind: 'blind'; until: number; factor: number }
  // The holder's basic attacks miss while it lasts (CONTEXT.md: Fumble):
  // the swing is spent and nothing lands. Its spells still do.
  | { kind: 'fumble'; until: number }
  // A snowball in hand (snowfall.ts), thrown at the next enemy champion the
  // holder attacks.
  | { kind: 'snowball'; until: number }
  // A dome that walks with the holder and stops the shots that come from
  // outside it (stillward.ts, CONTEXT.md: Stillward).
  | { kind: 'stillward'; until: number }
  // burst: a detonation payload fired when the shield breaks or expires
  // (combat/shield_burst.ts); plain shields carry none.
  | {
      kind: 'shield';
      cinder?: 'ready' | 'hit';
      until: number;
      remaining: number;
      burst?: {
        radius: number;
        onBreak: readonly EffectSpec[];
        onExpire: readonly EffectSpec[];
        sourceId: number;
        power: Power;
      };
    }
  // The holder's next auto attack carries `bonus` riders (and optionally a
  // splash around the victim); consumed by the strike that spends it. With
  // `hits` above one it arms that many strikes inside its window, each
  // spending one (Nisk's Bittertip arms every attack for a few seconds).
  | {
      kind: 'empower';
      until: number;
      bonus: readonly EffectSpec[];
      splashRadius: number;
      splash: readonly EffectSpec[];
      scale: number;
      hits: number;
    }
  // Marks are keyed per SOURCE: two casters stacking marks on one target
  // build separate pools, so their trigger thresholds never cross.
  | { kind: 'mark'; until: number; stacks: number; sourceId: number }
  // The holder is Ostrand's Sworn (sworn.ts): one per source, renewed by
  // the source's hits.
  | { kind: 'sworn'; until: number; sourceId: number }
  // Sabran's Marked for Earth, as it is seen on its victim: the hunting
  // itself is the pack's (sim/wights/state.ts mark).
  | { kind: 'hunted'; until: number }
  | {
      kind: 'dot';
      until: number;
      perSecond: number;
      sourceId: number;
      dtype: DamageType;
      // The Wrath's burn (combat/damage.ts): one per target, refreshed.
      // A 'refresh' dot is one per source on a target: a new one renews it
      // instead of stacking beside it (effects.ts, the dot's refresh).
      tag?: 'wrath' | 'refresh';
    }
  | { kind: 'grievous'; until: number; factor: number }
  | {
      kind: 'buff';
      until: number;
      msPct: number;
      asPct: number;
      armor: number;
      mr: number;
      // Whose buff it is, when its source sets it in place each read rather
      // than stacking copies (an item passive's Fray); absent otherwise.
      tag?: string;
    };

export function expireStatuses(u: Unit, time: number): void {
  if (u.statuses.length === 0) return;
  u.statuses = u.statuses.filter((s) => s.until > time);
}

export function addStatus(u: Unit, s: Status): void {
  u.statuses.push(s);
}

// Extends an identical buff instead of stacking a second copy; used by
// repeating passives (auras, on-hit speed) whose re-application every few
// ticks must not sum with itself.
export function refreshBuff(
  u: Unit,
  time: number,
  duration: number,
  stats: { msPct?: number; asPct?: number; armor?: number; mr?: number },
): void {
  const msPct = stats.msPct ?? 0;
  const asPct = stats.asPct ?? 0;
  const armor = stats.armor ?? 0;
  const mr = stats.mr ?? 0;
  for (const s of u.statuses) {
    if (
      s.kind === 'buff' &&
      s.tag === undefined &&
      s.msPct === msPct &&
      s.asPct === asPct &&
      s.armor === armor &&
      s.mr === mr
    ) {
      s.until = Math.max(s.until, time + duration);
      return;
    }
  }
  u.statuses.push({ kind: 'buff', until: time + duration, msPct, asPct, armor, mr });
}

function has(u: Unit, kind: Status['kind'], time: number): boolean {
  return u.statuses.some((s) => s.kind === kind && s.until > time);
}

export function isRooted(u: Unit, time: number): boolean {
  return has(u, 'root', time) || isStunned(u, time);
}

export function isStunned(u: Unit, time: number): boolean {
  return has(u, 'stun', time) || has(u, 'airborne', time);
}

export function isAirborne(u: Unit, time: number): boolean {
  return has(u, 'airborne', time);
}

export function isUntargetable(u: Unit, time: number): boolean {
  return has(u, 'untargetable', time);
}

export function isStealthed(u: Unit, time: number): boolean {
  return has(u, 'stealth', time);
}

export function isFumbled(u: Unit, time: number): boolean {
  return has(u, 'fumble', time);
}

// Whether any Ostrand has sworn this unit (sworn.ts reads whose).
export function isSworn(u: Unit, time: number): boolean {
  return has(u, 'sworn', time);
}

export function breakStealth(u: Unit): void {
  u.statuses = u.statuses.filter((s) => s.kind !== 'stealth');
}

export function tauntSourceId(u: Unit, time: number): number | null {
  for (const s of u.statuses) {
    if (s.kind === 'taunt' && s.until > time) return s.sourceId;
  }
  return null;
}

// The strongest live slow, cut by the team's Swiftness (slow resistance).
export function slowPct(u: Unit, time: number): number {
  let strongest = 0;
  for (const s of u.statuses) {
    if (s.kind === 'slow' && s.until > time && s.pct > strongest) strongest = s.pct;
  }
  return strongest * (1 - favorBonus(u.favors, 'swiftness'));
}

function buffSum(
  u: Unit,
  time: number,
  pick: (b: { msPct: number; asPct: number; armor: number; mr: number }) => number,
): number {
  let sum = 0;
  for (const s of u.statuses) {
    if (s.kind === 'buff' && s.until > time) sum += pick(s);
  }
  return sum;
}

export function moveSpeedBonusPct(u: Unit, time: number): number {
  return buffSum(u, time, (b) => b.msPct);
}

export function attackSpeedBonusPct(u: Unit, time: number): number {
  return buffSum(u, time, (b) => b.asPct);
}

export function armorBonus(u: Unit, time: number): number {
  return buffSum(u, time, (b) => b.armor);
}

export function mrBonus(u: Unit, time: number): number {
  return buffSum(u, time, (b) => b.mr);
}

export function effectiveMoveSpeed(u: Unit, time: number): number {
  if (isRooted(u, time)) return 0;
  return unrootedMoveSpeed(u, time);
}

// The speed the unit walks at once nothing holds it in place: slows,
// haste and favors, never a root or a stun. What the own champion's
// prediction walks at (src/net/self_predict.ts), which waits out the
// root itself.
export function unrootedMoveSpeed(u: Unit, time: number): number {
  // Swiftness: the team's favor speeds a champion up between fights only,
  // and so does a mode's own out of combat share (Unit.outOfCombatBonus,
  // zero outside the battle royale: adding it leaves the sum as it was).
  const swift = outOfCombat(u, time) ? favorBonus(u.favors, 'swiftness') + u.outOfCombatBonus : 0;
  // Added last, so a unit without a march sums to the same bits as ever.
  const share = 1 + moveSpeedBonusPct(u, time) + swift + marchShare(u, time);
  return u.moveSpeed * (1 - slowPct(u, time)) * share;
}

// Sight multiplier from blinds: the strongest (smallest factor) wins.
export function sightFactor(u: Unit, time: number): number {
  let factor = 1;
  for (const s of u.statuses) {
    if (s.kind === 'blind' && s.until > time && s.factor < factor) factor = s.factor;
  }
  return factor;
}

// Healing multiplier from grievous wounds: the strongest reduction wins.
export function healFactor(u: Unit, time: number): number {
  let strongest = 0;
  for (const s of u.statuses) {
    if (s.kind === 'grievous' && s.until > time && s.factor > strongest) strongest = s.factor;
  }
  return 1 - strongest;
}

// Consumes shields oldest-first and returns the damage left after absorption.
// A drained shield with a burst payload survives the prune: the shield burst
// step fires and removes it on the same tick.
export function absorbWithShields(
  u: Unit,
  amount: number,
  time: number,
  events?: CombatCtx['events'],
): number {
  let left = amount;
  for (const s of u.statuses) {
    if (left <= 0) break;
    if (s.kind !== 'shield' || s.until <= time || s.remaining <= 0) continue;
    const absorbed = Math.min(s.remaining, left);
    // Confirm only this shield's first absorption, even when it breaks
    // between snapshots. No attacker or hidden position is exposed.
    if (s.cinder === 'ready') {
      s.cinder = 'hit';
      events?.push({ type: 'contact', unitId: u.id, targetId: u.id, cue: 'guard' });
    }
    s.remaining -= absorbed;
    left -= absorbed;
  }
  if (left !== amount) {
    u.statuses = u.statuses.filter(
      (s) => s.kind !== 'shield' || s.remaining > 0 || s.burst !== undefined,
    );
  }
  return left;
}

// Spends one strike of the first live empowered-attack status and returns
// it; the caller (the auto-attack strike) applies its riders. The status
// leaves with its last strike.
export function consumeEmpower(u: Unit, time: number): Extract<Status, { kind: 'empower' }> | null {
  for (let i = 0; i < u.statuses.length; i++) {
    const s = u.statuses[i]!;
    if (s.kind === 'empower' && s.until > time) {
      if (s.hits > 1) s.hits -= 1;
      else u.statuses.splice(i, 1);
      return s;
    }
  }
  return null;
}

// Adds one mark stack from this source (refreshing expiry) and reports the
// new stack count of THAT source's pool.
export function addMarkStack(u: Unit, duration: number, time: number, sourceId: number): number {
  const existing = u.statuses.find(
    (s) => s.kind === 'mark' && s.sourceId === sourceId && s.until > time,
  );
  if (existing && existing.kind === 'mark') {
    existing.stacks += 1;
    existing.until = time + duration;
    return existing.stacks;
  }
  u.statuses.push({ kind: 'mark', until: time + duration, stacks: 1, sourceId });
  return 1;
}

export function clearMarks(u: Unit, sourceId: number): void {
  u.statuses = u.statuses.filter((s) => !(s.kind === 'mark' && s.sourceId === sourceId));
}

export function isRecalling(u: Unit, time: number): boolean {
  return u.statuses.some((s) => s.kind === 'recall' && s.until > time);
}

// Any damage or any accepted order cancels a recall channel.
export function cancelRecall(u: Unit): void {
  u.statuses = u.statuses.filter((s) => s.kind !== 'recall');
}
