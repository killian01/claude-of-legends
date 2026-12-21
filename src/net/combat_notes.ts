import type { Contact } from '../sim/combat/contact';
import type { SimEvent } from '../sim/sim';
import type { DamageType } from '../sim/types';

export interface HitNote {
  targetId: number;
  amount: number;
  strike?: 1;
  // In Solo Respawn, direct Q damage to a visible champion.
  q?: 1;
}

export function personalHit(ev: HitNote): HitNote & { e: 'dmg' } {
  return {
    e: 'dmg',
    targetId: ev.targetId,
    amount: Math.round(ev.amount),
    ...(ev.strike ? { strike: ev.strike } : {}),
  };
}

export type CaughtBy = 'pin' | 'crush' | 'center' | 'lift';
export type CombatNote =
  | { e: 'contact'; cue: Contact; targetId: number }
  | { e: 'hurt'; physical: number; magic: number; true: number; caught?: CaughtBy };

// A single private damage breakdown per snapshot, with no information
// about an unseen attacker. Keep fractions until the recap is drawn.
export function personalCombat(
  events: readonly SimEvent[],
  self: number,
  sees: (id: number) => boolean,
): CombatNote[] {
  const out: CombatNote[] = [];
  if (!self) return out;
  let hurt: Extract<CombatNote, { e: 'hurt' }> | undefined;
  let caught: CaughtBy | undefined;
  for (const ev of events) {
    if (ev.type === 'contact' && ev.unitId === self) {
      // Fallen enemies leave sight before the killing snapshot. Its public
      // kill feed can still confirm a combo on the same victim.
      if (
        ev.targetId === self ||
        sees(ev.targetId) ||
        events.some((e) => e.type === 'death' && e.unitId === ev.targetId && e.killerId === self)
      ) {
        out.push({ e: 'contact', cue: ev.cue, targetId: ev.targetId });
      } else if (ev.cue === 'reset') out.push({ e: 'contact', cue: 'reset', targetId: self });
    }
    if (
      ev.type === 'contact' &&
      ev.targetId === self &&
      (ev.cue === 'pin' || ev.cue === 'crush' || ev.cue === 'center' || ev.cue === 'lift') &&
      sees(ev.unitId)
    )
      caught = ev.cue;
    if (ev.type === 'damage' && ev.targetId === self) {
      hurt ??= { e: 'hurt', physical: 0, magic: 0, true: 0 };
      hurt[ev.dtype] += ev.amount - (ev.overkill ?? 0);
    }
  }
  if (hurt) {
    if (caught) hurt.caught = caught;
    for (const k of DAMAGE_TYPES) hurt[k] = Math.round(hurt[k] * 100) / 100;
    out.push(hurt);
  }
  return out;
}
export const DAMAGE_TYPES: readonly DamageType[] = ['physical', 'magic', 'true'];
