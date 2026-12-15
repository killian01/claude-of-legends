// The bout errands (ADR 0035; docs/design/thornfray.md, How a bot plays a
// bout): what a kind's bots walk to once the fight is decided, one entry
// per errand, named by the kind's data (BoutBots.errand) and read off the
// observation alone. The brain (brain.ts) asks the kind's errand only after
// its whole fight block, where the planet's calls are asked: a bot with an
// enemy in sight decides that fight by its odds first, every time, and
// only a bot that passed on it walks on. Starglean's bots glean (gleanCall),
// Lastwick's hunt (huntCall): with no enemy in sight they sweep the light
// toward what their own sight has not taken in (royale/bouts/sweep.ts). In
// a bout the planet's Respawn Seedfall errand never runs, so no errand
// walks a bot past a fight. One rule is asked before the fight block,
// beside the held opening it begins (beginHeldOpening): a landed
// Seedfall's cache a step away, for a bot no enemy is striking. Numbers
// are data (content/bots/bout_skills.ts).

import {
  CLAIM_SETTLE_SHARE,
  GLEAN_BESIDE_M,
  GLEAN_GOLDEN_M,
  GLEAN_LIT_MARGIN_S,
  GLEAN_SEEDFALL_M,
  GLEAN_STEP_IN_M,
  GLOW_SETTLE_SHARE,
  HUNT_CACHE_M,
  HUNT_LIT_MARGIN_S,
  HUNT_STALE_S,
  MAUL_WAIT_M,
  WREST_KEEP_DEPTH_M,
} from '../../content/bots/bout_skills';
import type { BoutBots } from '../../content/bouts/types';
import { dist, type Vec3 } from '../../geo';
import type { Action, ObsCache, ObsSeedfall } from '../../policy';
import { cacheOpenS, cacheReachM, openingHeld } from '../caches';
import { depthInside, insideCap } from '../dusk';
import { isGraced } from './fight';
import { p3, type Sense } from './sense';
import {
  approachSeedfall,
  duskMarginOf,
  holdStill,
  lootCache,
  moveTo,
  pickCache,
  SAFE_DEPTH_M,
  secondsToDarkAt,
  seedfallCache,
  walkVia,
} from './travel';

// Whether the light holds a point for `seconds` more, as far as the
// schedule shows: in the light now, two meters deep, and still lit that
// long. What an errand's goal asks of its ground: the walk there, the
// opening and GLEAN_LIT_MARGIN_S. The planet's safe ground (travel.ts
// safeGround) asks the next cap of every goal from 25 s before a closing:
// with it in this one's place, a first burst's seed placed in the
// Thornyard's light past the next cap was walked to by nobody for a
// minute, and two bouts in twelve left a seed unopened at the clock
// (match seeds 1 to 12, bout 1 of a pool of Starglean alone).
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

// How many enemies in sight stand nearer a point than the bot: the bot's
// rank in the race to it as far as its own sight shows.
export function raceRank(sense: Sense, at: Vec3): number {
  const mine = dist(sense.me, at);
  let n = 0;
  for (const e of sense.enemies) if (dist(p3(e), at) < mine) n++;
  return n;
}

// The called Seedfall the bot races for, within `reach` and its seed lit
// until the bot would have opened it (litFor): the one it ranks best in
// the race to (raceRank), then the nearest, then the lower id; null when
// none. Held to the nearest alone, the eight crowded a burst's nearest
// seeds, and two bouts in twelve left its third unopened at the clock
// (the same twelve as litFor's); by the race, none.
export function calledSeedfall(sense: Sense, reach: number): ObsSeedfall | null {
  let best: ObsSeedfall | null = null;
  let bestRank = Number.POSITIVE_INFINITY;
  let bestD = Number.POSITIVE_INFINITY;
  for (const sf of sense.r.seedfalls ?? []) {
    const at = p3(sf);
    const d = dist(sense.me, at);
    if (d > reach) continue;
    const wait = sf.landed ? 0 : sf.landsAt - sense.obs.time;
    const busyS = Math.max(walkS(sense, at), wait) + cacheOpenS({ kind: 'seedfall' });
    if (!litFor(sense, at, busyS + GLEAN_LIT_MARGIN_S)) continue;
    const rank = raceRank(sense, at);
    const better =
      rank < bestRank ||
      (rank === bestRank && (d < bestD || (d === bestD && best !== null && sf.id < best.id)));
    if (!better) continue;
    best = sf;
    bestRank = rank;
    bestD = d;
  }
  return best;
}

// How much nearer a cache weighs by what it counts: a golden one
// GLEAN_GOLDEN_M, a Seedfall's GLEAN_SEEDFALL_M.
function cacheWorthM(c: ObsCache): number {
  if (c.kind === 'seedfall') return GLEAN_SEEDFALL_M;
  return c.golden ? GLEAN_GOLDEN_M : 0;
}

// The cache the glean errand walks to: the nearest standing one within
// `reach`, lit until the bot would have opened it (litFor), weighed by
// what it counts, none an enemy in sight stands within GLEAN_BESIDE_M of;
// an enemy farther off is raced for it. Null when none.
export function gleanCache(sense: Sense, reach: number): ObsCache | null {
  let best: ObsCache | null = null;
  let bestD = Number.POSITIVE_INFINITY;
  for (const c of sense.r.caches) {
    const mine = dist(sense.me, c);
    if (mine > reach) continue;
    const busyS = walkS(sense, c) + cacheOpenS({ kind: c.kind ?? 'plain' });
    if (!litFor(sense, c, busyS + GLEAN_LIT_MARGIN_S)) continue;
    const d = mine - cacheWorthM(c);
    if (d > bestD || (d === bestD && best !== null && c.id > best.id)) continue;
    if (sense.enemies.some((e) => dist(p3(e), c) <= GLEAN_BESIDE_M)) continue;
    best = c;
    bestD = d;
  }
  return best;
}

// Starglean's errand: from the kind's health floor, to the nearest called
// Seedfall within its reach (the whole Thornyard), standing off its impact
// until it lands, then its cache; else to the nearest cache worth taking
// (gleanCache). Under the floor, none: the brain's own loot and its odds
// decide, as ever. A Seedfall cache's opening, once begun, is held by the
// brain's held opening (brain.ts heldOpening), Respawn's own rule.
export function gleanCall(sense: Sense, bots: BoutBots): BoutErrand | null {
  if (sense.s.hpFrac < bots.floor) return null;
  const sf = calledSeedfall(sense, bots.reach);
  if (sf) {
    return { why: 'glean-seedfall', action: approachSeedfall(sense, sf, seedfallCache(sense, sf)) };
  }
  const c = gleanCache(sense, bots.reach);
  return c ? { why: 'glean-cache', action: lootCache(sense, c) } : null;
}

// How far inside a cache's reach the bot must stand to begin it.
export const BEGIN_REACH_SLACK_M = 0.3;

// The held opening begun (docs/design/thornfray.md: a bot holds a Seedfall
// cache's opening as the held opening allows): in a bout, a bot no enemy
// struck in the last two seconds, within GLEAN_STEP_IN_M of a landed
// Seedfall's cache whose opening is held (Respawn's, caches.ts
// openingHeld) and that no other champion opens as far as it sees, steps
// into its reach and holds still there to begin it. Begun, it is the
// brain's held opening (brain.ts heldOpening): it never changes hands while
// the bot keeps the reach, and the bot hits back from there at whoever
// strikes it. Asked before the fight block like the held opening; a bot
// struck answers first. Without it the champions at a landed seed fought
// and chased each other around it, one seed for fifty seconds, and nine
// bouts in twelve left a seed unopened at the clock (the same twelve as
// litFor's); with it, none.
export function beginHeldOpening(sense: Sense): BoutErrand | null {
  const r = sense.r;
  if (!sense.bout || r.opening || sense.struck) return null;
  let best: ObsCache | null = null;
  let bestD = GLEAN_STEP_IN_M;
  for (const sf of r.seedfalls ?? []) {
    if (!sf.landed || (sf.opener && sf.opener.id !== sense.s.id)) continue;
    const c = seedfallCache(sense, sf);
    if (!c || !openingHeld({ kind: c.kind ?? 'seedfall' }, r.variant)) continue;
    const d = dist(sense.me, c);
    if (d > bestD || (d === bestD && best !== null && c.id > best.id)) continue;
    if (!litFor(sense, c, walkS(sense, c) + cacheOpenS({ kind: 'seedfall' }))) continue;
    best = c;
    bestD = d;
  }
  if (!best) return null;
  if (bestD <= cacheReachM({ kind: 'seedfall' }) - BEGIN_REACH_SLACK_M) {
    return { why: 'begin-opening', action: holdStill(sense) };
  }
  return { why: 'step-in', action: moveTo(sense, p3(best)) };
}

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

// Where the hunt sweeps next (Lastwick's errand): of the Thornyard's
// lookouts the seat remembers (ObsBout.sweep, bouts/sweep.ts), within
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

// Lastwick's errand, the hunt: a bot with no enemy in sight opens a cache
// within HUNT_CACHE_M first (pickCache: on safe ground, a golden one
// counted 10 m nearer), then sweeps the lit Thornyard toward what it has
// not seen (sweepGoal), so a champion hiding is found the way a person
// finds one: by looking, the bushes from inside. Its memory is its own
// sight's and nothing else's. With an enemy in sight, or under the kind's
// floor, none: the fight block has decided, and the brain's own walk goes
// on.
export function huntCall(sense: Sense, bots: BoutBots): BoutErrand | null {
  if (sense.enemies.length > 0 || sense.s.hpFrac < bots.floor) return null;
  const c = pickCache(sense, HUNT_CACHE_M);
  if (c) return { why: 'hunt-cache', action: lootCache(sense, c) };
  const goal = sweepGoal(sense, bots.reach);
  return goal ? { why: 'hunt', action: walkVia(sense, goal) } : null;
}

// Emberstray's errand, the tend: from the kind's health floor, to the
// glow (its 'circle' goal, goal_emberstray.ts) within the kind's reach,
// to its heart until the bot stands within GLOW_SETTLE_SHARE of its
// radius from it, and held there; as the glow drifts the bot steps after
// it. The glow always stands in the light, so the walk never leaves it.
// With an enemy in sight the fight block has already decided: a bot that
// fights fights; one that passed on the fight is given room by the brain
// first (brain.ts give-room) and comes back to the Glow once it has it.
export function tendCall(sense: Sense, bots: BoutBots): BoutErrand | null {
  if (sense.s.hpFrac < bots.floor) return null;
  const glow = (sense.r.bout?.goals ?? []).find((g) => g.shape === 'circle');
  if (!glow) return null;
  const at = p3(glow);
  const d = dist(sense.me, at);
  if (d > bots.reach) return null;
  if (d <= glow.radius * GLOW_SETTLE_SHARE) {
    return { why: 'tend-hold', action: holdStill(sense) };
  }
  return { why: 'tend', action: moveTo(sense, at) };
}

// Mauldrum's errand: from the kind's health floor, the Voidmaul within
// `reach`. Standing and in sight, it is struck; called and not yet risen
// (or out of sight), the bot walks to its ring and waits within
// MAUL_WAIT_M of it. Null once it has fallen, so the bot goes on to the
// brain's caches and its roam. Asked after the fight block, so a bot with
// an enemy in reach has already fought it when its odds say so.
export function maulCall(sense: Sense, bots: BoutBots): BoutErrand | null {
  if (sense.s.hpFrac < bots.floor) return null;
  const rising = (sense.r.risings ?? []).find((r) => r.kind === 'voidmaul');
  if (!rising) return null;
  const at = p3(rising);
  const d = dist(sense.me, at);
  if (d > bots.reach) return null;
  const body = rising.up ? sense.neutrals.find((n) => n.kind === 'creature') : undefined;
  if (body) return { why: 'maul', action: { kind: 'attack', targetId: body.id } };
  if (d <= MAUL_WAIT_M) return { why: 'maul-wait', action: holdStill(sense) };
  return { why: 'maul-walk', action: moveTo(sense, at) };
}

// Seedwrest's errand, the wrest: from the kind's health floor, to the
// Sunpith (its 'carrier' goal, goal_seedwrest.ts) within the kind's reach.
// Lying loose in the light, the bot walks onto it; lying in the dark, it is
// left to go home. Carried by an enemy in sight, the
// bot strikes the carrier; out of sight, it walks to where the carrier
// stands (every champion sees the Sunpith, as a person does). Carried by the
// bot itself, it holds still WREST_KEEP_DEPTH_M deep in the light, else
// walks toward the light's heart. Asked after the fight block, so a
// carrier with an enemy in reach has already fought it when its odds say
// so, and a bot that passed on that fight was given room first.
export function wrestCall(sense: Sense, bots: BoutBots): BoutErrand | null {
  if (sense.s.hpFrac < bots.floor) return null;
  const pith = (sense.r.bout?.goals ?? []).find((g) => g.shape === 'carrier');
  if (!pith) return null;
  const at = p3(pith);
  if (pith.holder === sense.s.id) {
    if (insideCap(sense.now, sense.me) && depthInside(sense.now, sense.me) >= WREST_KEEP_DEPTH_M) {
      return { why: 'wrest-keep', action: holdStill(sense) };
    }
    return { why: 'wrest-home', action: moveTo(sense, sense.now.center) };
  }
  if (dist(sense.me, at) > bots.reach) return null;
  // A Sunpith lying out in the dark is left: it goes home to the light
  // ten seconds later, and a walk toward it would only fight the bot's
  // own way back from the burning. With the light out, nowhere is lit.
  if (pith.holder === null) {
    if (sense.now.radius > 0 && !insideCap(sense.now, at)) return null;
    return { why: 'wrest-take', action: moveTo(sense, at) };
  }
  const carrier = sense.enemies.find((e) => e.id === pith.holder);
  if (carrier) return { why: 'wrest-strike', action: { kind: 'attack', targetId: carrier.id } };
  return { why: 'wrest-chase', action: moveTo(sense, at) };
}

// Cairnhold's errand, the claim (Sapchase's too, on its one Sapwell): from the kind's health floor, to the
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

// Wreathfall's errand, the crown: from the kind's health floor, after the
// enemy wearing the Gildwreath (its 'carrier' goal, goal_wreathfall.ts)
// within the kind's reach: struck in sight, walked to out of it (every
// champion sees who wears it, as a person does). A wearer out in the dark
// is not followed into the burning while there is light, and one in its
// return's grace is not struck (the strike would be wasted). With nobody
// to chase (none wears it yet, the bot does, or it is out of reach in the
// dark), the hunt (huntCall), so a bot
// always goes looking for the next takedown. Asked after the fight block,
// so a bot with another enemy in reach has fought it when its odds say so.
export function crownCall(sense: Sense, bots: BoutBots): BoutErrand | null {
  if (sense.s.hpFrac < bots.floor) return null;
  const wreath = (sense.r.bout?.goals ?? []).find((g) => g.shape === 'carrier');
  if (wreath && wreath.holder !== null && wreath.holder !== sense.s.id) {
    const at = p3(wreath);
    const lit = sense.now.radius <= 0 || insideCap(sense.now, at);
    if (lit && dist(sense.me, at) <= bots.reach) {
      const wearer = sense.enemies.find((e) => e.id === wreath.holder);
      if (wearer && !isGraced(sense, wearer.id)) {
        return { why: 'crown-strike', action: { kind: 'attack', targetId: wearer.id } };
      }
      if (!wearer) return { why: 'crown-chase', action: moveTo(sense, at) };
    }
  }
  return huntCall(sense, bots);
}

// Every errand a kind may name, by its id.
export const BOUT_CALLS: Readonly<Record<string, BoutCall>> = {
  glean: gleanCall,
  hunt: huntCall,
  tend: tendCall,
  maul: maulCall,
  wrest: wrestCall,
  claim: claimCall,
  crown: crownCall,
};

// The errand the bout's kind names, asked for this slot; null on the
// planet, for a kind with none, or when it has nothing to ask.
export function boutCall(sense: Sense): BoutErrand | null {
  const bots = sense.bout;
  if (!bots || bots.errand === null || !Object.hasOwn(BOUT_CALLS, bots.errand)) return null;
  return BOUT_CALLS[bots.errand]!(sense, bots);
}
