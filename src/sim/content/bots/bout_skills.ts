// The house bots in a bout (ADR 0035), data-as-code: each kind's numbers its bots read in place
// of the fifty seat tunings of royale_skills.ts, and the errands' own. A
// kind's `bots` (content/bouts/types.ts BoutBots) is its entry here, so its
// fingerprint reads them; the brain's bout branch (royale/bot/brain.ts,
// royale/bot/bout_calls.ts) reads them while a bout runs and never on the
// planet.

import type { BoutBots } from '../bouts/types';
import { ROYALE_SKILL_RANK, type RoyaleSkillId } from './royale_skills';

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

// The four skills of a side (royale/fill.ts sidedSeatSkills), the same for
// both, the first its first seat's, which is the first a person takes; with
// only Guests the strong seat plays normal.
export const SIDE_MIX: readonly RoyaleSkillId[] = ['normal', 'gentle', 'gentle', 'strong'];
export const SIDE_MIX_GUESTS: readonly RoyaleSkillId[] = ['normal', 'gentle', 'gentle', 'normal'];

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

// Team Takedowns: the side's errand (royale/bot/side_calls.ts sideCall),
// from a third of its health: under it the bot heals by its allies before it
// goes back to a fight.
export const TEAM_BOTS: BoutBots = {
  errand: 'side',
  floor: 0.35,
  reach: 80,
  duskMargin: 0.5,
  cornered: 8,
  calm: 0,
  pace: null,
};

// Hold the Points: the points' errand (royale/bot/point_calls.ts), from a
// third of its health.
export const POINT_BOTS: BoutBots = { ...TEAM_BOTS, errand: 'points' };

// The hunt (bout_calls.ts huntCall): a lookout the seat has not seen for
// this long is swept again; the light a lookout must hold past the walk
// there.
export const HUNT_STALE_S = 20;
export const HUNT_LIT_MARGIN_S = 4;

// A side's bots (royale/bot/side_calls.ts): the champions this near an enemy
// are in the fight on it; the share of the strength there the side must
// have, the bot counted, for it to go and join; how clear of enemies an ally
// stands to be fallen back to; how close the bot keeps to the side's lead;
// how near counts as together, and how many together before the lead sets
// off.
export const SIDE_FIGHT_M = 13;
export const SIDE_JOIN_ODDS = 0.42;
export const SIDE_CLEAR_M = 16;
export const SIDE_FOLLOW_M = 6;
export const SIDE_NEAR_M = 14;
export const SIDE_GROUP = 3;
// With nobody in sight both sides make for the yard's heart the first
// SIDE_MEET_S of every SIDE_BEAT_S, and sweep the yard the rest of it.
export const SIDE_BEAT_S = 24;
export const SIDE_MEET_S = 14;
// In a round with sides an enemy an ally alone sees is its side's business,
// not the bot's own fight: past this it is left to the side's errand.
export const SIDE_EYE_M = 16;

// The points (royale/bot/point_calls.ts): an enemy this near a point is at
// it, and this near one the side holds threatens it; the most of a side one point asks for; how near its heart, as a share
// of its radius, a bot stands to take or guard it.
export const POINT_NEAR_M = 9;
export const POINT_THREAT_M = 15;
export const POINT_MOST = 3;
export const POINT_SETTLE_SHARE = 0.5;

// A side's bots play up when it is behind: as normal at least from
// SIDE_BEHIND_NORMAL of the score that ends the round, as strong from
// SIDE_BEHIND_STRONG, and at their own skill again once it has caught up.
export const SIDE_BEHIND_NORMAL = 0.1;
export const SIDE_BEHIND_STRONG = 0.2;
export function sideSkill(id: RoyaleSkillId, behind: number, scoreTo = 0): RoyaleSkillId {
  const share = scoreTo > 0 ? behind / scoreTo : 0;
  const least: RoyaleSkillId =
    share >= SIDE_BEHIND_STRONG ? 'strong' : share >= SIDE_BEHIND_NORMAL ? 'normal' : 'gentle';
  return ROYALE_SKILL_RANK[least] > ROYALE_SKILL_RANK[id] ? least : id;
}
