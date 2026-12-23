// The house bots in a bout (ADR 0035), data-as-code: each kind's numbers its bots read in place
// of the fifty seat tunings of royale_skills.ts, and the errands' own. A
// kind's `bots` (content/bouts/types.ts BoutBots) is its entry here, so its
// fingerprint reads them; the brain's bout branch (royale/bot/brain.ts,
// royale/bot/bout_calls.ts) reads them while a bout runs and never on the
// planet.

import type { BoutBots } from '../bouts/types';
import type { RoyaleSkillId } from './royale_skills';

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

// How a side's bots are dealt (royale/fill.ts sidedSeatSkills), once for the
// match: skills are counted by ROYALE_SKILL_RANK (gentle 0, normal 1, strong
// 2), a person who has banked a battle royale award as a normal bot and a
// newcomer as a gentle one, and both sides are brought to the same sum. Four
// bots at SIDE_STRENGTH are one strong, one normal and two gentle; with only
// Guests none is strong and the sum is lower.
export const SIDE_STRENGTH = 3;
export const SIDE_STRENGTH_GUESTS = 2;
export const PERSON_SKILL: RoyaleSkillId = 'normal';
export const NEWCOMER_SKILL: RoyaleSkillId = 'gentle';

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

// The Hunt: its own errand on both sides of it (royale/bot/hunter_calls.ts).
export const HUNT_BOTS: BoutBots = { ...TEAM_BOTS, errand: 'hunter', floor: 0.3 };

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

// Stature (CONTEXT.md; content/bouts/stature.ts), each number a step's. A
// powerful enemy is the one to bring down: it draws a target pick as if it
// stood STATURE_PULL_M nearer. A powerful ally is worth helping: a side joins
// its fight at odds STATURE_JOIN lower, and of the bots the strongest leads.
// Its own makes a bot bolder, STATURE_NERVE off the odds it asks of a fight,
// and gives it something to lose: it backs off at STATURE_CARE more of its
// health.
export const STATURE_PULL_M = 1;
export const STATURE_JOIN = 0.02;
export const STATURE_NERVE = 0.015;
export const STATURE_CARE = 0.025;

// The points (royale/bot/point_calls.ts): an enemy this near a point is at
// it, and this near one the side holds threatens it; the most of a side one point asks for; how near its heart, as a share
// of its radius, a bot stands to take or guard it.
export const POINT_NEAR_M = 9;
export const POINT_THREAT_M = 15;
export const POINT_MOST = 3;
export const POINT_SETTLE_SHARE = 0.5;

// The Hunt (royale/bot/hunter_calls.ts, fight.ts). The hunted run to
// SCATTER_M from the one about to hunt, and keep KEEP_M from the hunter, all
// of them for its first FRESH_S. After that PACK_LEAST of them within PACK_M
// of one another turn on it, or fewer once it is under PACK_LOW_HP or has
// just caught one of them within CAUGHT_NEAR_M. Those nearest it go,
// PACK_STRIKERS of them and one more for every PACK_GROWS_S it has hunted,
// or PACK_FINISH once it is low; the rest wait for the next moment, out of
// its reach (WATCH_M). They break off once fewer than PACK_BREAK are left at
// it.
export const SCATTER_M = 24;
export const FRESH_S = 10;
export const KEEP_M = 15;
export const PACK_LEAST = 4;
export const PACK_M = 12;
export const PACK_LOW_HP = 0.45;
export const CAUGHT_NEAR_M = 10;
export const PACK_STRIKERS = 4;
export const PACK_FINISH = 6;
export const PACK_GROWS_S = 20;
export const PACK_BREAK = 3;
// Every PACK_STATURE steps of the hunter's stature call for one more.
export const PACK_STATURE = 2;
export const WATCH_M = 19;
// The hunter weighs each champion by the others within PREY_ALONE_M of it,
// PREY_CROWD a head, and leaves alone a group of PREY_MOST. Both sides fight
// at odds HUNT_NERVE under their nerve: waiting for a better moment, the
// round goes nowhere.
export const PREY_ALONE_M = 8;
export const PREY_CROWD = 2.5;
export const PREY_MOST = 6;
export const HUNT_NERVE = 0.15;
