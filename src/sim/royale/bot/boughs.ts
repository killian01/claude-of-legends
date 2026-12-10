// The house bot plays to its planet Bough (docs/design/planet-boughs.md):
// a Quakestep holder rides a launch pad onto an enemy, or toward where its
// call says the fight is; a Dusksap holder keeps a fight at the light's
// edge. Giantfell's call is in calls.ts (risingCall), Dusksap's reach past
// the light in fight.ts (pickTarget).

import {
  DUSKSAP_DARK_M,
  QUAKE_CALL_LAND_M,
  QUAKE_DETOUR_S,
  QUAKE_LAND_M,
  QUAKE_LONE_M,
  QUAKE_PAD_M,
} from '../../content/bots/royale_skills';
import { dist, type Vec3 } from '../../geo';
import { depthInside, insideCap } from '../dusk';
import { padSaving } from '../pads';
import type { PadSite } from '../types';
import { isGraced, royaleOdds } from './fight';
import { p3, type Sense } from './sense';

function holds(sense: Sense, id: string): boolean {
  return sense.r.grafts?.includes(id) ?? false;
}

// The nearest pad within QUAKE_PAD_M, both ends in the light, that `rides`
// accepts; null without Quakestep or without such a pad.
function quakeOnto(sense: Sense, rides: (pad: PadSite) => boolean): Vec3 | null {
  if (!holds(sense, 'quakestep')) return null;
  let best: Vec3 | null = null;
  let bestD = QUAKE_PAD_M;
  for (const pad of sense.r.pads) {
    const d = dist(sense.me, pad.at);
    if (d > bestD) continue;
    if (sense.now.radius > 0 && (!insideCap(sense.now, pad.at) || !insideCap(sense.now, pad.to))) {
      continue;
    }
    if (!rides(pad)) continue;
    best = pad.at;
    bestD = d;
  }
  return best;
}

// The pad a Quakestep holder rides onto an enemy: its landing within
// QUAKE_LAND_M of one in sight, out of its Grace, alone (no other enemy
// within QUAKE_LONE_M of the landing: the odds are read at the bot, not
// there), that the bot's odds take on at `nerve`.
export function quakePad(sense: Sense, nerve: number): Vec3 | null {
  return quakeOnto(sense, (pad) => {
    const there = sense.enemies.filter((e) => dist(p3(e), pad.to) <= QUAKE_LONE_M);
    if (there.length !== 1) return false;
    const e = there[0] as (typeof there)[number];
    return (
      !isGraced(sense, e.id) && dist(p3(e), pad.to) <= QUAKE_LAND_M && royaleOdds(sense, e) >= nerve
    );
  });
}

// The pad a Quakestep holder rides toward a call's point (a Seedfall, a
// Rising, the hunted, the Burr: where the fights are): its landing within
// QUAKE_CALL_LAND_M of the point, and the ride at most QUAKE_DETOUR_S
// slower than the walk (pads.ts padSaving).
export function quakeToward(sense: Sense, goal: Vec3): Vec3 | null {
  return quakeOnto(
    sense,
    (pad) =>
      dist(pad.to, goal) <= QUAKE_CALL_LAND_M &&
      padSaving(pad, sense.me, goal, sense.speed) >= -QUAKE_DETOUR_S,
  );
}

// A Dusksap holder at most DUSKSAP_DARK_M into the dark with an enemy in
// its chase reach no deeper than that: it stays on its fight rather than
// stepping back into the light (brain.ts, as a Rising's errand does).
export function holdsEdge(sense: Sense): boolean {
  if (!holds(sense, 'dusksap') || sense.now.radius <= 0) return false;
  if (depthInside(sense.now, sense.me) < -DUSKSAP_DARK_M) return false;
  return sense.enemies.some(
    (e) =>
      !isGraced(sense, e.id) &&
      dist(sense.me, p3(e)) <= sense.skill.chase &&
      depthInside(sense.now, p3(e)) >= -DUSKSAP_DARK_M,
  );
}
