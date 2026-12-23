// The Opening march (CONTEXT.md): for the first minute of a 5v5, champions
// and lane minions walk faster until their first blow, given or taken. The
// walk from the fountain to the first tower is the one stretch of a match
// where nothing can happen, so it is the one stretch cut short. A step
// quicker for both teams, people and bots alike; the first fight, the first
// camp or the minute's end puts the unit back on its own pace for good.
//
// The bonus sits on the unit (Unit.marchBonus), given at its creation in a
// match that has the march (SimOptions.openingMarch); combat/status.ts adds
// it to the walk, so what an observation, the wire and the own champion's
// prediction say of a speed all hold it.

export const MARCH_S = 60;
export const MARCH_SPEED = 0.6;

export function marchShare(
  u: { marchBonus: number; lastDamagedAt: number; lastDealtDamageAt: number },
  time: number,
): number {
  if (u.marchBonus === 0 || time >= MARCH_S) return 0;
  // Both read below zero until the unit's first blow.
  return u.lastDamagedAt < 0 && u.lastDealtDamageAt < 0 ? u.marchBonus : 0;
}
