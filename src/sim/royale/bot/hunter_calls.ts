// How a house bot plays The Hunt (docs/design/thornfray.md), on either side
// of it, off what everyone is told: who hunts or is about to, where that one
// stands, the hunted to one another; and to the hunter what its own eyes find
// and where the nearest of the others is.
//
// The hunted run. While a champion is about to hunt they scatter from it, and
// for its first seconds nobody goes near it. They run from it when it comes,
// slowing it if they can, toward the others when that is no way past it, and
// gather out of its reach. Enough of them together turn on it, a few at once
// (bout_skills.ts PACK_*), as do those beside one it has just caught, or
// anyone near once it is low; the rest keep out of it for the next moment.
// Then the fight block decides as in any fight.
//
// The hunter goes for the nearest alone or weakest it sees (fight.ts
// pickTarget), walks away from more than it can take, and else to where it is
// told the nearest one stands.

import {
  CAUGHT_NEAR_M,
  FRESH_S,
  KEEP_M,
  PACK_BREAK,
  PACK_FINISH,
  PACK_GROWS_S,
  PACK_LEAST,
  PACK_LOW_HP,
  PACK_M,
  PACK_STRIKERS,
  PREY_MOST,
  SCATTER_M,
  WATCH_M,
} from '../../content/bots/bout_skills';
import type { BoutBots } from '../../content/bouts/types';
import { dist, heading, type Vec3 } from '../../geo';
import type { ObsUnit } from '../../policy';
import type { Rng } from '../../rng';
import { depthInside, insideCap } from '../dusk';
import { along } from '../layout';
import type { BoutErrand } from './bout_calls';
import { awayPoint, controlCast, crowdOf, escapeCast } from './fight';
import { p3, type Sense } from './sense';
import { holdStill, intoCap, moveTo } from './travel';

// A run is chosen among this many ways, this far ahead.
const WAYS = 16;
const RUN_M = 9;
// How far inside the yard a run ends and the others are joined, meters: a
// walk along the edge itself bends out of the light, where the bot is turned
// back at once, and it stood there going to and fro.
const EDGE_M = 6;
// The hunter this near, a champion alone slows it, and spends its way out.
const SLOW_M = 6.5;
const PRESSED_M = 7;
// Champions this near the hunter are at it.
const AT_IT_M = 9;

const TAU = Math.PI * 2;

function near(units: readonly ObsUnit[], at: Vec3, m: number): number {
  return units.filter((u) => dist(p3(u), at) <= m).length;
}

function hunterSeen(sense: Sense): ObsUnit | null {
  return sense.enemies.find((e) => e.id === sense.hunter) ?? null;
}

// The way to run from `danger`: the one that ends farthest from it, inside
// the yard, `drawn` adding what else the bot wants of the place, a turn from
// the way it already runs costing a little so it does not dither.
export function runFrom(sense: Sense, danger: Vec3, drawn: (p: Vec3) => number): Vec3 {
  const R = sense.layout.radius;
  const going = sense.s.dest ? p3(sense.s.dest) : null;
  let best = sense.me;
  let bestScore = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < WAYS; i++) {
    const way = heading(sense.me, (TAU * i) / WAYS) as Vec3;
    const p = along(sense.me, way, RUN_M, R);
    const edge = depthInside(sense.now, p) - EDGE_M;
    const halfway = along(sense.me, way, RUN_M / 3, R);
    const score =
      dist(p, danger) +
      dist(halfway, danger) +
      Math.min(0, edge) * 4 +
      drawn(p) -
      (going ? Math.min(6, dist(p, going)) * 0.3 : 0);
    if (score > bestScore) {
      best = p;
      bestScore = score;
    }
  }
  return best;
}

// Away from the others too, so the hunter has to choose.
function spread(sense: Sense, p: Vec3): number {
  const beside = sense.allies.find((a) => a.id !== sense.rising);
  return beside ? Math.min(12, dist(p, p3(beside))) : 0;
}

// Toward the nearest of the others the bot is not with yet and the hunter is
// not at.
function together(sense: Sense, hunter: Vec3, p: Vec3): number {
  const to = sense.allies.find(
    (a) => dist(sense.me, p3(a)) > 5 && dist(p3(a), hunter) > PRESSED_M + 3,
  );
  return to ? -Math.min(30, dist(p, p3(to))) * 0.5 : 0;
}

// Whether the hunter has just caught one of the others near the bot: it lies
// where it fell until it comes back.
export function caughtBeside(sense: Sense): boolean {
  return sense.obs.units.some(
    (u) =>
      u.friendly &&
      u.kind === 'champion' &&
      u.hpFrac <= 0 &&
      dist(sense.me, p3(u)) <= CAUGHT_NEAR_M,
  );
}

// The champions that go at the hunter when it is time, by unit id: those
// nearest it, a few of them (bout_skills.ts), the ones too hurt left out.
// Each bot works out the same ones from the same sight.
export function strikers(sense: Sense, hunter: ObsUnit, floor: number): ReadonlySet<number> {
  const at = p3(hunter);
  const all = [
    { id: sense.s.id, hpFrac: sense.s.hpFrac, d: dist(sense.me, at) },
    ...sense.allies.map((a) => ({ id: a.id, hpFrac: a.hpFrac, d: dist(p3(a), at) })),
  ];
  const fit = all.filter((c) => c.hpFrac >= floor).sort((a, b) => a.d - b.d || a.id - b.id);
  const more = Math.floor((sense.obs.time - sense.huntAt) / PACK_GROWS_S);
  const most = hunter.hpFrac < PACK_LOW_HP ? PACK_FINISH : PACK_STRIKERS + more;
  return new Set(fit.slice(0, most).map((c) => c.id));
}

// Whether the bot goes at the hunter now.
export function turnsOnIt(sense: Sense, hunter: ObsUnit, floor: number): boolean {
  const low = hunter.hpFrac < PACK_LOW_HP;
  if (!strikers(sense, hunter, low ? 0 : floor).has(sense.s.id)) return false;
  if (low) return true;
  if (caughtBeside(sense)) return true;
  const atIt = near(sense.allies, p3(hunter), AT_IT_M);
  if (atIt + 1 >= PACK_BREAK && dist(sense.me, p3(hunter)) <= PACK_M) return true;
  if (sense.obs.time - sense.huntAt < FRESH_S) return false;
  return near(sense.allies, sense.me, PACK_M) + 1 >= PACK_LEAST;
}

// What comes before the fight block (bout_calls.ts boutStep).
export function hunterStep(sense: Sense, bots: BoutBots, rng: Rng): BoutErrand | null {
  if (sense.rising !== null) {
    if (sense.rising === sense.s.id) return { why: 'hunter-rise', action: holdStill(sense) };
    const riser = sense.allies.find((a) => a.id === sense.rising);
    if (!riser || dist(sense.me, p3(riser)) > SCATTER_M) return null;
    const to = runFrom(sense, p3(riser), (p) => spread(sense, p));
    return { why: 'hunted-scatter', action: moveTo(sense, to) };
  }
  if (sense.hunter === null) return null;
  if (sense.hunting) {
    const seen = sense.enemies;
    if (seen.length === 0 || Math.min(...seen.map((e) => crowdOf(sense, e))) + 1 < PREY_MOST) {
      return null;
    }
    return { why: 'hunter-leave', action: moveTo(sense, awayPoint(sense, RUN_M)) };
  }
  const hunter = hunterSeen(sense);
  if (!hunter || turnsOnIt(sense, hunter, bots.floor)) return null;
  const at = p3(hunter);
  const d = dist(sense.me, at);
  const after = sense.r.bout?.chased === true;
  if (d > KEEP_M && !(after && d <= WATCH_M)) return null;
  if (after && d <= SLOW_M) {
    const slow = controlCast(sense, hunter, rng);
    if (slow) return { why: 'hunted-slow', action: slow };
    const out = d <= PRESSED_M ? escapeCast(sense) : null;
    if (out) return { why: 'hunted-escape', action: out };
  }
  const to = runFrom(sense, at, (p) => together(sense, at, p));
  return { why: 'hunted-flee', action: moveTo(sense, to) };
}

// `search`: where the sweep of the yard goes next (bout_calls.ts sweepGoal).
export function hunterCall(
  sense: Sense,
  bots: BoutBots,
  search: (sense: Sense, reach: number) => Vec3 | null,
): BoutErrand | null {
  if (sense.hunting) {
    const seen = sense.enemies.find((e) => insideCap(sense.now, p3(e)));
    if (seen) return { why: 'hunter-press', action: moveTo(sense, p3(seen)) };
    const told = sense.r.bout?.prey;
    const goal = told && insideCap(sense.now, p3(told)) ? p3(told) : search(sense, bots.reach);
    return goal ? { why: 'hunter-chase', action: moveTo(sense, goal) } : null;
  }
  const hunter = hunterSeen(sense);
  if (!hunter) return { why: 'hunted-wait', action: holdStill(sense) };
  const at = p3(hunter);
  if (turnsOnIt(sense, hunter, bots.floor) && insideCap(sense.now, at)) {
    return { why: 'hunted-press', action: moveTo(sense, at) };
  }
  // Out of its reach: with the others, well clear of it while it is fresh.
  if (near(sense.allies, sense.me, PACK_M) + 1 < PACK_LEAST) {
    const clear = sense.obs.time - sense.huntAt < FRESH_S ? SCATTER_M : KEEP_M;
    const to = sense.allies.find(
      (a) =>
        dist(sense.me, p3(a)) > PACK_M / 2 &&
        dist(p3(a), at) > clear &&
        depthInside(sense.now, p3(a)) >= EDGE_M,
    );
    if (to) {
      return { why: 'hunted-gather', action: moveTo(sense, p3(to)) };
    }
  }
  // Nobody to join from here: in from the edge, where the others can.
  if (depthInside(sense.now, sense.me) < EDGE_M) {
    const inside = intoCap(sense, sense.now, EDGE_M + 2);
    if (dist(inside, at) > KEEP_M) return { why: 'hunted-gather', action: moveTo(sense, inside) };
  }
  return { why: 'hunted-wait', action: holdStill(sense) };
}
