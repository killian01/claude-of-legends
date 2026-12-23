// How a house bot plays Hold the Points (docs/design/thornfray.md), in the
// side's place of an errand (bout_calls.ts), after the whole fight block.
// Read off what everyone sees: who holds each point and who is taking it
// (ObsBout.goals), its allies wherever they stand, the enemies its side
// sees.
//
// A side splits over the points: every one standing is given one, each bot
// working out the same share for all of them (shareOut), so four never walk
// to one. A point needs its side when it is not its own, or is and an enemy
// stands at it or is taking it; one for it and one more for each enemy
// there, POINT_MOST at most, the points in the order of pointNeed. A point
// the side holds and nobody threatens needs no one: a bot that has taken
// one goes on to the next at once, and one with no point to go to joins an
// ally's fight, presses the nearest enemy its side can beat, or waits at the
// yard's heart, as near to one point as to another.

import {
  POINT_MOST,
  POINT_NEAR_M,
  POINT_SETTLE_SHARE,
  POINT_THREAT_M,
} from '../../content/bots/bout_skills';
import type { BoutBots } from '../../content/bouts/types';
import { dist, type Vec3 } from '../../geo';
import type { ObsGoal } from '../../policy';
import { insideCap } from '../dusk';
import type { BoutErrand } from './bout_calls';
import { isGraced } from './fight';
import { p3, type Sense } from './sense';
import { allyFight, fallBack, joinOdds, sideOdds } from './side_calls';
import { holdStill, moveTo } from './travel';

export interface PointNeed {
  goal: ObsGoal;
  at: Vec3;
  // How many of the side it asks for; none for one held in peace.
  need: number;
  // Lower goes first: its own under attack, then the ones to take with the
  // fewest enemies at them.
  order: number;
}

export function pointNeed(sense: Sense, goal: ObsGoal): PointNeed {
  const at = p3(goal);
  const side = sense.r.bout?.side;
  const own = goal.side === side;
  const near = own ? POINT_THREAT_M : POINT_NEAR_M;
  const there = sense.enemies.filter(
    (e) => !isGraced(sense, e.id) && dist(p3(e), at) <= near,
  ).length;
  const attacked =
    there > 0 || (goal.taking !== undefined && goal.taking !== null && goal.taking !== side);
  if (own && !attacked) return { goal, at, need: 0, order: 9 };
  const need = Math.min(POINT_MOST, there + 1);
  return { goal, at, need, order: own ? 0 : 1 + there };
}

// Which point each of the side goes to, by unit id: in turns, the points in
// order take the nearest champion left while they still need one, so every
// point that needs someone has one before any has two.
export function shareOut(sense: Sense): Map<number, PointNeed> {
  const points = (sense.r.bout?.goals ?? []).filter((g) => g.shape === 'circle');
  const needs = points
    .map((g) => pointNeed(sense, g))
    .filter((p) => p.need > 0)
    .sort((a, b) => a.order - b.order || points.indexOf(a.goal) - points.indexOf(b.goal));
  const left = new Map<number, Vec3>([[sense.s.id, sense.me]]);
  for (const a of sense.allies) left.set(a.id, p3(a));
  const out = new Map<number, PointNeed>();
  for (let turn = 1; turn <= POINT_MOST; turn++) {
    for (const p of needs) {
      if (p.need < turn || left.size === 0) continue;
      let best: number | null = null;
      let bestD = Number.POSITIVE_INFINITY;
      for (const id of [...left.keys()].sort((a, b) => a - b)) {
        const d = dist(left.get(id)!, p.at);
        if (d < bestD) {
          best = id;
          bestD = d;
        }
      }
      left.delete(best!);
      out.set(best!, p);
    }
  }
  return out;
}

// The one rule asked before the fight block: a point its side holds is being
// taken a few steps from the bot and none of its side stands in it, so the
// bot steps in, which stops it, and fights from there. Fought over from its
// edge, a point fell under the feet of those defending it.
export function stepIn(sense: Sense): BoutErrand | null {
  const side = sense.r.bout?.side;
  if (side === undefined) return null;
  for (const g of sense.r.bout?.goals ?? []) {
    if (g.side !== side || g.taking === undefined || g.taking === null) continue;
    const at = p3(g);
    const d = dist(sense.me, at);
    if (d <= g.radius || d > POINT_NEAR_M) continue;
    if (sense.allies.some((a) => dist(p3(a), at) <= g.radius)) continue;
    return { why: 'point-step-in', action: moveTo(sense, at) };
  }
  return null;
}

// A bot no point asks for.
function spare(sense: Sense): BoutErrand {
  const foe =
    allyFight(sense) ??
    sense.enemies.find((e) => !isGraced(sense, e.id) && insideCap(sense.now, p3(e)));
  if (foe && sideOdds(sense, p3(foe)) >= joinOdds(sense, p3(foe))) {
    return { why: 'point-press', action: moveTo(sense, p3(foe)) };
  }
  return { why: 'point-watch', action: moveTo(sense, sense.now.center) };
}

export function pointCall(sense: Sense, bots: BoutBots): BoutErrand | null {
  if (sense.s.hpFrac < bots.floor) return fallBack(sense, 'side-heal');
  const mine = shareOut(sense).get(sense.s.id);
  if (!mine) return spare(sense);
  const own = mine.goal.side === sense.r.bout?.side;
  if (dist(sense.me, mine.at) <= mine.goal.radius * POINT_SETTLE_SHARE) {
    return { why: own ? 'point-guard' : 'point-take', action: holdStill(sense) };
  }
  return { why: own ? 'point-defend' : 'point-go', action: moveTo(sense, mine.at) };
}
