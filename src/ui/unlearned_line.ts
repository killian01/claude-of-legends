// What the HUD says when a spell with no rank is pressed (game/boot.ts's
// cast gate, and a slot tap with no point to spend, ui/slot_tap.ts): why
// nothing happened, and how to learn it with the hands the player has. A
// phone has no Alt key and no pointer to click with, and its players were
// told "Alt+Q or click the +" by the first spell they tapped. With no
// skill point left there is no + to press at all: the next level brings
// one.

import { ULT_RANK_LEVELS } from '../sim/stats';
import type { AbilityKey } from '../sim/types';

export function unlearnedLine(
  name: string,
  key: AbilityKey,
  level: number,
  touch: boolean,
  points: number,
): string {
  const ultLevel = ULT_RANK_LEVELS[0]!;
  if (key === 'R' && level < ultLevel) return `${name} unlocks at level ${ultLevel}.`;
  if (points <= 0) return `${name} needs a skill point. The next level brings one.`;
  return touch
    ? `${name} needs a skill point. Tap the gold + to learn it.`
    : `${name} needs a skill point: Alt+${key} or click the +.`;
}

// What the HUD says when a spell's key learned it (game/boot.ts): a key
// pressed on a spell not learned yet, while a skill point waits for it,
// spends the point the way a tap on its slot does (ui/slot_tap.ts), and the
// next press casts.
export function learnedLine(name: string, key: AbilityKey): string {
  return `${name} learned. Press ${key} again to cast it.`;
}

// What the HUD says when a flight (a dash) is aimed where its straight line
// is blocked: the sim refuses it before anything is paid, so the press costs
// nothing, and the way out is to aim along open ground.
export function blockedFlightLine(name: string): string {
  return `${name} needs a clear line: a ledge or a wall is in the way. Aim along open ground.`;
}
