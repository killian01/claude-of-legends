// How a house bot goes with its side (docs/design/thornfray.md: bots play
// every rule a person plays), in a round with sides. Asked where the errands
// are asked, after the whole fight block (brain.ts), so a bot in reach of an
// enemy it can fight fights it. What a person reads off the screen, no more:
// where its allies stand (a side shares its sight), whom they see, and the
// ally the side goes with (ObsRoyale.anchor, royale/bouts/sides.ts
// sideLeads).
//
// In order: under its health floor it falls back to its allies and heals;
// an ally in a fight it would help win is joined, wherever it is; a fight
// it would not turn is waited out beside an ally clear of it, so a side
// that is outnumbered never sends its fallen back one by one; then it goes
// with its lead, and the lead, once SIDE_GROUP of them stand together,
// walks to the nearest enemy its side sees, else, in turn by the round's
// clock, to the yard's heart, where the two halves meet, and out from it to
// sweep the yard: left to sweep alone two sides walked round each other for
// minutes.

import {
  SIDE_BEAT_S,
  SIDE_CLEAR_M,
  SIDE_FIGHT_M,
  SIDE_FOLLOW_M,
  SIDE_GROUP,
  SIDE_JOIN_ODDS,
  SIDE_MEET_S,
  SIDE_NEAR_M,
  STATURE_JOIN,
} from '../../content/bots/bout_skills';
import type { BoutBots } from '../../content/bouts/types';
import { dist, type Vec3 } from '../../geo';
import type { ObsUnit } from '../../policy';
import { insideCap } from '../dusk';
import type { BoutErrand } from './bout_calls';
import { awayPoint, isGraced, weigh } from './fight';
import { p3, type Sense } from './sense';
import { holdStill, moveTo } from './travel';

function around(units: readonly ObsUnit[], at: Vec3, within: number): ObsUnit[] {
  return units.filter((u) => dist(p3(u), at) <= within);
}

// The bot's side's share of the strength around a point, the bot counted
// as if it stood there: 0.5 an even fight.
export function sideOdds(sense: Sense, at: Vec3): number {
  let own = weigh(sense, sense.s);
  for (const a of around(sense.allies, at, SIDE_FIGHT_M)) own += weigh(sense, a);
  let other = 0;
  for (const e of around(sense.enemies, at, SIDE_FIGHT_M)) other += weigh(sense, e);
  return own + other > 0 ? own / (own + other) : 0.5;
}

// The odds a bot asks of a fight its side is in at a point: fewer for the
// strongest ally there, who has the most to lose.
export function joinOdds(sense: Sense, at: Vec3): number {
  let most = 0;
  for (const a of around(sense.allies, at, SIDE_FIGHT_M)) most = Math.max(most, a.stature ?? 0);
  return SIDE_JOIN_ODDS - STATURE_JOIN * most;
}

// The enemy of the nearest fight an ally is in: one its side sees, in the
// light and out of its Grace, with an ally within SIDE_FIGHT_M of it.
export function allyFight(sense: Sense): ObsUnit | null {
  for (const e of sense.enemies) {
    const at = p3(e);
    if (isGraced(sense, e.id) || !insideCap(sense.now, at)) continue;
    if (around(sense.allies, at, SIDE_FIGHT_M).length > 0) return e;
  }
  return null;
}

// Back from a fight: to the nearest ally with no enemy within SIDE_CLEAR_M,
// else away from the enemies, else held where the bot stands.
export function fallBack(sense: Sense, why: string): BoutErrand {
  const clear = sense.allies.find((a) => around(sense.enemies, p3(a), SIDE_CLEAR_M).length === 0);
  const pressed = around(sense.enemies, sense.me, SIDE_CLEAR_M).length > 0;
  if (clear && dist(sense.me, p3(clear)) > SIDE_FOLLOW_M) {
    return { why, action: moveTo(sense, p3(clear)) };
  }
  if (pressed) return { why, action: moveTo(sense, awayPoint(sense, SIDE_FOLLOW_M)) };
  return { why, action: holdStill(sense) };
}

// Whether the round's clock calls the sides to the yard's heart now: the
// first SIDE_MEET_S of every SIDE_BEAT_S from the landing.
function meets(sense: Sense): boolean {
  return (sense.obs.time - sense.r.dropEndsAt) % SIDE_BEAT_S < SIDE_MEET_S;
}

// `search`: where the hunt's sweep goes next.
export function sideCall(
  sense: Sense,
  bots: BoutBots,
  search: (sense: Sense, reach: number) => Vec3 | null,
): BoutErrand | null {
  if (sense.s.hpFrac < bots.floor) return fallBack(sense, 'side-heal');
  const fight = allyFight(sense);
  if (fight) {
    const at = p3(fight);
    if (sideOdds(sense, at) >= joinOdds(sense, at)) {
      return { why: 'side-join', action: moveTo(sense, at) };
    }
    return fallBack(sense, 'side-wait');
  }
  const lead = sense.allies.find((a) => a.id === sense.r.anchor);
  if (lead) {
    const at = p3(lead);
    if (dist(sense.me, at) > SIDE_FOLLOW_M) {
      return { why: 'side-follow', action: moveTo(sense, at) };
    }
  }
  const together = 1 + around(sense.allies, sense.me, SIDE_NEAR_M).length;
  if (together < Math.min(SIDE_GROUP, 1 + sense.crew.size)) {
    return { why: 'side-gather', action: holdStill(sense) };
  }
  const seen = sense.enemies.find((e) => !isGraced(sense, e.id) && insideCap(sense.now, p3(e)));
  if (seen) return { why: 'side-press', action: moveTo(sense, p3(seen)) };
  const goal = meets(sense) ? sense.now.center : search(sense, bots.reach);
  return goal ? { why: 'side-hunt', action: moveTo(sense, goal) } : null;
}
