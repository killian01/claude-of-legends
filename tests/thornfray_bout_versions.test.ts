// Each bout kind's end, pinned (ADR 0035, Versions): a kind's record
// carries its own `version`, its data's fingerprint (content/bouts/index.ts
// boutFingerprint) and BOUT_ENGINE_VERSION, and a round's replay is refused
// when any of the three differs. The fingerprint moves by itself with the
// kind's data; the code it cannot see (a kind's scorer and goals, the seams,
// the shared scorers, the bots' brain) is held here, for every kind in the
// registry, by the first round of match seed 1 on the real Wanderseed
// through buildBoutSim, pinned at its end, eight house bots playing it.
//
// A red run means a kind's round no longer plays the round it recorded, and
// kept replays would play another one. Either the change is wrong, or it is
// meant: then the right version moves first (the kind's `version` for its
// own modules, BOUT_ENGINE_VERSION in content/bouts/match.ts for the
// engine's, ROYALE_RULES_VERSION for the planet's rules, the content
// fingerprint by itself for a champion, an item or a bot), the entry's
// `version` and `engine` with it, and the numbers are captured again from
// this test's failure. A kind no released game plays has no kept replay, so
// its numbers are captured again with no version moving. A kind whose rounds
// from before can still be played is kept as it was (EARLIER).

import { describe, expect, it } from 'vitest';
import { loadRoyaleReplay, royaleReplayPlayable } from '../src/net/replay';
import { BOUT_KINDS, EARLIER_KINDS, kindRecorded } from '../src/sim/content/bouts';
import {
  BOUT_ENGINE_VERSION,
  BOUT_SEATS,
  COUNTDOWN_S,
  FIRST_COUNTDOWN_S,
  FLAT_LEVEL,
  FLAT_PIECES,
  RESULT_S,
} from '../src/sim/content/bouts/match';
import type { BoutKind } from '../src/sim/content/bouts/types';
import { boutResult } from '../src/sim/royale/bouts/end';
import { loadPlanet } from './royale_planet';
import { boutReplay, buildBout, firstRound, playOut } from './thornfray_fixture';

const PINNED = [
  {
    kind: 'team_takedowns',
    version: 2,
    engine: 8,
    checksum: 1755917260,
    ticks: 3935,
    counts: [1, 5, 4, 5, 1, 12, 5, 8],
    ranking: [5, 7, 3, 1, 6, 2, 0, 4],
  },
  {
    kind: 'hunt',
    version: 3,
    engine: 8,
    checksum: 3461480770,
    ticks: 4981,
    counts: [10, 8, 9, 6, 6, 11, 13, 10],
    ranking: [6, 5, 7, 0, 2, 1, 3, 4],
  },
  {
    kind: 'points',
    version: 2,
    engine: 8,
    checksum: 596087363,
    ticks: 5060,
    counts: [6, 3, 2, 3, 2, 3, 2, 0],
    ranking: [5, 1, 3, 7, 0, 2, 6, 4],
  },
  {
    kind: 'last_standing',
    version: 2,
    engine: 8,
    checksum: 971225006,
    ticks: 1336,
    counts: [4, 1, 8, 3, 2, 6, 0, 5],
    ranking: [2, 5, 7, 0, 3, 4, 1, 6],
  },
];

// The kinds as they were before a takedown made a champion stronger
// (content/bouts/index.ts EARLIER_KINDS), with the fingerprint each was
// recorded with: a round kept from then still plays, to these same ends.
const EARLIER = [
  {
    kind: 'team_takedowns',
    fingerprint: '80b2f9d6',
    version: 1,
    engine: 8,
    checksum: 1426083461,
    ticks: 5220,
    counts: [5, 5, 5, 5, 8, 7, 12, 8],
    ranking: [6, 4, 0, 2, 7, 5, 3, 1],
  },
  {
    kind: 'hunt',
    fingerprint: 'bf1a0da7',
    version: 2,
    engine: 8,
    checksum: 3777485150,
    ticks: 4009,
    counts: [4, 7, 9, 7, 4, 15, 9, 5],
    ranking: [5, 2, 6, 1, 3, 7, 4, 0],
  },
  {
    kind: 'points',
    fingerprint: '82e56974',
    version: 1,
    engine: 8,
    checksum: 2891580158,
    ticks: 5224,
    counts: [0, 6, 5, 5, 3, 1, 2, 2],
    ranking: [1, 3, 7, 5, 2, 4, 6, 0],
  },
  {
    kind: 'last_standing',
    fingerprint: 'e412805f',
    version: 1,
    engine: 8,
    checksum: 3780881886,
    ticks: 1644,
    counts: [3, 1, 8, 5, 2, 6, 0, 4],
    ranking: [2, 5, 3, 7, 0, 4, 1, 6],
  },
];

describe('the pinned rounds', () => {
  it('hold every kind in the registry', () => {
    expect(PINNED.map((p) => p.kind)).toEqual(BOUT_KINDS.map((k) => k.id));
  });

  const play = (kind: BoutKind) => {
    const { sim } = buildBout(firstRound(kind, 1));
    const { ticks } = playOut(sim, 400);
    const { counts, ranking } = boutResult(sim.royaleMode!, sim);
    return {
      kind: kind.id,
      version: kind.version,
      engine: BOUT_ENGINE_VERSION,
      checksum: sim.checksum(),
      ticks,
      counts,
      ranking,
    };
  };

  for (const pinned of PINNED) {
    it(`plays ${pinned.kind} to the end it was captured at`, () => {
      expect(play(BOUT_KINDS.find((k) => k.id === pinned.kind)!)).toEqual(pinned);
    });
  }

  for (const { fingerprint, ...pinned } of EARLIER) {
    it(`still plays ${pinned.kind} as version ${pinned.version} recorded it`, () => {
      const { kind, version, engine } = pinned;
      const then = kindRecorded({ kind, version, fingerprint })!;
      expect(then).toBe(EARLIER_KINDS.find((k) => k.id === kind));
      expect(play(then)).toEqual(pinned);
      // And the page opens it (net/replay.ts).
      const record = boutReplay(firstRound(then, 1));
      expect(record.royale!.bout).toMatchObject({ kind, version, fingerprint, engine });
      expect(royaleReplayPlayable(record)).toBe(true);
      const { sim } = loadRoyaleReplay(loadPlanet(), record)!;
      expect(sim.royaleMode!.bout!.kind).toBe(then);
    });
  }

  it('hold what every round shares', () => {
    expect({
      BOUT_SEATS,
      FLAT_LEVEL,
      FLAT_PIECES,
      FIRST_COUNTDOWN_S,
      COUNTDOWN_S,
      RESULT_S,
    }).toEqual({
      BOUT_SEATS: 8,
      FLAT_LEVEL: 11,
      FLAT_PIECES: 8,
      FIRST_COUNTDOWN_S: 6,
      COUNTDOWN_S: 4,
      RESULT_S: 3,
    });
  });
});
