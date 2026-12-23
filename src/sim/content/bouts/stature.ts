// What a takedown makes of a champion in a Thornfray (CONTEXT.md: Stature),
// the same in the four games: a kind names it as its `stature` (types.ts
// StatureRule), so its fingerprint reads these numbers; how it is gained and
// lost is src/sim/royale/bouts/stature.ts.
//
// Tuned over eight house bots (scripts/thornfray_report.mjs, seeds 1 to 96,
// against the same games with --plain): three takedowns in a row take two
// attacks or three off the nineteen an even fight lasts, and whoever leads at
// half time wins no more often than before. What tips a match over is what
// the winners of a fight walk into the next one with, their health more than
// their damage: with 8 percent of the one, 7 of the other and a quarter of
// the missing back, 23 matches of Team Takedowns in 96 ended thirty to nine
// or worse; 9 with these, 3 with nobody made stronger.

import type { StatureRule } from './types';

export const STATURE: StatureRule = {
  most: 5,
  damage: 0.07,
  health: 0.03,
  body: 0.04,
  heal: 0.2,
  helped: 0.5,
  keeps: 0.5,
  hunter: 0.5,
};

// What a stature multiplies a champion's own health, damage to champions
// and body by, the hunter's by less; 1 each at none, and with no rule.
export interface StatureShares {
  health: number;
  damage: number;
  body: number;
}

export function statureShares(
  rule: StatureRule | undefined,
  steps: number,
  hunts = false,
): StatureShares {
  if (!rule || steps <= 0) return { health: 1, damage: 1, body: 1 };
  const worth = hunts ? steps * rule.hunter : steps;
  return {
    health: 1 + rule.health * worth,
    damage: 1 + rule.damage * worth,
    body: 1 + rule.body * steps,
  };
}
