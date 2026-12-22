// The bout errands (ADR 0035): what a kind's bots walk to once the fight is
// decided, one entry per errand, named by the kind's data (BoutBots.errand)
// and read off the observation alone. The brain (brain.ts) asks the kind's
// errand only after its whole fight block, where the planet's calls are
// asked: a bot with an enemy in sight decides that fight by its odds first,
// every time, and only a bot that passed on it walks on. Numbers are data
// (content/bots/bout_skills.ts).

import {
  CLAIM_SETTLE_SHARE,
  HUNT_LIT_MARGIN_S,
  HUNT_STALE_S,
} from '../../content/bots/bout_skills';
import type { BoutBots } from '../../content/bouts/types';
import { dist, type Vec3 } from '../../geo';
import type { Action } from '../../policy';
import { depthInside, insideCap } from '../dusk';
import { p3, type Sense } from './sense';
import { sideCall } from './side_calls';
import { duskMarginOf, holdStill, moveTo, SAFE_DEPTH_M, secondsToDarkAt, walkVia } from './travel';

// Whether the light holds a point for `seconds` more, as far as the
// schedule shows: in the light now, two meters deep, and still lit that
// long. The planet's safe ground (travel.ts safeGround) asks the next cap
// of every goal from 25 s before a closing, too much of a yard this small.
export function litFor(sense: Sense, p: Vec3, seconds: number): boolean {
  if (!insideCap(sense.now, p) || depthInside(sense.now, p) < 2) return false;
  return secondsToDarkAt(sense, p) > seconds;
}

// Seconds of walking to `p` at the bot's own speed.
function walkS(sense: Sense, p: Vec3): number {
  return dist(sense.me, p) / Math.max(1, sense.speed);
}

// What an errand asks this slot: the action, and why (the report counts
// it; the bot never reads it).
export interface BoutErrand {
  why: string;
  action: Action;
}

export type BoutCall = (sense: Sense, bots: BoutBots) => BoutErrand | null;

// Seconds the bot would need from `p` back into the Dusk's next cap with
// its margin, as beatDusk (travel.ts) asks of where it stands: a lookout in
// the band is worth walking to only while the light holds it that much
// longer, or the walk there is turned back at once.
export function backS(sense: Sense, p: Vec3): number {
  const next = sense.next;
  if (!next) return 0;
  const out = SAFE_DEPTH_M - depthInside(next, p);
  return out > 0 ? out / Math.max(1, sense.speed) + duskMarginOf(sense) : 0;
}

// Where the hunt sweeps next: of the yard's lookouts the seat remembers
// (ObsBout.sweep, bouts/sweep.ts), within
// `reach` and lit until the bot would have stood there HUNT_LIT_MARGIN_S
// and walked back into the next cap (litFor, backS), one it has not seen
// for HUNT_STALE_S or never: the nearest inside the Dusk's next cap first
// (the ground the light keeps), then the nearest in the band it takes
// next; when it has seen every lit one since, the one it saw longest ago,
// then the nearest; ties to the lower index. Only ground the light holds
// is asked, so the sweep closes on the light's heart as the Dusk does.
// Null when no lookout is lit.
export function sweepGoal(sense: Sense, reach: number): Vec3 | null {
  const now = sense.obs.time;
  const next = sense.next;
  let best: Vec3 | null = null;
  // 0 a stale lookout inside the next cap, 1 a stale one in the band, 2
  // one seen since.
  let bestTier = 3;
  let bestSeen = Number.POSITIVE_INFINITY;
  let bestD = Number.POSITIVE_INFINITY;
  for (const p of sense.r.bout?.sweep ?? []) {
    const at = p3(p);
    const d = dist(sense.me, at);
    if (d > reach) continue;
    const stale = p.seen === null || now - p.seen >= HUNT_STALE_S;
    const tier = !stale ? 2 : next && !insideCap(next, at) ? 1 : 0;
    if (tier > bestTier) continue;
    const seen = stale ? Number.NEGATIVE_INFINITY : p.seen!;
    if (tier === bestTier && (seen > bestSeen || (seen === bestSeen && d >= bestD))) continue;
    if (!litFor(sense, at, walkS(sense, at) + backS(sense, at) + HUNT_LIT_MARGIN_S)) continue;
    best = at;
    bestTier = tier;
    bestSeen = seen;
    bestD = d;
  }
  return best;
}

// The hunt: a bot with no enemy in sight sweeps the lit yard toward what it
// has not seen (sweepGoal), so a champion hiding is found the way a person
// finds one: by looking, the bushes from inside. Its memory is its own
// sight's and nothing else's. With an enemy in sight, or under the kind's
// floor, none: the fight block has decided, and the brain's own walk goes
// on.
export function huntCall(sense: Sense, bots: BoutBots): BoutErrand | null {
  if (sense.enemies.length > 0 || sense.s.hpFrac < bots.floor) return null;
  const goal = sweepGoal(sense, bots.reach);
  return goal ? { why: 'hunt', action: walkVia(sense, goal) } : null;
}

// The claim (no kind names it yet): from the kind's health floor, to the
// nearest cairn (its 'circle' goals, goal_cairnhold.ts) within the kind's
// reach that is not the bot's own, to its heart until the bot stands within
// CLAIM_SETTLE_SHARE of its radius from it, and held there until it is
// claimed; holding all three, the bot guards the nearest the same way. A
// cairn out in the dark is passed over while another is lit. Asked after
// the fight block, so a bot with an enemy in its cairn has already fought
// it when its odds say so: the claim stops while two stand in it.
export function claimCall(sense: Sense, bots: BoutBots): BoutErrand | null {
  if (sense.s.hpFrac < bots.floor) return null;
  const cairns = (sense.r.bout?.goals ?? []).filter((g) => g.shape === 'circle');
  if (cairns.length === 0) return null;
  const lit = (at: Vec3) => sense.now.radius <= 0 || insideCap(sense.now, at);
  let best: { at: Vec3; radius: number; d: number; own: boolean } | null = null;
  for (const g of cairns) {
    const at = p3(g);
    const d = dist(sense.me, at);
    if (d > bots.reach) continue;
    const own = g.holder === sense.s.id;
    // Not its own before its own, lit before dark, then the nearest.
    const rank = (own ? 2 : 0) + (lit(at) ? 0 : 1);
    const bestRank = best ? (best.own ? 2 : 0) + (lit(best.at) ? 0 : 1) : 4;
    if (rank < bestRank || (rank === bestRank && best && d < best.d)) {
      best = { at, radius: g.radius, d, own };
    }
  }
  if (!best) return null;
  if (best.d <= best.radius * CLAIM_SETTLE_SHARE) {
    return { why: best.own ? 'claim-guard' : 'claim-hold', action: holdStill(sense) };
  }
  return { why: best.own ? 'claim-back' : 'claim', action: moveTo(sense, best.at) };
}

// Every errand a kind may name, by its id.
export const BOUT_CALLS: Readonly<Record<string, BoutCall>> = {
  hunt: huntCall,
  side: (sense, bots) => sideCall(sense, bots, sweepGoal),
  claim: claimCall,
};

// The errand the bout's kind names, asked for this slot; null on the
// planet, for a kind with none, or when it has nothing to ask.
export function boutCall(sense: Sense): BoutErrand | null {
  const bots = sense.bout;
  if (!bots || bots.errand === null || !Object.hasOwn(BOUT_CALLS, bots.errand)) return null;
  return BOUT_CALLS[bots.errand]!(sense, bots);
}
