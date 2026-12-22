// The Thornfray's ledger (CONTEXT.md: Thornfray; ADR 0035, The ledger is in
// the sim, the chain in the host): pure over plain data, what the server,
// the headless report and the tests chain a match's rounds through.
//
// A match plays one kind for its game's number of rounds
// (content/bouts/games.ts). The yards are drawn at the start from the
// match's seed on a stream of its own: each round around the heart of a
// region the kind allows, never the region just played unless the kind
// allows no other. Then, round by round: the round's seed, the points over
// the rounds by seat index (never by unit id: each round's Sim mints its
// own), and the order of the table down to a total one.

import { BOUT_SEATS } from '../../content/bouts/match';
import type { BoutKind, BoutKindId } from '../../content/bouts/types';
import { Rng } from '../../rng';
import { REGION_IDS, type RegionId } from '../layout';
import type { HuntDone } from './goal_hunter';

// The streams the ledger draws on, each of its own: the yards, and the
// rounds' seeds.
export const BOUT_DRAW_SALT = 0x7b0a7f;
export const BOUT_SEED_SALT = 0x3f17a1;

// A round as it ended: every seat best first, by seat its count, its
// takedowns and its falls, the sides' scores when it had any, and with a
// hunter what each count was made of (goal_hunter.ts huntDone).
export interface BoutResult {
  kind: BoutKindId;
  ranking: number[];
  counts: number[];
  takedowns: number[];
  falls: number[];
  scores?: [number, number];
  hunt?: HuntDone[];
}

export interface Ledger {
  matchSeed: number;
  seats: number;
  kind: BoutKindId;
  // The region of each round's yard, in order: as many as the match plays.
  regions: RegionId[];
  results: BoutResult[];
}

// The yards of a match's rounds, drawn from its seed (see the header).
export function drawRegions(matchSeed: number, kind: BoutKind, rounds: number): RegionId[] {
  const own = kind.yard.regions;
  const allowed = own && own.length > 0 ? own : REGION_IDS;
  const rng = new Rng((matchSeed ^ BOUT_DRAW_SALT) >>> 0);
  const out: RegionId[] = [];
  for (let i = 0; i < rounds; i++) {
    const last = out[i - 1];
    const fresh = allowed.filter((r) => r !== last);
    const from = fresh.length > 0 ? fresh : allowed;
    out.push(from[rng.int(from.length)]!);
  }
  return out;
}

// A round's seed, from the match's on its own stream: the round's index-th
// draw, so every round of a match is seeded apart from every other.
export function boutSeed(matchSeed: number, index: number): number {
  const rng = new Rng((matchSeed ^ BOUT_SEED_SALT) >>> 0);
  let seed = 0;
  for (let i = 0; i <= index; i++) seed = rng.int(0x100000000);
  return seed >>> 0;
}

export function newLedger(
  matchSeed: number,
  kind: BoutKind,
  rounds: number,
  seats = BOUT_SEATS,
): Ledger {
  const regions = drawRegions(matchSeed, kind, Math.max(1, rounds));
  return { matchSeed, seats, kind: kind.id, regions, results: [] };
}

export function matchOver(ledger: Ledger): boolean {
  return ledger.results.length >= ledger.regions.length;
}

// A round ended: its result kept, its ranking checked to name every seat
// once.
export function recordBout(ledger: Ledger, result: BoutResult): void {
  if (matchOver(ledger)) throw new Error('the match is over');
  const seen = new Set(result.ranking);
  const whole =
    result.ranking.length === ledger.seats &&
    seen.size === ledger.seats &&
    result.ranking.every((s) => Number.isInteger(s) && s >= 0 && s < ledger.seats);
  if (!whole) throw new Error('a round ranks every seat once');
  ledger.results.push(result);
}

function summed(ledger: Ledger, of: (r: BoutResult, seat: number) => number): number[] {
  return Array.from({ length: ledger.seats }, (_, seat) =>
    ledger.results.reduce((a, r) => a + of(r, seat), 0),
  );
}

// The points over the rounds so far, by seat: one for each champion
// outlived, 7 for the first of eight to 0 for the last.
export function roundPoints(ledger: Ledger): number[] {
  return summed(ledger, (r, seat) => ledger.seats - 1 - r.ranking.indexOf(seat));
}

// Every seat's takedowns, and its falls, over the rounds so far.
export function matchTakedowns(ledger: Ledger): number[] {
  return summed(ledger, (r, seat) => r.takedowns[seat] ?? 0);
}
export function matchFalls(ledger: Ledger): number[] {
  return summed(ledger, (r, seat) => r.falls[seat] ?? 0);
}

// What each seat's count was made of in a match of one round with a hunter,
// null in any other.
export function matchHunt(ledger: Ledger): HuntDone[] | null {
  return ledger.regions.length === 1 ? (ledger.results[0]?.hunt ?? null) : null;
}

// What the end screen's table shows for each seat: its points over the
// rounds, or in a match of one round its count.
export function matchCounts(ledger: Ledger): number[] {
  if (ledger.regions.length > 1) return roundPoints(ledger);
  const only = ledger.results[0];
  return only ? [...only.counts] : new Array<number>(ledger.seats).fill(0);
}

// The table, best first, a total order: the most points over the rounds,
// then the better place in the last round played (always distinct), so a
// match of one round is that round's ranking.
export function standings(ledger: Ledger): number[] {
  const points = roundPoints(ledger);
  const last = ledger.results[ledger.results.length - 1];
  const place = (seat: number): number => (last ? last.ranking.indexOf(seat) : seat);
  return Array.from({ length: ledger.seats }, (_, i) => i).sort(
    (a, b) => points[b]! - points[a]! || place(a) - place(b),
  );
}

// The match's winning seat once every round is played, null before.
export function matchWinner(ledger: Ledger): number | null {
  return matchOver(ledger) ? (standings(ledger)[0] ?? null) : null;
}

// What the next round is built from, null once the match is over.
export interface NextBout {
  index: number;
  kind: BoutKindId;
  region: RegionId;
  seed: number;
}

export function nextBout(ledger: Ledger): NextBout | null {
  const index = ledger.results.length;
  const region = ledger.regions[index];
  if (region === undefined) return null;
  return { index, kind: ledger.kind, region, seed: boutSeed(ledger.matchSeed, index) };
}
