// Each bout kind's end, pinned (ADR 0035, Versions; docs/plan-thornfray.md):
// a kind's record carries its own `version`, its data's fingerprint
// (content/bouts/index.ts boutFingerprint) and BOUT_ENGINE_VERSION, and a
// bout replay is refused when any of the three differs. The fingerprint
// moves by itself with the kind's data; the code it cannot see (a kind's
// scorer and goals, the seams, the ledger, the shared scorers, the bots'
// brain) is held here, for every kind in the registry, by two bouts of
// match seed 1 on the real Wanderseed through buildBoutSim, each pinned at
// its end (its checksum, length, counts, ranking, the bushels it paid, the
// cards the prize's seat was offered, the prizes it left open and the
// Grafts picked from one): the first bout, on
// eight house bots, and the Final, its prize offered fresh to seat 0 and
// carried unpicked to seat 3, a seat no order is given on, so the rising
// arc's last step, the prize's draw, its offer again and the Final's double
// are held too. The engine's shared data (content/bouts/match.ts: the
// rising arc of every bout, the bushels, the prize) is pinned beside them,
// for the bouts between the first and the Final.
//
// A red run means a kind's bout no longer plays the bout it recorded, and
// kept bout replays would play another one. Either the change is wrong, or
// it is meant: then the right version moves first (the kind's `version`
// for its own modules, BOUT_ENGINE_VERSION in content/bouts/match.ts for
// the engine's, ROYALE_RULES_VERSION for the planet's rules, the content
// fingerprint by itself for a champion, an item or a bot), the entry's
// `version` and `engine` with it, and the numbers are captured again from
// this test's failure. A kind still unreleased (released: false) has no
// kept replay, so its numbers are captured again with no version moving.

import { describe, expect, it } from 'vitest';
import { BOUT_KINDS } from '../src/sim/content/bouts';
import {
  ARC_LEVELS,
  ARC_PIECES,
  BOUT_BUSHELS,
  BOUT_ENGINE_VERSION,
  BOUT_SEATS,
  BOUTS,
  FINAL_FACTOR,
  PRIZE_GRADE,
  PRIZE_LASTS,
} from '../src/sim/content/bouts/match';
import type { BoutKind } from '../src/sim/content/bouts/types';
import { boutResult } from '../src/sim/royale/bouts/end';
import { boutSeed, bushelsFor, isFinal, type PendingPrize } from '../src/sim/royale/bouts/ledger';
import type { RegionId } from '../src/sim/royale/layout';
import { boutPicks, buildBout, playOut } from './thornfray_fixture';

interface Pinned {
  kind: string;
  // The kind's version and the engine's the numbers were captured under.
  version: number;
  engine: number;
  // The bout's index in the match (0 the first, BOUTS - 1 the Final) and
  // its Thornyard.
  index: number;
  region: RegionId;
  // sim.checksum() and sim.tickCount on the tick the bout was over.
  checksum: number;
  ticks: number;
  // The bout's counts by seat, its ranking (seats, best first) and the
  // bushels its places paid, by seat.
  counts: number[];
  ranking: number[];
  paid: number[];
  // The cards offered fresh to the prize's seat on the Lull's first tick
  // (none in the first bout), the prizes still open at its end, and the
  // Grafts picked from one.
  offered: string[];
  pendingPrize: PendingPrize[];
  prizeGrafts: { seat: number; graft: string }[];
}

const PINNED: readonly Pinned[] = [
  {
    kind: 'lastwick',
    version: 1,
    engine: 1,
    index: 0,
    region: 'groves',
    checksum: 2846329921,
    ticks: 2006,
    counts: [2, 1, 5, 6, 3, 0, 4, 8],
    ranking: [7, 3, 2, 6, 4, 0, 1, 5],
    paid: [0, 0, 3, 4, 1, 0, 2, 5],
    offered: [],
    pendingPrize: [],
    prizeGrafts: [],
  },
  {
    kind: 'lastwick',
    version: 1,
    engine: 1,
    index: BOUTS - 1,
    region: 'open',
    checksum: 490051188,
    ticks: 1767,
    counts: [5, 8, 1, 2, 6, 0, 4, 3],
    ranking: [1, 4, 0, 6, 7, 3, 2, 5],
    paid: [6, 10, 0, 0, 8, 0, 4, 2],
    offered: ['bloodsap', 'hunters_eye', 'stoneblood'],
    pendingPrize: [{ seat: 3, cards: ['stoneblood', 'last_rush', 'thornhide'] }],
    prizeGrafts: [{ seat: 0, graft: 'stoneblood' }],
  },
  {
    kind: 'starglean',
    version: 1,
    engine: 1,
    index: 0,
    region: 'ruins',
    checksum: 4272054104,
    ticks: 2301,
    counts: [4, 1, 2, 5, 5, 18, 1, 7],
    ranking: [5, 7, 3, 4, 0, 2, 6, 1],
    paid: [1, 0, 0, 3, 2, 5, 0, 4],
    offered: [],
    pendingPrize: [],
    prizeGrafts: [],
  },
  {
    kind: 'starglean',
    version: 1,
    engine: 1,
    index: BOUTS - 1,
    region: 'cliffs',
    checksum: 2761776757,
    ticks: 2301,
    counts: [9, 13, 4, 0, 0, 6, 1, 8],
    ranking: [1, 0, 7, 5, 2, 6, 3, 4],
    paid: [8, 10, 2, 0, 0, 4, 0, 6],
    offered: ['bloodsap', 'hunters_eye', 'stoneblood'],
    pendingPrize: [{ seat: 3, cards: ['stoneblood', 'last_rush', 'thornhide'] }],
    prizeGrafts: [{ seat: 0, graft: 'stoneblood' }],
  },
  {
    kind: 'emberstray',
    version: 1,
    engine: 1,
    index: 0,
    region: 'ruins',
    checksum: 2424992066,
    ticks: 2201,
    counts: [
      14.950000000000077, 14.250000000000068, 4.299999999999993, 17.35000000000011,
      8.79999999999999, 0.9000000000000002, 9.650000000000002, 6.949999999999983,
    ],
    ranking: [3, 0, 1, 6, 4, 7, 2, 5],
    paid: [4, 3, 0, 5, 1, 0, 2, 0],
    offered: [],
    pendingPrize: [],
    prizeGrafts: [],
  },
  {
    kind: 'emberstray',
    version: 1,
    engine: 1,
    index: BOUTS - 1,
    region: 'cliffs',
    checksum: 2259434015,
    ticks: 2201,
    counts: [
      10.100000000000009, 0, 3.999999999999994, 0, 10.050000000000008, 3.899999999999994,
      9.149999999999995, 4.749999999999991,
    ],
    ranking: [0, 4, 6, 7, 2, 5, 3, 1],
    paid: [10, 0, 2, 0, 8, 0, 6, 4],
    offered: ['bloodsap', 'hunters_eye', 'stoneblood'],
    pendingPrize: [{ seat: 3, cards: ['stoneblood', 'last_rush', 'thornhide'] }],
    prizeGrafts: [{ seat: 0, graft: 'stoneblood' }],
  },
  {
    kind: 'mauldrum',
    version: 1,
    engine: 1,
    index: 0,
    region: 'cliffs',
    checksum: 2200701652,
    ticks: 2201,
    counts: [288, 315, 0, 346, 528, 554, 360, 604],
    ranking: [7, 5, 4, 6, 3, 1, 0, 2],
    paid: [0, 0, 0, 1, 3, 4, 2, 5],
    offered: [],
    pendingPrize: [],
    prizeGrafts: [],
  },
  {
    kind: 'mauldrum',
    version: 1,
    engine: 1,
    index: BOUTS - 1,
    region: 'cliffs',
    checksum: 3909467699,
    ticks: 2201,
    counts: [406, 288, 68, 0, 1108, 346, 267, 811],
    ranking: [4, 7, 0, 5, 1, 6, 2, 3],
    paid: [6, 2, 0, 0, 10, 4, 0, 8],
    offered: ['bloodsap', 'hunters_eye', 'stoneblood'],
    pendingPrize: [{ seat: 3, cards: ['stoneblood', 'last_rush', 'thornhide'] }],
    prizeGrafts: [{ seat: 0, graft: 'stoneblood' }],
  },
  {
    kind: 'seedwrest',
    version: 1,
    engine: 1,
    index: 0,
    region: 'ruins',
    checksum: 2468780905,
    ticks: 2201,
    counts: [36.55000000000006, 58.8999999999988, 0, 0, 6.949999999999983, 0, 0, 5],
    ranking: [1, 0, 4, 7, 2, 3, 5, 6],
    paid: [4, 5, 1, 0, 3, 0, 0, 2],
    offered: [],
    pendingPrize: [],
    prizeGrafts: [],
  },
  {
    kind: 'seedwrest',
    version: 1,
    engine: 1,
    index: BOUTS - 1,
    region: 'cliffs',
    checksum: 2433149910,
    ticks: 2201,
    counts: [
      17.20000000000011, 10, 0, 0, 21.800000000000104, 20.65000000000008, 57.74999999999882,
      6.5499999999999945,
    ],
    ranking: [6, 4, 5, 0, 1, 7, 3, 2],
    paid: [4, 2, 0, 0, 8, 6, 10, 0],
    offered: ['bloodsap', 'hunters_eye', 'stoneblood'],
    pendingPrize: [{ seat: 3, cards: ['stoneblood', 'last_rush', 'thornhide'] }],
    prizeGrafts: [{ seat: 0, graft: 'stoneblood' }],
  },
  {
    kind: 'cairnhold',
    version: 1,
    engine: 1,
    index: 0,
    region: 'ruins',
    checksum: 978128228,
    ticks: 2201,
    counts: [
      18.00000000000012, 14.800000000000075, 19.25000000000014, 55.74999999999897,
      16.300000000000097, 30.050000000000292, 48.99999999999935, 77.24999999999775,
    ],
    ranking: [7, 3, 6, 5, 2, 0, 4, 1],
    paid: [0, 0, 1, 4, 0, 2, 3, 5],
    offered: [],
    pendingPrize: [],
    prizeGrafts: [],
  },
  {
    kind: 'cairnhold',
    version: 1,
    engine: 1,
    index: BOUTS - 1,
    region: 'cliffs',
    checksum: 3425324536,
    ticks: 2201,
    counts: [
      18.400000000000126, 70.74999999999812, 8.599999999999987, 0, 75.19999999999787,
      51.49999999999921, 26.950000000000248, 33.00000000000026,
    ],
    ranking: [4, 1, 5, 7, 6, 0, 2, 3],
    paid: [0, 8, 0, 0, 10, 6, 2, 4],
    offered: ['bloodsap', 'hunters_eye', 'stoneblood'],
    pendingPrize: [{ seat: 3, cards: ['stoneblood', 'last_rush', 'thornhide'] }],
    prizeGrafts: [{ seat: 0, graft: 'stoneblood' }],
  },
];

// The engine's shared data, as captured under BOUT_ENGINE_VERSION.
const ENGINE_DATA = {
  engine: 1,
  seats: 8,
  bouts: 6,
  bushels: [5, 4, 3, 2, 1, 0, 0, 0],
  finalFactor: 2,
  arcLevels: [6, 7, 8, 9, 10, 11],
  arcPieces: [2, 4, 6, 8, 10, 12],
  prizeGrade: 'bough',
  prizeLasts: 'next',
};

const MATCH_SEED = 1;
// The Final's prize carried unpicked from the bout before, to seat 3.
const CARRIED: PendingPrize = { seat: 3, cards: ['stoneblood', 'last_rush', 'thornhide'] };

function play(kind: BoutKind, index: number, region: RegionId) {
  const final = isFinal(index);
  // In the Final seat 3 is a seat no order is given on: its carried prize
  // stays open to the end.
  const picks = boutPicks(MATCH_SEED);
  if (final) {
    const { bot: _bot, ...person } = picks[CARRIED.seat]!;
    picks[CARRIED.seat] = person;
  }
  const { sim, unitIds } = buildBout({
    kind,
    matchSeed: MATCH_SEED,
    seed: boutSeed(MATCH_SEED, index),
    index,
    region,
    picks,
    ...(final ? { prize: 0, pendingPrize: [CARRIED] } : {}),
  });
  sim.tick();
  const prize = sim.royale!.offers.get(unitIds[0]!)?.find((o) => o.prize);
  const offered = prize ? [...prize.cards] : [];
  playOut(sim);
  expect(sim.royale!.stage).toBe('over');
  const r = boutResult(sim.royaleMode!, sim);
  const paid = new Array<number>(BOUT_SEATS).fill(0);
  r.ranking.forEach((seat, i) => {
    paid[seat] = bushelsFor(i + 1, final);
  });
  return {
    checksum: sim.checksum(),
    ticks: sim.tickCount,
    counts: r.counts,
    ranking: r.ranking,
    paid,
    offered,
    pendingPrize: r.pendingPrize,
    prizeGrafts: r.prizeGrafts,
  };
}

describe('the pinned bouts', () => {
  it('pins the first bout and the Final of every kind in the registry', () => {
    for (const kind of BOUT_KINDS) {
      const indices = PINNED.filter((p) => p.kind === kind.id).map((p) => p.index);
      expect(indices.sort((a, b) => a - b)).toEqual([0, BOUTS - 1]);
    }
    expect(new Set(PINNED.map((p) => p.kind)).size).toBe(BOUT_KINDS.length);
  });

  it("pins the engine's shared data under its version", () => {
    expect({
      engine: BOUT_ENGINE_VERSION,
      seats: BOUT_SEATS,
      bouts: BOUTS,
      bushels: BOUT_BUSHELS,
      finalFactor: FINAL_FACTOR,
      arcLevels: ARC_LEVELS,
      arcPieces: ARC_PIECES,
      prizeGrade: PRIZE_GRADE,
      prizeLasts: PRIZE_LASTS,
    }).toEqual(ENGINE_DATA);
  });

  for (const pinned of PINNED) {
    const kind = BOUT_KINDS.find((k) => k.id === pinned.kind);
    const which = pinned.index === 0 ? 'its first bout' : `bout ${pinned.index}`;
    it(`plays ${pinned.kind}, ${which}, on match seed 1 as captured`, () => {
      if (!kind) throw new Error(`no bout kind ${pinned.kind}`);
      expect({ version: kind.version, engine: BOUT_ENGINE_VERSION }).toEqual({
        version: pinned.version,
        engine: pinned.engine,
      });
      const { kind: _k, version: _v, engine: _e, index, region, ...want } = pinned;
      expect(play(kind, index, region)).toEqual(want);
    });
  }
});
