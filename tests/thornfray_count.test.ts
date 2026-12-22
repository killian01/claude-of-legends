// A round's count, end and observation (src/sim/royale/bouts/count.ts,
// end.ts, goals.ts, observe.ts; ADR 0035): the shared scorers on staged
// events (the order of the falls, a same-tick pair placed by health
// before; a takedown to its last hit), a kind's own scorer fed the damage
// events, every seat ranked by the count then the kind's tie-breaks down to
// the lower seat, the round decided by its count, its clock or its last one
// standing, its result standing while the sim plays on and nothing counts,
// and the round as a seat's observation reads it.

import { describe, expect, it } from 'vitest';
import { RESULT_S } from '../src/sim/content/bouts/match';
import type { BoutView } from '../src/sim/content/bouts/types';
import { Rng } from '../src/sim/rng';
import { survivalScorer, takedownScorer } from '../src/sim/royale/bouts/count';
import { boutOutcome, boutRanking, boutResult } from '../src/sim/royale/bouts/end';
import type { SimEvent } from '../src/sim/sim';
import { DT } from '../src/sim/types';
import {
  buildBout,
  idle,
  land,
  playOut,
  strikeDown,
  TEST_BOUT,
  testKind,
  toDecision,
} from './thornfray_fixture';

// A view over plain seats: seat i is unit 100 + i, each on its own or, with
// `sides`, on side i % 2.
function view(seats: number, hpBefore: number[] = [], sides = false): BoutView {
  const seatOf = (id: number): number | null => (id >= 100 && id < 100 + seats ? id - 100 : null);
  return {
    time: 20,
    tick: 400,
    landAt: 10,
    index: 0,
    yard: { center: { x: 80, y: 0, z: 0 }, radius: 40 },
    rng: new Rng(1),
    seatCount: seats,
    counts: new Array<number>(seats).fill(0),
    axis: null,
    scores: sides ? [0, 0] : null,
    sideOf: (seat) => (sides ? (seat % 2 === 0 ? 0 : 1) : null),
    seatOf,
    takerOf: (fallenId, killerId) => (fallenId === killerId ? null : seatOf(killerId)),
    seat: () => null,
    hpBefore: (seat) => hpBefore[seat] ?? 0,
    goal: () => ({ prims: [], nums: [] }),
    setHunter: () => {},
    primitives: () => [],
  };
}

const death = (seat: number, killerSeat: number | null): SimEvent => ({
  type: 'death',
  unitId: 100 + seat,
  killerId: killerSeat === null ? 0 : 100 + killerSeat,
});

describe('the survival count', () => {
  it('counts the order of the falls, a same-tick pair by health before', () => {
    const v = view(4, [50, 80, 20, 60]);
    survivalScorer.start!(v);
    expect(v.counts).toEqual([4, 4, 4, 4]);
    survivalScorer.onEvents([death(1, 0)], v);
    expect(v.counts).toEqual([4, 0, 4, 4]);
    // Seats 2 and 3 fall on one tick: 2 had less health, so placed worse.
    survivalScorer.onEvents([death(3, 0), death(2, 0)], v);
    expect(v.counts).toEqual([4, 0, 1, 2]);
    // A fallen seat is never counted again.
    survivalScorer.onEvents([death(1, 0)], v);
    expect(v.counts).toEqual([4, 0, 1, 2]);
  });

  it('places the higher seat worse on a same-tick tie of health', () => {
    const v = view(3, [30, 30, 30]);
    survivalScorer.start!(v);
    survivalScorer.onEvents([death(0, null), death(1, null)], v);
    expect(v.counts).toEqual([1, 0, 3]);
  });
});

describe('the takedown count', () => {
  it('counts one to the last hit, nothing for the world', () => {
    const v = view(3);
    takedownScorer.onEvents([death(1, 0), death(2, 0), death(0, 2), death(1, null)], v);
    expect(v.counts).toEqual([2, 0, 1]);
    expect(v.scores).toBeNull();
  });

  it('counts it for the taker side too', () => {
    const v = view(4, [], true);
    takedownScorer.onEvents([death(1, 0), death(3, 2), death(0, 1), death(2, null)], v);
    expect(v.counts).toEqual([1, 1, 1, 0]);
    expect(v.scores).toEqual([2, 1]);
  });
});

describe('the end of a round', () => {
  it('ranks every seat by its count, then the tie-breaks, then the lower seat', () => {
    const { sim } = buildBout({ kind: testKind({ ties: ['falls', 'reached', 'seat'] }) });
    land(sim);
    const mode = sim.royaleMode!;
    const b = mode.state.bout!;
    b.counts = [3, 5, 3, 3, 0, 0, 0, 0];
    b.falls = [1, 4, 0, 1, 2, 2, 2, 2];
    b.reached = [90, 10, 95, 80, 50, 40, 40, 60];
    // Seat 1's count; then of the three at 3 the fewest falls, then the one
    // that reached it first; then the four at none, the lower seat last.
    expect(boutRanking(mode, sim)).toEqual([1, 2, 3, 0, 5, 6, 4, 7]);
  });

  it('is decided at its clock, its result standing three seconds while the sim plays on', () => {
    const { sim, unitIds } = buildBout({ seed: 5 });
    const mode = sim.royaleMode!;
    expect(boutOutcome(mode)).toBeNull();
    const decided = toDecision(sim);
    // The sim's clock is one tick past the tick that decided it.
    expect(decided).toBeCloseTo(TEST_BOUT.playS + DT, 6);
    expect(sim.royale!.stage).toBe('play');
    expect(sim.winner).toBeNull();
    const b = structuredClone(sim.royale!.bout!);
    expect(boutOutcome(mode)).toEqual({ w: b.ranking![0] });
    // Whatever happens from here counts for nothing.
    strikeDown(sim, unitIds[b.ranking![0]!]!, unitIds[b.ranking![7]!]!);
    let falls = 0;
    const from = sim.time;
    while (sim.royale!.stage === 'play') {
      for (const e of sim.tick()) if (e.type === 'death') falls++;
    }
    expect(falls).toBeGreaterThan(0);
    expect(sim.time - from).toBeCloseTo(RESULT_S, 6);
    const after = sim.royale!.bout!;
    for (const key of ['counts', 'takedowns', 'falls', 'ranking', 'goals'] as const) {
      expect(after[key]).toEqual(b[key]);
    }
    expect(sim.royale!.winnerId).toBe(b.seats[b.ranking![0]!]);
    expect(boutResult(mode, sim)).toEqual({
      kind: 'testbout',
      ranking: b.ranking,
      counts: b.counts,
      takedowns: b.takedowns,
      falls: b.falls,
    });
  });

  it('is decided on the tick a count reaches the kind scoreTo', () => {
    const kind = testKind({ goals: undefined, count: takedownScorer, scoreTo: 2 });
    const { sim, unitIds } = buildBout({ kind, seed: 6 });
    idle(sim, unitIds);
    land(sim);
    const b = sim.royale!.bout!;
    b.counts[3] = 1;
    sim.tick();
    expect(b.ranking).toBeNull();
    strikeDown(sim, unitIds[5]!, unitIds[3]!);
    sim.tick();
    expect(b.counts[3]).toBe(2);
    expect(b.takedowns[3]).toBe(1);
    expect(b.falls[5]).toBe(1);
    expect(b.ranking?.[0]).toBe(3);
  });

  it('keeps the kind own count from the damage events', () => {
    const { sim } = buildBout({ seed: 7 });
    playOut(sim);
    const b = sim.royale!.bout!;
    expect(b.counts.some((c) => c > 0)).toBe(true);
    expect(b.takedowns.reduce((a, n) => a + n, 0)).toBeGreaterThan(0);
  });
});

describe('a round observed', () => {
  it('shows the seat its count, its place, the best and the count that ends it', () => {
    const { sim, unitIds } = buildBout({ kind: testKind({ scoreTo: 900 }), index: 2 });
    land(sim);
    const mode = sim.royaleMode!;
    mode.state.bout!.counts = [3, 5, 1, 0, 0, 0, 0, 0];
    const seen = (seat: number) => mode.observe(sim, sim.units.get(unitIds[seat]!)!).bout!;
    expect(seen(0)).toMatchObject({ kind: 'testbout', index: 2, count: 3, place: 2, best: 5 });
    expect(seen(0).scoreTo).toBe(900);
    expect(seen(1)).toMatchObject({ count: 5, place: 1, best: 5 });
    // A goal's holder by its unit id.
    mode.state.bout!.goals.find((g) => g.id === 'test_carrier')!.prims[0]!.holder = 4;
    expect(seen(0).goals!.find((g) => g.shape === 'carrier')!.holder).toBe(unitIds[4]);
  });
});
