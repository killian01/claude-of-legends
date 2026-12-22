// The rule set a screen runs for a round (ADR 0035): a Thornfray is one
// match layer across its rounds, so what the HUD and the cameras do is read
// again from each round's variant (match_start's royale.v). A game with
// respawns has the SLAIN wash with the seconds back and the Death beat's
// camera on the killer; one of One life the OUT wash and the crew camera.
// Nobody picks where it comes back. Pure; game/boot.ts and ui/hud.ts apply
// it.

import type { RoyaleVariant } from '../sim/royale/types';

export type BoutCamera = 'beat' | 'crew';

export interface BoutRules {
  variant: RoyaleVariant;
  // The wash's title over a dead champion.
  wash: 'SLAIN' | 'OUT';
  // The camera that runs while the champion is down: Respawn's Death beat
  // (game/death_beat.ts) or One life's watch (game/crew_watch.ts).
  camera: BoutCamera;
}

export function boutRules(variant: RoyaleVariant): BoutRules {
  const respawn = variant === 'respawn';
  return { variant, wash: respawn ? 'SLAIN' : 'OUT', camera: respawn ? 'beat' : 'crew' };
}
