// What comes after a battle royale (ADR 0031), decided from the exit the
// end screen or the pause menu gave and the rule set the match ran on.
// Pure, so the loop in src/main.ts is testable: Play again (Respawn's Play
// the next match) enters the same rule set anew with the same pick, on a new
// socket, as Play now does: Respawn drops into the match kept running, the
// champion arriving fresh in its Grace (the server moves nobody at an end,
// server/royale_service.ts). Try One life or Try Respawn goes straight into
// the other with the same pick, and everything else leaves the loop for the
// page it came from.

import type { RoyaleEntry } from '../net/royale_client';
import type { SeatRules } from '../net/solo_session';
import type { RoyaleVariant } from '../sim/royale/types';
import type { Unit } from '../sim/unit';
import type { PostMatchAction } from './flow';

export type RoyaleNext = { to: 'match'; variant: RoyaleVariant } | { to: 'home' };

export function royaleNext(action: PostMatchAction, variant: RoyaleVariant): RoyaleNext {
  if (action === 'again') return { to: 'match', variant };
  if (action === 'other') {
    return { to: 'match', variant: variant === 'respawn' ? 'one_life' : 'respawn' };
  }
  return { to: 'home' };
}

// A replay follows the seat the person just played. A reservation can
// reopen a different mode or champion, and a full roster can substitute
// the champion. Keep this loop separate from the user's saved menu pick.
export class RoyaleRun {
  previousScore: number | null = null;
  replayAt: number | null = null;
  entry: 'pick' | 'again' | 'other' = 'pick';

  constructor(
    public variant: RoyaleVariant,
    public pick: RoyaleEntry,
  ) {}

  // Read once from the first snapshot. A socket redial keeps its HUD and
  // its goal. Only a fresh game on the same champion inherits a replay
  // target, even when the previous score was zero.
  takeSeat(rules: SeatRules, self: Pick<Unit, 'championId' | 'skin' | 'sigils'> | undefined): void {
    if (!rules || rules.tf || !self?.championId) {
      this.previousScore = this.replayAt = null;
      return;
    }
    if (
      rules.resumed ||
      rules.v !== 'respawn' ||
      rules.c ||
      this.variant !== 'respawn' ||
      this.pick.crew
    ) {
      this.previousScore = this.replayAt = null;
    } else if (self.championId !== this.pick.championId) {
      this.previousScore = null;
    }
    const [a, b] = self.sigils;
    this.variant = rules.v;
    this.pick = {
      championId: self.championId,
      skin: self.skin,
      sigils: a && b && a !== b ? [a, b] : [...this.pick.sigils],
      ...(rules.c ? { crew: rules.c } : {}),
    };
  }
}
