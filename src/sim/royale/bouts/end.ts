// When a round ends and how it ranks (ADR 0035; docs/design/thornfray.md):
// as soon as a seat's count reaches the kind's `scoreTo`, at its clock (its
// landing plus the kind's playS), or in a round of One life's death as soon
// as one champion stands, or none. Every round ranks all its seats: the
// count first (more is better), then the kind's tie-breaks in order
// (content/bouts/types.ts BoutTie), then the lower seat, so the ranking is
// total. The ranking is taken once, on the round's last counting tick, and
// stands RESULT_S seconds while the sim plays on (settleBout).

import { RESULT_S } from '../../content/bouts/match';
import type { BoutTie } from '../../content/bouts/types';
import type { Sim } from '../../sim';
import type { RoyaleMode } from '../mode';
import type { BoutState } from '../types';
import type { BoutResult } from './ledger';

// Whether the round is decided now (asked after the deaths).
export function boutDecided(mode: RoyaleMode, sim: Sim): boolean {
  const s = mode.state;
  const b = s.bout;
  if (s.stage !== 'play' || !b) return false;
  const scoreTo = mode.bout?.kind.scoreTo;
  if (scoreTo !== undefined && b.counts.some((c) => c >= scoreTo)) return true;
  if (sim.time + 1e-9 >= s.endsAt) return true;
  if (mode.variant !== 'one_life') return false;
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

// The seats best first, as the round stands now (its ranking once decided).
export function boutRanking(mode: RoyaleMode, sim: Sim): number[] {
  const b = mode.state.bout;
  if (!b) return [];
  if (b.ranking) return [...b.ranking];
  const ties = mode.bout?.kind.ties ?? [];
  return b.seats
    .map((_, seat) => seat)
    .sort((a, c) => {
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
// `o`): the winning seat; null while it plays.
export type BoutOutcome = { w: number };

export function boutOutcome(mode: RoyaleMode): BoutOutcome | null {
  const first = mode.state.bout?.ranking?.[0];
  return first === undefined ? null : { w: first };
}

// The round as it ended, for the ledger (ledger.ts recordBout): every seat
// best first, and by seat its count, its takedowns and its falls.
export function boutResult(mode: RoyaleMode, sim: Sim): BoutResult {
  const b = mode.state.bout!;
  return {
    kind: b.kind,
    ranking: boutRanking(mode, sim),
    counts: [...b.counts],
    takedowns: [...b.takedowns],
    falls: [...b.falls],
  };
}
