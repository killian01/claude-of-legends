// Auto-attacks: a unit with an attack order chases its target until in edge
// range, then strikes on its attack speed cadence. Every strike WINDS UP
// first: the attack event fires (the swing starts), and the hit lands a
// beat later. Moving, a stun, or losing the target during the windup
// cancels the strike and refunds the attack timer, so kiting is a timed
// skill (orb-walking) instead of a free action. Ranged units then fire a
// homing bolt (like the genre, it cannot be dodged once loosed); melee
// units strike directly. Taunts force the attack order; firing breaks
// stealth at the start of the windup. Ranges and chases are measured on the
// ground the match stands on (geo.ts, ground.ts).

import { CREATURES } from '../content/rings';
import { copy, dist } from '../geo';
import { ringGoal } from '../oathfield';
import { passiveOf, runItemAttackHits } from '../passives';
import type { CombatCtx } from '../sim_context';
import { isAiming } from '../tower_aim';
import { hostile, type Unit } from '../unit';
import { bodyStrike, bodyStruck, towerShare, towerSplash } from '../wights/hooks';
import { contact } from './contact';
import { dealDamage } from './damage';
import { applyEffects, type EffectSpec } from './effects';
import {
  attackSpeedBonusPct,
  breakStealth,
  consumeEmpower,
  isFumbled,
  isStealthed,
  isStunned,
  isUntargetable,
  tauntSourceId,
} from './status';
import { towerShotAd, towerShotHpPct } from './tower_shot';
import { prepareVoidmaulSlam, resolveVoidmaulSlam } from './voidmaul_slam';
import { stepStoneRains } from './voidmaul_stones';

// Exported for presentation: the renderer schedules a melee contact spark
// only for attackers below this range (ranged autos flash at bolt impact).
export const RANGED_THRESHOLD = 2;
const BOLT_SPEED = 30;
// A chase searches its path again once the unit it chases stands this far
// from where the path ends; exported for the client's prediction, which
// follows the same rule (src/net/self_predict.ts).
export const REPATH_DISTANCE = 2;

// The windup is a fixed fraction of the attack period, capped so fast
// attackers stay snappy. Champions carry the full beat (the orb-walk
// counterplay lives there); minions and structures get a light one, enough
// for the swing to read without dragging the lane war and the 20-25 minute
// pacing target. Shared with the renderer so the contact spark lands on the
// same beat as the damage.
export const ATTACK_WINDUP_FRACTION = 0.3;
export const ATTACK_WINDUP_MAX = 0.35;
const SWARM_WINDUP_FRACTION = 0.15;
const SWARM_WINDUP_MAX = 0.15;
export function attackWindupSeconds(cadence: number, champion = true): number {
  const fraction = champion ? ATTACK_WINDUP_FRACTION : SWARM_WINDUP_FRACTION;
  const max = champion ? ATTACK_WINDUP_MAX : SWARM_WINDUP_MAX;
  return Math.min(max, fraction / Math.max(0.1, cadence));
}

// A unit's strike windup: a ring creature whose body authors its own swing
// (content/rings.ts windupS) keeps it at any cadence; every other unit the
// shared rule above. Read by the renderer too, so the swing it plays lands
// on the damage.
export function strikeWindupSeconds(
  u: Pick<Unit, 'kind' | 'creatureId' | 'ascendant'>,
  cadence: number,
): number {
  if (u.kind === 'creature' && u.creatureId) {
    const def = CREATURES[u.creatureId];
    const own = (u.ascendant ? def.ascendant.body : def.body).windupS;
    if (own !== undefined) return own;
  }
  return attackWindupSeconds(cadence, u.kind === 'champion');
}

// A dash (or any scripted displacement) beyond this distance mid-windup
// cancels the strike; minion separation drift stays well below it.
const DISPLACEMENT_CANCEL = 0.8;

// A committed strike still lands on a target that WALKED away (walking
// covers well under this in one windup), but whiffs when the target blinks
// or dashes out of reach. The burned attack timer is the blink's reward.
const STRIKE_GRACE = 2;

// Tower heat (dive punish) lives in combat/tower_shot.ts: each consecutive
// tower shot at a CHAMPION hits harder AND takes a bigger slice of its max
// health. Towers reuse the generic passiveStacks counter as their heat;
// tower_ai resets it on every target change.

// The strike is announced and the attack timer starts here; the hit itself
// lands in strike() when the windup resolves.
function beginWindup(ctx: CombatCtx, u: Unit, target: Unit): void {
  breakStealth(u);
  const voidmaulSlam = prepareVoidmaulSlam(u, target);
  u.actedAt = ctx.time;
  // Presentation hook: renderers play a swing animation off this event.
  ctx.events.push({
    type: 'attack',
    unitId: u.id,
    targetId: target.id,
    ...(voidmaulSlam?.kind ? { voidmaulAttack: voidmaulSlam.kind } : {}),
  });
  const cadence = Math.max(0.1, u.stats.attackSpeed * (1 + attackSpeedBonusPct(u, ctx.time)));
  u.attackReadyAt = ctx.time + 1 / cadence;
  u.pendingAttack = {
    targetId: target.id,
    resolveAt: ctx.time + strikeWindupSeconds(u, cadence),
    start: copy(u.pos),
    ...(voidmaulSlam ? { voidmaulSlam } : {}),
  };
}

function strike(ctx: CombatCtx, u: Unit, target: Unit): void {
  // A fumbling striker misses (CONTEXT.md: Fumble): the swing is spent and
  // nothing lands, no damage, no rider, no on-hit, and an armed empower
  // waits for a strike that connects.
  if (isFumbled(u, ctx.time)) {
    ctx.events.push({ type: 'miss', unitId: u.id, targetId: target.id });
    return;
  }
  let ad = u.stats.ad;
  // The health slice a tower shot adds on top of its attack damage, rising
  // with heat; zero for every other striker.
  let hpPct = 0;
  if (u.kind === 'tower' && target.kind === 'champion') {
    ad = towerShotAd(ad, u.passiveStacks);
    hpPct = towerShotHpPct(u.passiveStacks);
    u.passiveStacks += 1;
  }
  // One of the dead strikes with magic, and a structure takes only a share.
  const body = u.kind === 'wight';
  if (body) ad = bodyStrike(ctx, u, target);
  // A tower takes a share of a body's health whatever its attack damage,
  // and the same from one more standing beside it.
  if (u.kind === 'tower' && target.kind === 'wight') {
    ad = 0;
    hpPct = towerShare(ctx, target);
  }
  // A neutral body's bite (content/rings.ts): a share of a champion's max
  // health on top of the strike, so a tank does not shrug it off.
  if (u.bitePct > 0 && target.kind === 'champion') hpPct += u.bitePct;
  // An empowered attack (kits-v2) spends its riders on this strike: bonus
  // effects on the victim, optional splash around it. Consumed here so the
  // same rule serves melee strikes and ranged bolts.
  const empower = u.kind === 'champion' ? consumeEmpower(u, ctx.time) : null;
  if (u.stats.attackRange > RANGED_THRESHOLD) {
    const beside = u.kind === 'tower' && target.kind === 'wight' ? towerSplash(ctx, target) : null;
    if (beside) towerBolt(ctx, u, beside, towerShare(ctx, beside));
    const id = ctx.allocId();
    ctx.projectiles.set(id, {
      id,
      sourceId: u.id,
      by: u.kind,
      team: u.team,
      pos: copy(u.pos),
      // A homing bolt steers by its target, never by a heading.
      dir: { x: 0, z: 0 },
      speed: BOLT_SPEED,
      radius: 0.35,
      maxRange: Number.POSITIVE_INFINITY,
      traveled: 0,
      homingTargetId: target.id,
      pierce: false,
      hitIds: new Set(),
      power: { ad, ap: u.stats.ap, scale: empower?.scale },
      onHit: [
        { kind: 'damage', base: 0, adRatio: 1, dtype: 'physical' },
        ...(hpPct > 0
          ? ([{ kind: 'damage', base: 0, maxHpPct: hpPct, dtype: 'true' }] as const)
          : []),
        ...(empower ? empower.bonus : []),
      ],
      allyEffects: [],
      chain: null,
      leaveWall: null,
      aftershock: null,
      splashOnHit:
        empower && empower.splash.length > 0
          ? { radius: empower.splashRadius, effects: empower.splash }
          : attackSplash(u),
      via: 'attack',
      // Champion bolts carry a cosmetic auto tag ('vesk_A') so renderers
      // can author per-champion tracers; minion and tower bolts stay null.
      vfx: u.kind === 'champion' && u.championId ? `${u.championId}_A` : null,
    });
  } else {
    dealDamage(ctx, u.id, target, ad, body ? 'magic' : 'physical', 'attack');
    if (body) bodyStruck(ctx, u, target);
    if (hpPct > 0) dealDamage(ctx, u.id, target, hpPct * target.maxHp, 'true', 'attack');
    if (empower) {
      const power = { ad: u.stats.ad, ap: u.stats.ap, scale: empower.scale };
      applyEffects(ctx, u.id, power, target, empower.bonus);
      if (empower.splash.length > 0) {
        for (const other of ctx.units.values()) {
          if (!hostile(u, other) || other.dead || ctx.dead.has(other.id)) continue;
          if (other.id === target.id) continue;
          const d = dist(other.pos, target.pos);
          if (d > empower.splashRadius + other.radius) continue;
          applyEffects(ctx, u.id, power, other, empower.splash);
        }
      }
    }
    passiveOf(u)?.onAttackHit?.(ctx, u, target);
    runItemAttackHits(ctx, u, target);
  }
}

// The burst of a champion's auto that has one (ChampionDef.attackSplash).
function attackSplash(u: Unit): { radius: number; effects: EffectSpec[] } | null {
  const splash = u.champion?.attackSplash;
  if (!splash) return null;
  return {
    radius: splash.radius,
    effects: [{ kind: 'damage', base: 0, adRatio: splash.share, dtype: 'physical' }],
  };
}

// The second bolt of a tower's shot into a pack: a share of the body's
// health, and nothing else.
function towerBolt(ctx: CombatCtx, tower: Unit, target: Unit, share: number): void {
  const id = ctx.allocId();
  ctx.projectiles.set(id, {
    id,
    sourceId: tower.id,
    by: tower.kind,
    team: tower.team,
    pos: copy(tower.pos),
    dir: { x: 0, z: 0 },
    speed: BOLT_SPEED,
    radius: 0.35,
    maxRange: Number.POSITIVE_INFINITY,
    traveled: 0,
    homingTargetId: target.id,
    pierce: false,
    hitIds: new Set(),
    power: { ad: 0, ap: 0 },
    onHit: [{ kind: 'damage', base: 0, maxHpPct: share, dtype: 'true' }],
    allyEffects: [],
    chain: null,
    leaveWall: null,
    aftershock: null,
    splashOnHit: null,
    via: 'attack',
    vfx: null,
  });
}

// Windup upkeep, run for every unit before orders: cancel on stun, on an
// issued move path, on a scripted displacement (dash), or on the target
// becoming invalid; a canceled strike refunds the attack timer. Resolve
// when the beat arrives. The strike lands even if the target has walked
// out of range: the windup itself was the commitment.
function stepPendingAttack(ctx: CombatCtx, u: Unit): void {
  const pa = u.pendingAttack;
  if (!pa) return;
  const target = ctx.units.get(pa.targetId);
  // Displacement cancel is a champion rule (dashes, blinks): minions only
  // ever displace through separation drift, which must not eat their swings
  // in a packed wave.
  const displaced = u.kind === 'champion' && dist(u.pos, pa.start) > DISPLACEMENT_CANCEL;
  const canceled =
    isStunned(u, ctx.time) ||
    u.path.length > 0 ||
    displaced ||
    !target ||
    target.dead ||
    ctx.dead.has(target.id) ||
    isStealthed(target, ctx.time) ||
    isUntargetable(target, ctx.time);
  if (canceled) {
    u.pendingAttack = null;
    u.attackReadyAt = ctx.time;
    return;
  }
  if (ctx.time >= pa.resolveAt) {
    u.pendingAttack = null;
    if (pa.voidmaulSlam) {
      resolveVoidmaulSlam(ctx, u, target.id, pa.voidmaulSlam);
      return;
    }
    const edge = dist(target.pos, u.pos) - u.radius - target.radius;
    if (edge <= u.stats.attackRange + STRIKE_GRACE) strike(ctx, u, target);
    else if (u.kind === 'champion' && target.kind === 'champion') {
      contact(ctx, target.id, u.id, 'dodge');
    }
  }
}

export function stepAutoAttacks(ctx: CombatCtx): void {
  for (const u of ctx.units.values()) {
    if (ctx.dead.has(u.id) || u.dead) continue;
    stepStoneRains(ctx, u);
    stepPendingAttack(ctx, u);
    // Mid-windup the unit is committed: it neither chases nor re-paths (a
    // self-issued chase path would cancel its own strike). Only an external
    // order, a stun, or a displacement interrupts the swing.
    if (u.pendingAttack) continue;
    if (isStunned(u, ctx.time)) continue;

    // A taunt overrides any order.
    const tauntId = tauntSourceId(u, ctx.time);
    if (tauntId !== null) {
      const source = ctx.units.get(tauntId);
      if (source && !source.dead && source.team !== u.team) u.attackTargetId = tauntId;
    }

    if (u.attackTargetId === null) continue;
    const target = ctx.units.get(u.attackTargetId);
    if (
      !target ||
      target.dead ||
      ctx.dead.has(target.id) ||
      !hostile(u, target) ||
      isStealthed(target, ctx.time) ||
      isUntargetable(target, ctx.time)
    ) {
      u.attackTargetId = null;
      continue;
    }
    const edgeDist = dist(target.pos, u.pos) - u.radius - target.radius;
    if (edgeDist > u.stats.attackRange) {
      if (u.moveSpeed <= 0) continue;
      const end = u.path[u.path.length - 1];
      if (!end || dist(end, target.pos) > REPATH_DISTANCE) {
        u.path = ctx.ground.findPath(u.pos, ringGoal(ctx.walls, u.pos, target.pos));
      }
    } else {
      u.path = [];
      if (isAiming(u, ctx.time)) continue;
      if (u.stats.attackSpeed > 0 && ctx.time >= u.attackReadyAt && !u.pendingAttack) {
        beginWindup(ctx, u, target);
      }
    }
  }
}
