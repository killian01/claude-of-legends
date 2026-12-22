// The shared scorers (CONTEXT.md: Bout; ADR 0035, A bout's count is its
// own): what a kind names as its `count` when no scorer of its own is
// needed. Each writes the bout's counts only, by seat, from the tick's
// events the mode feeds it (bouts/goals.ts stepBout).
//
// - survival: the order of the falls. Every seat starts at the number of
//   seats; a seat that falls is set to the number of seats already out,
//   those falling on one tick placed by the health they had on the tick
//   before (worse first), the higher seat first on a tie: One life's
//   placing (score.ts placeFallen).
// - takedowns: one for each takedown, to its last hit, and to its side.

import type { BoutScorer } from '../../content/bouts/types';

export const survivalScorer: BoutScorer = {
  id: 'survival',
  start(bout) {
    for (let i = 0; i < bout.seatCount; i++) bout.counts[i] = bout.seatCount;
  },
  onEvents(events, bout) {
    const fell: { seat: number; hp: number }[] = [];
    for (const e of events) {
      if (e.type !== 'death') continue;
      const seat = bout.seatOf(e.unitId);
      if (seat === null || bout.counts[seat]! < bout.seatCount) continue;
      if (fell.some((f) => f.seat === seat)) continue;
      fell.push({ seat, hp: bout.hpBefore(seat) });
    }
    if (fell.length === 0) return;
    fell.sort((a, b) => a.hp - b.hp || b.seat - a.seat);
    let out = 0;
    for (let i = 0; i < bout.seatCount; i++) if (bout.counts[i]! < bout.seatCount) out++;
    for (const f of fell) bout.counts[f.seat] = out++;
  },
};

export const takedownScorer: BoutScorer = {
  id: 'takedowns',
  onEvents(events, bout) {
    for (const e of events) {
      if (e.type !== 'death') continue;
      const taker = bout.takerOf(e.unitId, e.killerId);
      if (taker === null) continue;
      bout.counts[taker] = bout.counts[taker]! + 1;
      const side = bout.sideOf(taker);
      if (side !== null && bout.scores) bout.scores[side] += 1;
    }
  },
};
