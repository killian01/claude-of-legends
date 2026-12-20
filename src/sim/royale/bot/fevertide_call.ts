// The house bot's answer to Respawn's Fevertide (royale/fevertide.ts,
// docs/design/fevertide.md): from its call to its end, a bot with nothing
// in sight, FEVERTIDE_HP of its health or more and no other call walks
// toward the nearest champion it knows of, so the half minute of spells
// finds a fight. A weaker bot keeps to its own way: walking a strong foe's
// last sighting only to give it room again would hold it at the edge of
// sight for the whole storm. What it knows is fog-honest: its team's fresh
// sightings (Observation.lastSeen) and the takedowns that rang out
// (ObsRoyale.clamors), both inside the light. Never in a bout.

import { dist, type Vec3 } from '../../geo';
import { insideCap } from '../dusk';
import { CLAMOR_S } from '../types';
import { p3, type Sense } from './sense';

// How far a bot walks for the storm: past it, the half minute is over
// before it arrives (30 s at the roster's pace is about 110 m).
export const FEVERTIDE_SEEK_M = 80;
// A point this close is where the bot stands: nothing to walk to.
export const FEVERTIDE_HERE_M = 4;
// The health a bot walks toward the storm's fights with.
export const FEVERTIDE_HP = 0.6;
// A sighting older than this is no longer where the champion stands (the
// observation keeps them four seconds; this holds whatever it keeps).
export const FEVERTIDE_SEEN_S = 4;

// The nearest point the bot knows a champion stands at from the
// Fevertide's call to its end, or null.
export function fevertideSeek(sense: Sense): Vec3 | null {
  if (sense.bout || sense.r.fevertide === undefined) return null;
  if (sense.obs.time >= sense.r.fevertide || sense.s.hpFrac < FEVERTIDE_HP) return null;
  let best: Vec3 | null = null;
  let bestD = FEVERTIDE_SEEK_M;
  const weigh = (at: Vec3) => {
    if (sense.now.radius > 0 && !insideCap(sense.now, at)) return;
    const d = dist(sense.me, at);
    if (d < FEVERTIDE_HERE_M || d > bestD) return;
    best = at;
    bestD = d;
  };
  for (const rec of sense.obs.lastSeen ?? []) {
    if (rec.y !== undefined && sense.obs.time - rec.at < FEVERTIDE_SEEN_S) weigh(p3(rec));
  }
  for (const c of sense.r.clamors ?? []) {
    if (sense.obs.time - c.at < CLAMOR_S) weigh(p3(c));
  }
  return best;
}
