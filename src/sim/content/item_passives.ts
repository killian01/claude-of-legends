// Item passives: code-bearing content on the champion-passive hook shapes,
// keyed by item id and dispatched from src/sim/passives.ts (the only place
// the engine calls them). Owning multiple copies of an item grants its
// passive ONCE. Deterministic like every passive: sim state and ctx only.
// The first three break the "stat sticks only" ceiling with one signature
// effect per role: sustain for tanks, an execute for carries, mobility for
// the attack-speed line. Firstbolt gives the magic line its own: the
// opening of a burst.

import { addStatus, healFactor, type Status } from '../combat/status';
import { dist2 } from '../geo';
import type { DamageVia } from '../passive_types';
import type { CombatCtx } from '../sim_context';
import type { DamageType } from '../types';
import type { Unit } from '../unit';
import { hostile } from '../unit';

export interface ItemPassiveDef {
  itemId: string;
  name: string;
  description: string;
  // After an auto-attack of `self` lands on `target`.
  onAttackHit?(ctx: CombatCtx, self: Unit, target: Unit): void;
  // Before mitigation of damage dealt BY `self`; returns the new amount.
  modifyDamage?(
    ctx: CombatCtx,
    self: Unit,
    target: Unit,
    amount: number,
    dtype: DamageType,
    via: DamageVia,
  ): number;
  // Every 5th tick (4 Hz), staggered by unit id.
  onTick?(ctx: CombatCtx, self: Unit): void;
}

const HEARTBEAT_CALM_S = 5;
const HEARTBEAT_HP_PCT_PER_S = 0.02;
// stepPassives fires each unit at 4 Hz.
const TICK_PERIOD_S = 0.25;

const DEATHMARK_THRESHOLD = 0.3;
const DEATHMARK_BONUS = 1.12;

const FIRSTBOLT_THRESHOLD = 0.7;
const FIRSTBOLT_BONUS = 1.12;

const GALE_MS_PCT = 0.12;
const GALE_DURATION_S = 1.5;

// Fray: each foe champion standing this close adds this much armor and
// magic resist, at most FRAY_MAX_FOES of them, read at the passive's 4 Hz
// and held a little past the next read so the value never blinks.
export const FRAY_REACH = 7;
export const FRAY_PER_FOE = 8;
export const FRAY_MAX_FOES = 3;
const FRAY_HOLD_S = 0.3;
const FRAY_TAG = 'fray';

// Fray's own buff among a champion's statuses. The status row and the wire
// skip it: its slot in the bag says it, and a chip lit by a foe the player
// cannot see would give that foe away.
export function isFray(s: Status): boolean {
  return s.kind === 'buff' && s.tag === FRAY_TAG;
}

// The foe champions alive within FRAY_REACH of `self`, capped. The HUD
// counts with it too (ui/fray_badge.ts), over the foes its player sees.
export function frayFoes(
  units: Iterable<Readonly<Unit>>,
  self: Readonly<Unit>,
  skip: (u: Readonly<Unit>) => boolean,
): number {
  let n = 0;
  const r2 = FRAY_REACH * FRAY_REACH;
  for (const u of units) {
    if (u.kind !== 'champion' || u.dead || !hostile(self, u)) continue;
    if (dist2(self.pos, u.pos) > r2 || skip(u)) continue;
    n += 1;
    if (n >= FRAY_MAX_FOES) break;
  }
  return n;
}

const THRONGBREAKER: ItemPassiveDef = {
  itemId: 'throngbreaker',
  name: 'Fray',
  description: 'Each enemy champion within 7 m gives 8 armor and magic resist, up to three.',
  onTick(ctx, self) {
    const n = self.dead ? 0 : frayFoes(ctx.units.values(), self, (u) => ctx.dead.has(u.id));
    const amount = n * FRAY_PER_FOE;
    // One buff of its own, set in place: a changed count never sums with
    // the last, and no other source's buff is touched.
    const own = self.statuses.find((s) => s.kind === 'buff' && s.tag === FRAY_TAG);
    if (own?.kind === 'buff') {
      own.armor = amount;
      own.mr = amount;
      own.until = amount > 0 ? ctx.time + FRAY_HOLD_S : ctx.time;
      return;
    }
    if (amount > 0) {
      addStatus(self, {
        kind: 'buff',
        until: ctx.time + FRAY_HOLD_S,
        msPct: 0,
        asPct: 0,
        armor: amount,
        mr: amount,
        tag: FRAY_TAG,
      });
    }
  },
};

const WORLDHEART: ItemPassiveDef = {
  itemId: 'worldheart',
  name: 'Heartbeat',
  description: 'After 5s without taking damage, regenerate 2% max health per second.',
  onTick(ctx, self) {
    if (self.hp >= self.maxHp) return;
    if (ctx.time - self.lastDamagedAt < HEARTBEAT_CALM_S) return;
    const amount = self.maxHp * HEARTBEAT_HP_PCT_PER_S * TICK_PERIOD_S;
    self.hp = Math.min(self.maxHp, self.hp + amount * healFactor(self, ctx.time));
  },
};

const DOOMBRAND: ItemPassiveDef = {
  itemId: 'doombrand',
  name: 'Deathmark',
  description: 'Your damage against targets below 30% health is increased by 12%.',
  modifyDamage(_ctx, _self, target, amount) {
    if (target.maxHp > 0 && target.hp / target.maxHp < DEATHMARK_THRESHOLD) {
      return amount * DEATHMARK_BONUS;
    }
    return amount;
  },
};

// The mirror of Deathmark for the magic line: it rewards the spell that
// starts a fight, not the one that ends it. Abilities only.
const TEMPEST_CORE: ItemPassiveDef = {
  itemId: 'tempest_core',
  name: 'Firstbolt',
  description: 'Your ability damage against targets above 70% health is increased by 12%.',
  modifyDamage(_ctx, _self, target, amount, _dtype, via) {
    if (via !== 'ability') return amount;
    if (target.maxHp > 0 && target.hp / target.maxHp > FIRSTBOLT_THRESHOLD) {
      return amount * FIRSTBOLT_BONUS;
    }
    return amount;
  },
};

const SKYSHEAR: ItemPassiveDef = {
  itemId: 'skyshear',
  name: 'Gale',
  description: 'Attacks on champions grant 12% move speed for 1.5s.',
  onAttackHit(ctx, self, target) {
    if (target.kind !== 'champion') return;
    addStatus(self, {
      kind: 'buff',
      until: ctx.time + GALE_DURATION_S,
      msPct: GALE_MS_PCT,
      asPct: 0,
      armor: 0,
      mr: 0,
    });
  },
};

export const ITEM_PASSIVES: Readonly<Record<string, ItemPassiveDef>> = {
  [WORLDHEART.itemId]: WORLDHEART,
  [DOOMBRAND.itemId]: DOOMBRAND,
  [SKYSHEAR.itemId]: SKYSHEAR,
  [TEMPEST_CORE.itemId]: TEMPEST_CORE,
  [THRONGBREAKER.itemId]: THRONGBREAKER,
};
