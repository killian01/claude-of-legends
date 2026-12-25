// The one damage pipeline: mitigation by armor or magic resist (less the
// attacker's penetration), shield absorption, hp loss, and death detection
// with champion kill credit. Nothing else subtracts hp.

// How long a champion's damage keeps kill credit over an executing minion.
export const KILL_CREDIT_WINDOW_S = 10;

import { WRATH_BURN_PCT, WRATH_BURN_S, WRATH_EXECUTE_FRAC } from '../content/rings';
import { gateGuard } from '../gate';
import { oathfieldGuard } from '../oathfield';
import type { DamageVia } from '../passive_types';
import { applyItemDamageModifiers, passiveOf, runGraftDamaged } from '../passives';
import type { CombatCtx } from '../sim_context';
import { isInvulnerable } from '../structure_rules';
import type { DamageType } from '../types';
import type { Unit } from '../unit';
import { noteFight, summonerOf } from '../wights/hooks';
import { type Contact, contact, duelTarget } from './contact';
import { absorbWithShields, armorBonus, cancelRecall, isUntargetable, mrBonus } from './status';

// Buff-granted armor/mr counts; expired statuses are pruned at tick start so
// no time parameter is needed here. Percent penetration shreds the resist
// first, then flat pen subtracts; a resist never drops below zero.
export function mitigationMultiplier(
  target: Unit,
  dtype: DamageType,
  penFlat = 0,
  penPct = 0,
): number {
  if (dtype === 'physical') {
    const armor = target.stats.armor + armorBonus(target, 0);
    return 100 / (100 + Math.max(0, armor * (1 - penPct) - penFlat));
  }
  if (dtype === 'magic') {
    const mr = target.stats.mr + mrBonus(target, 0);
    return 100 / (100 + Math.max(0, mr * (1 - penPct) - penFlat));
  }
  return 1;
}

export function dealDamage(
  ctx: CombatCtx,
  sourceId: number,
  target: Unit,
  amount: number,
  dtype: DamageType,
  via: DamageVia = 'other',
  // Straight to health, every shield passed by: the Dusk's burn in a
  // Thornfray's bout (royale/mode.ts stepDusk), nothing else.
  pastShields = false,
  fromQ = false,
  onDamage?: Contact,
): void {
  if (ctx.dead.has(target.id) || target.dead) return;
  // Untargetable units (Fenn's Shadow Flurry) take nothing from anyone.
  if (isUntargetable(target, ctx.time)) return;
  if ((target.kind === 'tower' || target.kind === 'sanctum') && isInvulnerable(ctx.units, target)) {
    return;
  }
  // Source passive damage modifiers: the champion's (Opportunist,
  // Deadstill, Heat...), then the item passives' (Deathmark...).
  const source = ctx.units.get(sourceId);
  if (source) {
    const passive = passiveOf(source);
    if (passive?.modifyDamage) {
      amount = passive.modifyDamage(ctx, source, target, amount, dtype, via);
    }
    amount = applyItemDamageModifiers(ctx, source, target, amount, dtype, via);
    // The Warden's Boon: a team-wide damage amplifier (neutral units have
    // no team buffs by definition).
    if (!source.neutral) {
      amount *= ctx.teamBuffs.damageMultiplier(source.team, ctx.time);
    }
    // The planet's tuning (content/royale_tuning.ts): a champion's damage
    // to champions, scaled per champion on the Wanderseed; 1 everywhere
    // else, where x * 1 is the number it always was.
    if ((source.kind === 'champion' || source.kind === 'wight') && target.kind === 'champion') {
      amount *= source.dmgScale;
    }
    // The Oathfield's guard (oathfield.ts): its raiser, inside, takes less
    // from champions outside.
    amount *= oathfieldGuard(ctx.walls, source, target);
    // A gate in hand (gate.ts): less from the front.
    amount *= gateGuard(source, target);
  }
  const penFlat =
    source === undefined ? 0 : dtype === 'physical' ? source.stats.armorPen : source.stats.mrPen;
  const penPct =
    source === undefined
      ? 0
      : dtype === 'physical'
        ? source.stats.armorPenPct
        : source.stats.mrPenPct;
  const mitigated = amount * mitigationMultiplier(target, dtype, penFlat, penPct);
  // Shield-absorbed hits still count as taking damage (Shieldskin timing).
  if (mitigated > 0) target.lastDamagedAt = ctx.time;
  const after = pastShields
    ? mitigated
    : absorbWithShields(target, mitigated, ctx.time, ctx.events);
  if (after <= 0) {
    if (mitigated > 0 && via !== 'other' && source?.kind === 'champion' && duelTarget(target)) {
      contact(ctx, sourceId, target.id, 'block');
    }
    return;
  }
  cancelRecall(target);
  // Aggro memory for the laning rules: towers and minions turn on a
  // champion that damages a nearby allied champion.
  if (target.kind === 'champion') {
    const source = ctx.units.get(sourceId);
    if (source && source.kind === 'champion' && source.team !== target.team) {
      target.lastHitByChampion = sourceId;
      target.lastHitAt = ctx.time;
      // Assist bookkeeping: newest hit time per enemy champion, insertion
      // order preserved for determinism.
      const seen = target.recentDamagers.find((r) => r.id === sourceId);
      if (seen) seen.at = ctx.time;
      else target.recentDamagers.push({ id: sourceId, at: ctx.time });
    }
  }
  target.hp -= after;
  noteFight(ctx, source, target);
  // A blow of one of the dead counts as its summoner's (ADR 0038): the
  // assist here, the takedown below. It pulls no tower and no minion onto
  // the summoner.
  const summoner = summonerOf(ctx, source);
  if (summoner && target.kind === 'champion' && summoner.team !== target.team) {
    const seen = target.recentDamagers.find((r) => r.id === summoner.id);
    if (seen) seen.at = ctx.time;
    else target.recentDamagers.push({ id: summoner.id, at: ctx.time });
  }
  if (onDamage && duelTarget(target)) contact(ctx, sourceId, target.id, onDamage);
  if (source) source.lastDealtDamageAt = ctx.time;
  ctx.events.push({
    type: 'damage',
    sourceId,
    targetId: target.id,
    amount: after,
    dtype,
    ...(fromQ && via === 'ability' && target.kind === 'champion' ? { q: 1 as const } : {}),
    ...(via === 'attack' && source?.kind === 'champion' && duelTarget(target)
      ? { strike: 1 as const }
      : {}),
    ...(target.hp < 0 && target.kind === 'champion' ? { overkill: -target.hp } : {}),
  });
  // The Wrath (content/rings.ts): a champion of a team that holds it burns
  // the enemy champion it hits (one burn per victim, refreshed by an
  // attack or an ability, never by its own ticks) and finishes one it
  // brings under the execute line, whatever the source of that last hit.
  if (
    target.kind === 'champion' &&
    source?.kind === 'champion' &&
    !source.neutral &&
    source.team !== target.team &&
    ctx.teamBuffs.wrathUntil(source.team, ctx.time) !== null
  ) {
    if (via !== 'other') {
      const burn = target.statuses.find((st) => st.kind === 'dot' && st.tag === 'wrath');
      const perSecond = (WRATH_BURN_PCT * target.maxHp) / WRATH_BURN_S;
      if (burn && burn.kind === 'dot') {
        burn.until = ctx.time + WRATH_BURN_S;
        burn.perSecond = perSecond;
        burn.sourceId = sourceId;
      } else {
        target.statuses.push({
          kind: 'dot',
          until: ctx.time + WRATH_BURN_S,
          perSecond,
          sourceId,
          dtype: 'true',
          tag: 'wrath',
        });
      }
    }
    if (target.hp > 0 && target.hp <= WRATH_EXECUTE_FRAC * target.maxHp) {
      target.hp = 0;
      ctx.events.push({ type: 'execute', unitId: target.id, killerId: sourceId });
    }
  }
  // A Strikepost never falls (strikeposts.ts): the hit that would fell it
  // fills it again.
  if (target.hp <= 0 && target.kind === 'post') target.hp = target.maxHp;
  if (target.hp <= 0) {
    target.hp = 0;
    ctx.dead.add(target.id);
    // A minion or tower executing a champion does not steal the kill: the
    // last enemy CHAMPION to damage the victim inside the credit window
    // takes it, like the genre.
    let creditId = sourceId;
    const executor = ctx.units.get(sourceId);
    if (summoner && summoner.team !== target.team) {
      // Brought down by one of the dead: its summoner's.
      creditId = summoner.id;
    } else if (
      target.kind === 'champion' &&
      (executor?.kind !== 'champion' || executor.team === target.team)
    ) {
      const contributor = ctx.units.get(target.lastHitByChampion);
      if (
        contributor &&
        contributor.kind === 'champion' &&
        contributor.team !== target.team &&
        ctx.time - target.lastHitAt <= KILL_CREDIT_WINDOW_S
      ) {
        creditId = contributor.id;
      } else {
        // With no champion's own blow to name, the last summoner whose dead
        // hit it inside the window takes it.
        creditId = lastSummoner(ctx, target) ?? creditId;
      }
    }
    ctx.killers.set(target.id, creditId);
    ctx.events.push({ type: 'death', unitId: target.id, killerId: creditId });
    return;
  }
  // The battle royale's Grafts answering a hit taken (content/grafts.ts):
  // nothing for a champion holding none, so nothing in the 5v5.
  if (target.grafts.length > 0) runGraftDamaged(ctx, target, source, after, via);
}

function lastSummoner(ctx: CombatCtx, victim: Unit): number | null {
  let best: number | null = null;
  let bestAt = ctx.time - KILL_CREDIT_WINDOW_S;
  for (const r of victim.recentDamagers) {
    const u = ctx.units.get(r.id);
    if (!u?.pack || u.team === victim.team || r.at < bestAt) continue;
    best = r.id;
    bestAt = r.at;
  }
  return best;
}
