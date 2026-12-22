// The Thornfray's ledger (src/sim/royale/bouts/ledger.ts; ADR 0035): the
// yards of a match's rounds drawn from its seed, never the region just
// played; the rounds' seeds apart; one point for each champion outlived,
// the most points first and a tie to the better place in the last round;
// what each seat did over the rounds; and the match over after its last.

import { describe, expect, it } from 'vitest';
import { LAST_STANDING } from '../src/sim/content/bouts/last_standing';
import { BOUT_SEATS } from '../src/sim/content/bouts/match';
import {
  type BoutResult,
  boutSeed,
  drawRegions,
  matchCounts,
  matchFalls,
  matchOver,
  matchTakedowns,
  matchWinner,
  newLedger,
  nextBout,
  recordBout,
  roundPoints,
  standings,
} from '../src/sim/royale/bouts/ledger';
import { REGION_IDS } from '../src/sim/royale/layout';
import { testKind } from './thornfray_fixture';

const zeros = (): number[] => new Array<number>(BOUT_SEATS).fill(0);

function result(ranking: number[], over: Partial<BoutResult> = {}): BoutResult {
  return {
    kind: 'last_standing',
    ranking,
    counts: zeros(),
    takedowns: zeros(),
    falls: zeros(),
    ...over,
  };
}

describe('the draw', () => {
  it('is the seed alone, never the region just played', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 100; seed++) {
      const regions = drawRegions(seed, LAST_STANDING, 3);
      expect(regions).toHaveLength(3);
      expect(drawRegions(seed, LAST_STANDING, 3)).toEqual(regions);
      for (let i = 1; i < 3; i++) expect(regions[i]).not.toBe(regions[i - 1]);
      for (const r of regions) seen.add(r);
    }
    expect([...seen].sort()).toEqual([...REGION_IDS].sort());
  });

  it('keeps to the regions the kind allows, twice in a row when it allows one', () => {
    const two = testKind({ yard: { radius: 40, regions: ['ruins', 'cliffs'] } });
    const one = testKind({ yard: { radius: 40, regions: ['ruins'] } });
    for (let seed = 1; seed <= 30; seed++) {
      const [a, b] = drawRegions(seed, two, 2);
      expect([a, b].sort()).toEqual(['cliffs', 'ruins']);
      expect(drawRegions(seed, one, 3)).toEqual(['ruins', 'ruins', 'ruins']);
    }
  });

  it('seeds every round apart', () => {
    const seeds = [0, 1, 2].map((i) => boutSeed(5, i));
    expect(new Set(seeds).size).toBe(3);
    expect(boutSeed(5, 1)).toBe(seeds[1]);
    expect(boutSeed(6, 0)).not.toBe(seeds[0]);
  });
});

describe('the rounds', () => {
  it('chain to the match end, each built from the draw', () => {
    const ledger = newLedger(9, LAST_STANDING, 3);
    for (let index = 0; index < 3; index++) {
      expect(matchOver(ledger)).toBe(false);
      expect(matchWinner(ledger)).toBeNull();
      expect(nextBout(ledger)).toEqual({
        index,
        kind: 'last_standing',
        region: ledger.regions[index],
        seed: boutSeed(9, index),
      });
      recordBout(ledger, result([0, 1, 2, 3, 4, 5, 6, 7]));
    }
    expect(matchOver(ledger)).toBe(true);
    expect(nextBout(ledger)).toBeNull();
    expect(matchWinner(ledger)).toBe(0);
    expect(() => recordBout(ledger, result([0, 1, 2, 3, 4, 5, 6, 7]))).toThrow(/over/);
  });

  it('refuse a ranking that does not name every seat once', () => {
    const ledger = newLedger(9, LAST_STANDING, 3);
    for (const bad of [
      [0, 1, 2],
      [0, 0, 1, 2, 3, 4, 5, 6],
      [1, 2, 3, 4, 5, 6, 7, 8],
    ]) {
      expect(() => recordBout(ledger, result(bad))).toThrow(/every seat/);
    }
  });

  it('pay one point for each champion outlived, 7 for the first to 0 for the last', () => {
    const ledger = newLedger(9, LAST_STANDING, 3);
    expect(roundPoints(ledger)).toEqual(zeros());
    recordBout(ledger, result([3, 1, 0, 2, 7, 6, 5, 4]));
    expect(roundPoints(ledger)).toEqual([5, 6, 4, 7, 0, 1, 2, 3]);
    recordBout(ledger, result([1, 3, 0, 2, 7, 6, 5, 4]));
    // Seats 1 and 3 level at 13: the better place in the last round.
    expect(standings(ledger)).toEqual([1, 3, 0, 2, 7, 6, 5, 4]);
    recordBout(ledger, result([4, 3, 1, 0, 2, 6, 7, 5]));
    expect(roundPoints(ledger)).toEqual([14, 18, 11, 19, 7, 2, 6, 7]);
    // Seats 4 and 7 level at 7: seat 4 won the last round.
    expect(standings(ledger)).toEqual([3, 1, 0, 2, 4, 7, 6, 5]);
    expect(matchWinner(ledger)).toBe(3);
    expect(matchCounts(ledger)).toEqual(roundPoints(ledger));
  });

  it('sum what each seat did over them', () => {
    const ledger = newLedger(9, LAST_STANDING, 2);
    const order = [0, 1, 2, 3, 4, 5, 6, 7];
    recordBout(
      ledger,
      result(order, { takedowns: [3, 0, 0, 1, 0, 0, 0, 0], falls: [0, 1, 1, 1, 1, 1, 1, 1] }),
    );
    recordBout(
      ledger,
      result(order, { takedowns: [1, 2, 0, 0, 0, 0, 0, 0], falls: [1, 0, 1, 1, 1, 1, 1, 1] }),
    );
    expect(matchTakedowns(ledger)).toEqual([4, 2, 0, 1, 0, 0, 0, 0]);
    expect(matchFalls(ledger)).toEqual([1, 1, 2, 2, 2, 2, 2, 2]);
  });

  it('show the round own count in a game of one', () => {
    const ledger = newLedger(9, testKind(), 1);
    expect(matchCounts(ledger)).toEqual(zeros());
    const counts = [4, 10, 2, 0, 0, 7, 3, 1];
    recordBout(ledger, result([1, 5, 0, 6, 2, 7, 3, 4], { counts }));
    expect(matchCounts(ledger)).toEqual(counts);
    expect(standings(ledger)).toEqual([1, 5, 0, 6, 2, 7, 3, 4]);
  });
});
