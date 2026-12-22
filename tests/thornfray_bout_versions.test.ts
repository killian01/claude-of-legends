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
// its numbers are captured again with no version moving.

import { describe, expect, it } from 'vitest';
import { BOUT_KINDS } from '../src/sim/content/bouts';
import {
  BOUT_ENGINE_VERSION,
  BOUT_SEATS,
  COUNTDOWN_S,
  FIRST_COUNTDOWN_S,
  FLAT_LEVEL,
  FLAT_PIECES,
  RESULT_S,
} from '../src/sim/content/bouts/match';
import { boutResult } from '../src/sim/royale/bouts/end';
import { buildBout, firstRound, playOut } from './thornfray_fixture';

const PINNED = [
  {
    kind: 'team_takedowns',
    version: 1,
    engine: 6,
    checksum: 3243109638,
    ticks: 5116,
    counts: [8, 3, 10, 4, 7, 3, 5, 12],
    ranking: [2, 0, 4, 6, 7, 3, 1, 5],
  },
  {
    kind: 'hunt',
    version: 1,
    engine: 6,
    checksum: 942210391,
    ticks: 4199,
    counts: [13, 15, 14, 15, 15, 14, 12, 11],
    ranking: [1, 4, 3, 5, 2, 0, 6, 7],
  },
  {
    kind: 'points',
    version: 1,
    engine: 6,
    checksum: 4024601602,
    ticks: 5578,
    counts: [1, 3, 4, 3, 1, 0, 2, 3],
    ranking: [1, 3, 7, 5, 2, 6, 0, 4],
  },
  {
    kind: 'last_standing',
    version: 1,
    engine: 6,
    checksum: 802231636,
    ticks: 1902,
    counts: [5, 3, 4, 6, 0, 1, 2, 8],
    ranking: [7, 3, 0, 2, 1, 6, 5, 4],
  },
];

describe('the pinned rounds', () => {
  it('hold every kind in the registry', () => {
    expect(PINNED.map((p) => p.kind)).toEqual(BOUT_KINDS.map((k) => k.id));
  });

  for (const pinned of PINNED) {
    it(`plays ${pinned.kind} to the end it was captured at`, () => {
      const kind = BOUT_KINDS.find((k) => k.id === pinned.kind)!;
      const { sim } = buildBout(firstRound(kind, 1));
      const { ticks } = playOut(sim, 400);
      const { counts, ranking } = boutResult(sim.royaleMode!, sim);
      expect({
        kind: kind.id,
        version: kind.version,
        engine: BOUT_ENGINE_VERSION,
        checksum: sim.checksum(),
        ticks,
        counts,
        ranking,
      }).toEqual(pinned);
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
