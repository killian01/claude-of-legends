import type { AbilityKey } from '../sim/types';
import type { Unit } from '../sim/unit';

// The first press paid mana and started the cooldown. The server still
// decides whether a root, stun or missing target prevents the second.
export function activeRecast(u: Pick<Unit, 'dead' | 'recastArmed'>, key: AbilityKey, time: number) {
  const armed = u.recastArmed;
  return !u.dead && armed?.key === key && armed.until > time ? armed : null;
}
