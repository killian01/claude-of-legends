// The house bots in a bout (ADR 0035; docs/design/thornfray.md, How a bot
// plays a bout), data-as-code: each kind's numbers its bots read in place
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

// Lastwick: One life's brain with the hunt (bout_calls.ts huntCall): with
// no enemy in sight a bot sweeps the lit Thornyard toward what it has not
// seen, the whole Thornyard in reach, from any health (it heals out of a
// fight while it walks). No calm nerve and no pace: the pace's curve
// counts fifty seats, and held against eight it asks for odds no fight
// shows, so nobody would fight. Half the skill's Dusk margin, the Dusk
// closing faster than on the planet. Cornered under 8 m: under the
// planet's 20 m a bot stops fleeing and takes any fight, which would hold
// from the bout's second closing, half the bout.
export const LASTWICK_BOTS: BoutBots = {
  errand: 'hunt',
  floor: 0,
  reach: 80,
  duskMargin: 0.5,
  cornered: 8,
  calm: 0,
  pace: null,
};

// Starglean: the glean errand (bout_calls.ts gleanCall) from 40 percent
// health, to a called Seedfall anywhere in the Thornyard (80 m, its
// width), else a cache in sight; the rest as Lastwick's.
export const STARGLEAN_BOTS: BoutBots = {
  errand: 'glean',
  floor: 0.4,
  reach: 80,
  duskMargin: 0.5,
  cornered: 8,
  calm: 0,
  pace: null,
};

// Emberstray: the tend errand (bout_calls.ts tendCall) from 35 percent
// health, to the glow anywhere in the Thornyard (80 m, its width); under
// the floor the brain's own walk heals the bot first. The rest as
// Lastwick's.
export const EMBERSTRAY_BOTS: BoutBots = {
  errand: 'tend',
  floor: 0.35,
  reach: 80,
  duskMargin: 0.5,
  cornered: 8,
  calm: 0,
  pace: null,
};

// Mauldrum: the maul errand (bout_calls.ts maulCall) from 40 percent
// health, to the Voidmaul anywhere in the Thornyard (80 m, its width),
// struck once it stands, waited for beside its ring before. The rest as
// Lastwick's.
export const MAULDRUM_BOTS: BoutBots = {
  errand: 'maul',
  floor: 0.4,
  reach: 80,
  duskMargin: 0.5,
  cornered: 8,
  calm: 0,
  pace: null,
};

// Seedwrest: the wrest errand (bout_calls.ts wrestCall) from 30 percent
// health, anywhere in the Thornyard (80 m, its width): to the Sunpith
// lying loose, after the enemy carrying it, or, carrying it, held still
// in the light. The rest as Lastwick's.
export const SEEDWREST_BOTS: BoutBots = {
  errand: 'wrest',
  floor: 0.3,
  reach: 80,
  duskMargin: 0.5,
  cornered: 8,
  calm: 0,
  pace: null,
};

// Cairnhold: the claim errand (bout_calls.ts claimCall) from 30 percent
// health, to a cairn anywhere in the Thornyard (80 m, its width). The rest
// as every Respawn bout: half the Dusk margin, cornered under 8 m, no calm
// and no pace.
export const CAIRNHOLD_BOTS: BoutBots = {
  errand: 'claim',
  floor: 0.3,
  reach: 80,
  duskMargin: 0.5,
  cornered: 8,
  calm: 0,
  pace: null,
};

// Wreathfall: the crown errand (bout_calls.ts crownCall) from 35 percent
// health, anywhere in the Thornyard (80 m, its width): after the enemy
// wearing the Gildwreath, struck in sight and walked to out of it; with
// nobody to chase (none wears it, or the bot does), Lastwick's hunt. The
// rest as every Respawn bout: half the Dusk margin, cornered under 8 m, no
// calm and no pace.
export const WREATHFALL_BOTS: BoutBots = {
  errand: 'crown',
  floor: 0.35,
  reach: 80,
  duskMargin: 0.5,
  cornered: 8,
  calm: 0,
  pace: null,
};

// The claim errand: a bot this near a cairn's heart, as a share of its
// radius, holds still there; farther, it walks to the heart.
export const CLAIM_SETTLE_SHARE = 0.5;

// The wrest errand's carrier holds still this deep inside the light, else
// walks back toward the light's heart.
export const WREST_KEEP_DEPTH_M = 6;

// The maul errand waits for a Voidmaul not yet risen this far from its
// ring's heart.
export const MAUL_WAIT_M = 9;

// The tend errand: a bot this near the glow's heart, as a share of its
// radius, holds still there; farther, it walks to the heart.
export const GLOW_SETTLE_SHARE = 0.5;

// The glean errand's cache: the nearest standing one in reach, a golden
// one counted GLEAN_GOLDEN_M closer and a Seedfall's GLEAN_SEEDFALL_M (they
// count 2 and 3), never one an enemy in sight stands within GLEAN_BESIDE_M
// of (the bot passed on that fight already). Unlike the planet's pick
// (travel.ts pickCache) it races an enemy farther off for it: in Starglean
// the cache is the count, and the race the bout's contest.
export const GLEAN_GOLDEN_M = 10;
export const GLEAN_SEEDFALL_M = 20;
export const GLEAN_BESIDE_M = 8;
// The light an errand's goal must hold past the walk and the opening.
export const GLEAN_LIT_MARGIN_S = 4;
// A landed Seedfall's cache this close is stepped into and its held
// opening begun (bout_calls.ts beginHeldOpening): the standoff a bot waits
// at before the landing, and a little more.
export const GLEAN_STEP_IN_M = 6;

// The hunt errand (bout_calls.ts huntCall): a cache this near (in sight)
// is opened before the sweep goes on; a lookout the seat has not seen for
// this long is swept again; the light a lookout must hold past the walk
// there.
export const HUNT_CACHE_M = 12;
export const HUNT_STALE_S = 20;
export const HUNT_LIT_MARGIN_S = 4;

// Sapchase: the claim errand (bout_calls.ts claimCall) from 30 percent
// health, to the one Sapwell anywhere in the Thornyard (80 m, its width),
// stood in until it is drunk; the next is walked to at once. The rest as
// every Respawn bout: half the Dusk margin, cornered under 8 m, no calm and
// no pace.
export const SAPCHASE_BOTS: BoutBots = {
  errand: 'claim',
  floor: 0.3,
  reach: 80,
  duskMargin: 0.5,
  cornered: 8,
  calm: 0,
  pace: null,
};
