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
    checksum: 4064236136,
    ticks: 4026,
    counts: [9, 5, 7, 2, 8, 8, 6, 3],
    ranking: [0, 4, 2, 6, 5, 1, 7, 3],
  },
  {
    kind: 'hunt',
    version: 3,
    engine: 8,
    checksum: 3224931053,
    ticks: 4542,
    counts: [13, 15, 6, 5, 10, 9, 8, 9],
    ranking: [1, 0, 4, 5, 7, 6, 2, 3],
  },
  {
    kind: 'points',
    version: 2,
    engine: 8,
    checksum: 1962592115,
    ticks: 5617,
    counts: [6, 4, 1, 3, 5, 2, 2, 5],
    ranking: [7, 1, 3, 5, 0, 4, 6, 2],
  },
  {
    kind: 'last_standing',
    version: 2,
    engine: 8,
    checksum: 4243581862,
    ticks: 1363,
    counts: [6, 4, 8, 3, 0, 5, 1, 2],
    ranking: [2, 0, 5, 1, 3, 7, 6, 4],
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
    checksum: 3243109638,
    ticks: 5116,
    counts: [8, 3, 10, 4, 7, 3, 5, 12],
    ranking: [2, 0, 4, 6, 7, 3, 1, 5],
  },
  {
    kind: 'hunt',
    fingerprint: 'bf1a0da7',
    version: 2,
    engine: 8,
    checksum: 3067548067,
    ticks: 4946,
    counts: [8, 15, 9, 11, 10, 12, 7, 6],
    ranking: [1, 5, 3, 4, 2, 0, 6, 7],
  },
  {
    kind: 'points',
    fingerprint: '82e56974',
    version: 1,
    engine: 8,
    checksum: 3391201900,
    ticks: 5211,
    counts: [3, 5, 5, 3, 2, 3, 2, 2],
    ranking: [2, 0, 6, 4, 1, 3, 5, 7],
  },
  {
    kind: 'last_standing',
    fingerprint: 'e412805f',
    version: 1,
    engine: 8,
    checksum: 2551210687,
    ticks: 1772,
    counts: [5, 8, 6, 1, 0, 3, 2, 4],
    ranking: [1, 2, 0, 7, 5, 6, 3, 4],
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
