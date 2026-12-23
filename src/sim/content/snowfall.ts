// The Snowfall (CONTEXT.md; docs/design/snowfall.md), data-as-code: the
// weeks it snows on the Star Orchard, snowdrifts lie along the lanes and a
// champion that walks over one takes a snowball. The numbers alone; the rule
// is src/sim/snowfall.ts, and the dates are the host's (src/net/snow_days.ts).

// Where the drifts lie on each lane, meters from its middle along it: two in
// front of each side's outer tower, two where the waves meet.
export const DRIFT_ALONG: readonly number[] = [-26, -9, 9, 26];
// And off its middle line, on opposite sides for the two teams, so the map's
// point mirror turns one team's drifts into the other's.
export const DRIFT_ASIDE = 3.4;

// A champion this close, from its center, takes the snow.
export const DRIFT_REACH = 1.7;
// Seconds before a drift taken lies full again.
export const DRIFT_REFILL_S = 35;

// Seconds a snowball is held before it melts.
export const SNOWBALL_HELD_S = 45;
// How far it flies at the enemy champion its holder attacks: past every
// reach on the roster, so it lands before the first blow.
export const SNOWBALL_RANGE = 9;
export const SNOWBALL_SPEED = 15;
export const SNOWBALL_RADIUS = 0.4;
export const SNOWBALL_BASE = 20;
export const SNOWBALL_PER_LEVEL = 6;
export const SNOWBALL_SLOW = 0.3;
export const SNOWBALL_SLOW_S = 1.5;
// The projectile's cosmetic tag (render/vfx/snowball.ts).
export const SNOWBALL_VFX = 'snowball';
