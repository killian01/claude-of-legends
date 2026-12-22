// Points in a Thornfray (ADR 0027, ADR 0035): its rounds pay their actions
// as the battle royale does (a takedown 10, an assist 5), each round's
// RoyalePoints with its end awards off (server/royale_match.ts); the
// match's end pays once, after the last round, 40 to its first and 20 to
// its second and third, to a seat still playing (an order in the last three
// minutes of the match's time, the countdowns included), at the weight the
// people put on it (another person in the match doubles it). In a game with
// sides every person of the winning side is paid the first's 40 and nobody
// else, and the weight counts the people of the other side alone, as in
// Crews. What a round counts is never banked: it decides the match, the
// points are the ladder's. Pure.

import type { Side } from '../src/sim/royale/bouts/sides';
import { activeNearEnd, POINTS, type PointsAward, weighted } from './points';
import { royaleWeight } from './royale_points';

// The end's award for a place in the match, or null below the third.
export function thornfrayEndReason(
  place: number,
): 'thornfray_first' | 'thornfray_top_three' | null {
  if (place === 1) return 'thornfray_first';
  if (place >= 2 && place <= 3) return 'thornfray_top_three';
  return null;
}

// A person's seat at the match's end: the connection told, the line it
// banks on, its seat, and the match's tick of its last order.
export interface ThornfrayPointsSeat {
  clientId: number;
  owner: number;
  seat: number;
  lastOrderAt: number;
  // Its side, in a game with sides.
  side?: Side | null;
}

// The end's awards: `places` by seat (1 the first), `seats` the people
// connected at the end, `matchTick` the match's clock then, `won` the
// winning side in a game with sides.
export function thornfrayEndAwards(
  places: readonly number[],
  seats: readonly ThornfrayPointsSeat[],
  matchTick: number,
  won: Side | null = null,
): PointsAward[] {
  const out: PointsAward[] = [];
  for (const s of seats) {
    const reason =
      won === null
        ? thornfrayEndReason(places[s.seat] ?? 0)
        : s.side === won
          ? 'thornfray_first'
          : null;
    const against = won === null ? seats.length : 1 + seats.filter((o) => o.side !== s.side).length;
    if (!reason || !activeNearEnd(matchTick, s.lastOrderAt)) continue;
    const delta = weighted(POINTS[reason], royaleWeight(against));
    if (delta > 0) out.push({ clientId: s.clientId, owner: s.owner, reason, delta });
  }
  return out;
}
