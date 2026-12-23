import type { Unit } from '../sim/unit';

// End times only. Online the mirror has no riders or shield payloads.
// Reading the actual two statuses also covers spectators, replay seeks
// and a guard hidden beneath a second shield.
export type EmberTimes = [guard: number, flurry: number];
export function emberTimes(unit: Readonly<Unit>, now: number): EmberTimes | undefined {
  if (unit.championId !== 'dain' || unit.dead) return;
  let guard = 0,
    flurry = 0;
  for (const s of unit.statuses) {
    if (s.until <= now) continue;
    if (s.kind === 'shield' && (s.burst || s.cinder) && s.remaining > 0) guard = s.until;
    // Armed twice over, the first is the one his next strike spends.
    if (s.kind === 'empower' && s.hits > 0) flurry ||= s.until;
  }
  return guard || flurry ? [guard, flurry] : undefined;
}
