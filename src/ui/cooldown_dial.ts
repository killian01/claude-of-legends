import type { AbilityDef } from '../sim/combat/casting';
import { type ChargeState, rechargeSeconds } from '../sim/combat/charges';
import { RANK_CD_SCALE } from '../sim/stats';
import { setText } from './dom_write';

// Use the same deadline as chargeFace. An empty store may refill before
// the brief delay between casts ends.
export function abilityDuration(
  ability: AbilityDef | undefined,
  rank: number,
  store: ChargeState | undefined,
  cooldownEnd: number,
): number {
  if (!ability) return 0;
  if (ability.charges && store?.count === 0 && store.nextAt > cooldownEnd) {
    return rechargeSeconds(ability.charges, rank);
  }
  return ability.cooldown * (1 - RANK_CD_SCALE * (Math.max(1, rank) - 1));
}

// The match clock drives the sweep, including on pause, replay seeks and
// cooldown refunds. Keep one degree and one tenth until the timer clears.
export function cooldownDial(remaining: number, duration: number) {
  if (remaining <= 0) return null;
  const elapsed = duration > 0 ? Math.max(0, 1 - remaining / duration) : 0;
  const tenths = Math.max(1, Math.ceil(remaining * 10 - 1e-8));
  return {
    degrees: Math.min(359, Math.round(360 * elapsed)),
    label: remaining >= 1 ? String(Math.ceil(tenths / 10)) : (tenths / 10).toFixed(1),
  };
}

export function paintCooldown(
  overlay: HTMLElement,
  remaining: number,
  duration: number,
  lock?: string,
): void {
  if (lock === undefined && remaining <= 0 && overlay.style.display === 'none') return;
  const dial = lock === undefined ? cooldownDial(remaining, duration) : null;
  const display = dial || lock !== undefined ? 'flex' : 'none';
  if (overlay.style.display !== display) overlay.style.display = display;
  const angle = dial ? `${dial.degrees}deg` : '';
  if (overlay.style.getPropertyValue('--sweep') !== angle) {
    overlay.style.setProperty('--sweep', angle);
    overlay.classList.toggle('ticking', !!dial);
  }
  setText(overlay, dial?.label ?? lock ?? '');
}
