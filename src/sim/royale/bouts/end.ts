// When a round ends and how it ranks (ADR 0035; docs/design/thornfray.md):
// as soon as a seat's count reaches the kind's `scoreTo`, at its clock (its
// landing plus the kind's playS), or in a round of One life's death as soon
// as one champion stands, or none. With sides it is a side's score that
// reaches it, and never level: two sides level at the clock play on until
// one leads, OVERTIME_S at most. So do two seats level at the top of a round
// each plays for itself, the fallen coming back. Every round ranks all its seats: with
// sides the leading side's first; then the count (more is better), then the
// kind's tie-breaks in order (content/bouts/types.ts BoutTie), then the
// lower seat, so the ranking is total. The ranking is taken once, on the
// round's last counting tick, and stands RESULT_S seconds while the sim
// plays on (settleBout).

import { OVERTIME_S, RESULT_S } from '../../content/bouts/match';
import type { BoutTie } from '../../content/bouts/types';
import type { Sim } from '../../sim';
import type { RoyaleMode } from '../mode';
import type { BoutState } from '../types';
import { huntDone } from './goal_hunter';
import type { BoutResult } from './ledger';
import { type Side, sideOfSeat } from './sides';

// The sides' scores as everyone reads them, whole: two sides that show the
// same are level.
function wholeScores(b: BoutState): [number, number] | null {
  if (!b.scores) return null;
  return [Math.floor(b.scores[0] + 1e-6), Math.floor(b.scores[1] + 1e-6)];
}

// Whether the round is decided now (asked after the deaths).
export function boutDecided(mode: RoyaleMode, sim: Sim): boolean {
  const s = mode.state;
  const b = s.bout;
  if (s.stage !== 'play' || !b) return false;
  const scoreTo = mode.bout?.kind.scoreTo;
  const scores = wholeScores(b);
  if (scores) {
    const [zero, one] = scores;
    if (sim.time + 1e-9 >= s.endsAt + OVERTIME_S) return true;
    if (zero === one) return false;
    if (scoreTo !== undefined && Math.max(zero, one) >= scoreTo) return true;
    return sim.time + 1e-9 >= s.endsAt;
  }
  if (mode.variant !== 'one_life') {
    const top = Math.max(...b.counts);
    if (sim.time + 1e-9 >= s.endsAt + OVERTIME_S) return true;
    if (b.counts.filter((c) => c === top).length > 1) return false;
    if (scoreTo !== undefined && top >= scoreTo) return true;
    return sim.time + 1e-9 >= s.endsAt;
  }
  if (sim.time + 1e-9 >= s.endsAt) return true;
  let standing = 0;
  for (const id of b.seats) {
    const u = sim.units.get(id);
    if (u && !u.dead) standing++;
  }
  return standing <= 1;
}

// One tick of the end, after the deaths and the counts: the ranking taken
// once the round is decided, then true once its result has stood.
export function settleBout(mode: RoyaleMode, sim: Sim): boolean {
  const b = mode.state.bout;
  if (!b) return false;
  if (b.ranking === null) {
    if (!boutDecided(mode, sim)) return false;
    b.ranking = boutRanking(mode, sim);
    b.overAt = sim.time + RESULT_S;
    return false;
  }
  return b.overAt !== null && sim.time + 1e-9 >= b.overAt;
}

// A seat's health for the 'health' tie: before its fall when it fell (One
// life), its health now while it stands.
function healthOf(b: BoutState, sim: Sim, seat: number): number {
  const fell = b.fellHp[seat];
  if (fell !== null && fell !== undefined) return fell;
  const u = sim.units.get(b.seats[seat]!);
  return u && !u.dead ? u.hp : 0;
}

function tieOrder(tie: BoutTie, b: BoutState, sim: Sim, a: number, c: number): number {
  switch (tie) {
    case 'falls':
      return b.falls[a]! - b.falls[c]!;
    case 'reached':
      return b.reached[a]! - b.reached[c]!;
    case 'health':
      return healthOf(b, sim, c) - healthOf(b, sim, a);
    case 'seat':
      return a - c;
  }
}

// The side ahead, null for each alone: the better score, then the fewer
// falls, then side 0.
export function leadingSide(mode: RoyaleMode): Side | null {
  const b = mode.state.bout;
  const kind = mode.bout?.kind;
  const scores = b ? wholeScores(b) : null;
  if (!b || !scores || !kind) return null;
  const [zero, one] = scores;
  if (zero !== one) return zero > one ? 0 : 1;
  const falls: [number, number] = [0, 0];
  b.falls.forEach((n, seat) => {
    falls[sideOfSeat(kind, seat) ?? 0] += n;
  });
  return falls[1] < falls[0] ? 1 : 0;
}

// The seats best first, as the round stands now (its ranking once decided).
export function boutRanking(mode: RoyaleMode, sim: Sim): number[] {
  const b = mode.state.bout;
  if (!b) return [];
  if (b.ranking) return [...b.ranking];
  const ties = mode.bout?.kind.ties ?? [];
  const ahead = leadingSide(mode);
  const behind = (seat: number): number =>
    ahead === null || sideOfSeat(mode.bout!.kind, seat) === ahead ? 0 : 1;
  return b.seats
    .map((_, seat) => seat)
    .sort((a, c) => {
      const bySide = behind(a) - behind(c);
      if (bySide !== 0) return bySide;
      const byCount = b.counts[c]! - b.counts[a]!;
      if (byCount !== 0) return byCount;
      for (const tie of ties) {
        const d = tieOrder(tie, b, sim, a, c);
        if (d !== 0) return d;
      }
      return a - c;
    });
}

// What a round's end says while its result stands (net/fray_wire.ts FraySnap
// `o`): the winning seat, or the winning side; null while it plays.
export type BoutOutcome = { w: number } | { sd: Side };

export function boutOutcome(mode: RoyaleMode): BoutOutcome | null {
  const first = mode.state.bout?.ranking?.[0];
  if (first === undefined) return null;
  const side = mode.bout ? sideOfSeat(mode.bout.kind, first) : null;
  return side === null ? { w: first } : { sd: side };
}

// The round as it ended, for the ledger (ledger.ts recordBout): every seat
// best first, by seat its count, its takedowns and its falls, and the
// sides' scores when there are any.
export function boutResult(mode: RoyaleMode, sim: Sim): BoutResult {
  const b = mode.state.bout!;
  const scores = wholeScores(b);
  const h = mode.bout?.kind.hunter;
  const hunt = h ? huntDone(b, h) : null;
  return {
    kind: b.kind,
    ranking: boutRanking(mode, sim),
    counts: [...b.counts],
    takedowns: [...b.takedowns],
    falls: [...b.falls],
    ...(scores ? { scores } : {}),
    ...(hunt ? { hunt } : {}),
  };
}
