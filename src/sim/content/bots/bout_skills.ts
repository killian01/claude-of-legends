// The house bots in a bout (ADR 0035), data-as-code: each kind's numbers its bots read in place
// of the fifty seat tunings of royale_skills.ts, and the errands' own. A
// kind's `bots` (content/bouts/types.ts BoutBots) is its entry here, so its
// fingerprint reads them; the brain's bout branch (royale/bot/brain.ts,
// royale/bot/bout_calls.ts) reads them while a bout runs and never on the
// planet.

import type { BoutBots } from '../bouts/types';

// The skills of a Thornfray's eight seats (royale/fill.ts boutSeatSkills),
// dealt once for the match: four gentle, three normal, one strong. When
// only Guests play, the strong seat plays normal: softer, as the planet's
// Guests mix moves its strong share to normal and keeps the gentle at half
// (a field mostly gentle loots and never fights back). Rounded over eight
// seats the planet's two mixes deal alike, so a bout keeps its own.
export const BOUT_MIX: Readonly<{ gentle: number; normal: number }> = {
  gentle: 4 / 8,
  normal: 3 / 8,
};
export const BOUT_MIX_GUESTS: Readonly<{ gentle: number; normal: number }> = {
  gentle: 4 / 8,
  normal: 4 / 8,
};

// What a bout's bots read when the kind gives the policy none (a script
// that calls the brain with a bout's observation alone): no errand, the
// Dusk margin halved, cornered under 8 m, no calm nerve and no pace.
export const BOUT_BOTS: BoutBots = {
  errand: null,
  floor: 0.4,
  reach: 80,
  duskMargin: 0.5,
  cornered: 8,
  calm: 0,
  pace: null,
};

// Last One Standing: One life's brain with the hunt (bout_calls.ts
// huntCall): with no enemy in sight a bot sweeps the lit yard toward what
// it has not seen, the whole yard in reach, from any health (it heals out
// of a fight while it walks). No calm nerve and no pace: the pace's curve
// counts fifty seats, and held against eight it asks for odds no fight
// shows, so nobody would fight. Half the skill's Dusk margin, the yard
// closing faster than the planet's light. Cornered under 8 m: under the
// planet's 20 m a bot stops fleeing and takes any fight, which would hold
// from the second closing, half the round.
export const LAST_STANDING_BOTS: BoutBots = {
  errand: 'hunt',
  floor: 0,
  reach: 80,
  duskMargin: 0.5,
  cornered: 8,
  calm: 0,
  pace: null,
};

// Free For All: the same hunt, from a third of its health: under it the bot
// heals where it stands before it looks for the next fight.
export const FREE_FOR_ALL_BOTS: BoutBots = {
  errand: 'hunt',
  floor: 0.35,
  reach: 80,
  duskMargin: 0.5,
  cornered: 8,
  calm: 0,
  pace: null,
};

// The hunt (bout_calls.ts huntCall): a lookout the seat has not seen for
// this long is swept again; the light a lookout must hold past the walk
// there.
export const HUNT_STALE_S = 20;
export const HUNT_LIT_MARGIN_S = 4;

// The claim (bout_calls.ts claimCall): a bot this near a circle's heart, as
// a share of its radius, holds still there; farther, it walks to the heart.
export const CLAIM_SETTLE_SHARE = 0.5;
