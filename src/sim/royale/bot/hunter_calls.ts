// How a house bot plays The Hunt (docs/design/thornfray.md), on either side
// of it, off what everyone sees: the hunter wherever it stands, the hunted
// to one another, and to the hunter only what its own eyes find.
//
// The hunted: alone against the hunter there is nothing to win, so one that
// is not with enough of the others (packed) slows it if it can, gets away
// and gathers; together, or once the hunter is low, they go at it, and the
// fight block does the rest. The hunter: it goes for the nearest alone or
// weakest (fight.ts pickTarget), walks away from a crowd it cannot take, and
// with nobody in sight searches the yard.

import {
  PACK_ALONE_HP,
  PACK_CLEAR_M,
  PACK_LEAST,
  PACK_M,
  PREY_MOST,
  SIDE_FOLLOW_M,
} from '../../content/bots/bout_skills';
import type { BoutBots } from '../../content/bouts/types';
import { dirTo, dist, dot, type Vec3 } from '../../geo';
import type { ObsUnit } from '../../policy';
import type { Rng } from '../../rng';
import { insideCap } from '../dusk';
import type { BoutErrand } from './bout_calls';
import { awayPoint, controlCast, crowdOf, escapeCast, isGraced } from './fight';
import { p3, type Sense } from './sense';
import { holdStill, moveTo } from './travel';

// How far a step away goes, and how near the hunter must be for a champion
// alone to spend its way out.
const AWAY_M = 7;
const PRESSED_M = 7;

function hunterSeen(sense: Sense): ObsUnit | null {
  return sense.enemies.find((e) => e.id === sense.hunter) ?? null;
}

const count = (units: readonly ObsUnit[], at: Vec3): number =>
  units.filter((u) => dist(p3(u), at) <= PACK_M).length;

// Whether the bot goes at the hunter now: enough of them together, around it
// or around the hunter, the bot counted, or the hunter low.
export function packed(sense: Sense, hunter: ObsUnit): boolean {
  if (hunter.hpFrac < PACK_ALONE_HP) return true;
  const others = Math.max(count(sense.allies, sense.me), count(sense.allies, p3(hunter)));
  return 1 + others >= PACK_LEAST;
}

// The nearest of the others the bot is not with yet, on ground that does not
// burn and not past the hunter: closer to the bot than to it, or off to a
// side of it.
export function toGather(sense: Sense, hunter: ObsUnit | null): ObsUnit | null {
  const danger = hunter ? p3(hunter) : null;
  for (const a of sense.allies) {
    const at = p3(a);
    if (dist(sense.me, at) <= SIDE_FOLLOW_M || !insideCap(sense.now, at)) continue;
    if (danger) {
      const [there, from] = [dirTo(sense.me, at), dirTo(sense.me, danger)];
      const past = there !== null && from !== null && dot(there, from) > 0.5;
      if (past && dist(at, danger) < dist(sense.me, at) + PACK_CLEAR_M) continue;
      if (dist(at, danger) < PRESSED_M) continue;
    }
    return a;
  }
  return null;
}

function gather(sense: Sense, hunter: ObsUnit | null, why: string): BoutErrand | null {
  const to = toGather(sense, hunter);
  return to ? { why, action: moveTo(sense, p3(to)) } : null;
}

export function hunterStep(sense: Sense, rng: Rng): BoutErrand | null {
  if (sense.hunter === null) return null;
  if (sense.hunting) {
    const near = sense.enemies[0];
    if (!near || Math.min(...sense.enemies.map((e) => crowdOf(sense, e))) + 1 < PREY_MOST) {
      return null;
    }
    return { why: 'hunter-leave', action: moveTo(sense, awayPoint(sense, AWAY_M)) };
  }
  const hunter = hunterSeen(sense);
  if (!hunter || packed(sense, hunter)) return null;
  const d = dist(sense.me, p3(hunter));
  if (d > PACK_CLEAR_M) return null;
  const slow = isGraced(sense, hunter.id) ? null : controlCast(sense, hunter, rng);
  if (slow) return { why: 'hunted-slow', action: slow };
  const out = d <= PRESSED_M ? escapeCast(sense) : null;
  if (out) return { why: 'hunted-escape', action: out };
  return (
    gather(sense, hunter, 'hunted-flee') ?? {
      why: 'hunted-flee',
      action: moveTo(sense, awayPoint(sense, AWAY_M)),
    }
  );
}

// `search`: where the sweep of the yard goes next (bout_calls.ts sweepGoal).
export function hunterCall(
  sense: Sense,
  bots: BoutBots,
  search: (sense: Sense, reach: number) => Vec3 | null,
): BoutErrand | null {
  if (sense.hunting) {
    const seen = sense.enemies.find((e) => !isGraced(sense, e.id) && insideCap(sense.now, p3(e)));
    if (seen) return { why: 'hunter-press', action: moveTo(sense, p3(seen)) };
    const goal = search(sense, bots.reach);
    return goal ? { why: 'hunter-search', action: moveTo(sense, goal) } : null;
  }
  const hunter = hunterSeen(sense);
  const ready = hunter !== null && packed(sense, hunter);
  if (ready && sense.s.hpFrac >= bots.floor && insideCap(sense.now, p3(hunter))) {
    return { why: 'hunted-press', action: moveTo(sense, p3(hunter)) };
  }
  return gather(sense, hunter, 'hunted-gather') ?? { why: 'hunted-wait', action: holdStill(sense) };
}
