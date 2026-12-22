// A Thornfray's round made up for the screen's tests: eight seats, the
// viewer on seat 0 (unit 11), and a moment of any game with what a test
// changes of it.

import type { FraySide, FraySnap, FrayStart } from '../src/net/fray_wire';
import { type BoutLine, boutLineOf } from '../src/net/thornfray_client';
import { boutKindOf } from '../src/sim/content/bouts';
import {
  FRAY_GAMES,
  type FrayGame,
  type FrayGameId,
  frayGameOf,
} from '../src/sim/content/bouts/games';
import { frayGoals } from '../src/ui/fray_goals';
import type { FrayMoment } from '../src/ui/fray_screen';

export const SELF = 11;
export const NAMES = [
  'Wanderer 1479',
  'Wren',
  'Loamweaver',
  'Pinetinder',
  'Copperfern',
  'Glenmarrow',
  'Woadlantern',
  'Tallowfern',
];
const CHAMPS = ['ashvyn', 'dain', 'fenn', 'korrath', 'elowen', 'vesk', 'sylra', 'nisk'];

export const SIDED: ReadonlySet<FrayGameId> = new Set(['team_takedowns', 'points', 'hunt']);
// The count that ends a game, its kind's own where it has one already.
export const scoreToOf = (id: FrayGameId): number | null =>
  boutKindOf(gameOf(id).kind)?.scoreTo ?? null;

export const gameOf = (id: FrayGameId): FrayGame => frayGameOf(id)!;
export const ALL_GAMES = FRAY_GAMES.map((g) => g.id);

export function sideOf(id: FrayGameId, seat: number): FraySide | null {
  if (!SIDED.has(id)) return null;
  if (id === 'hunt') return seat === 3 ? 1 : 0;
  return seat % 2 === 0 ? 0 : 1;
}

export function startOf(id: FrayGameId, over: Partial<FrayStart> = {}): FrayStart {
  return {
    g: id,
    b: 0,
    n: gameOf(id).rounds,
    s: 0,
    t: NAMES.map((name, i) => [SELF + i, name, CHAMPS[i]!, i === 0 ? 0 : 1, sideOf(id, i), 0]),
    ...over,
  };
}

export function snapOf(id: FrayGameId, over: Partial<FraySnap> = {}): BoutLine {
  const base: FraySnap = { cs: [4, 2, 3, 6, 1, 0, 2, 1], pl: 2 };
  if (id === 'team_takedowns') base.ss = [18, 21];
  if (id === 'points') {
    base.ss = [184, 151];
    base.g = [
      ['circle', 10, 79, 0, 6, null],
      ['circle', 0, 80, 0, 6, null],
      ['circle', -10, 79, 0, 6, null],
    ];
    base.gp = [
      [1, null, 0, 0],
      [null, 0, 0.6, 0],
      [0, 1, 0.3, 1],
    ];
  }
  if (id === 'hunt') {
    base.g = [['carrier', 4, 79, 2, 2, SELF + 3]];
    base.hu = { s: 3, at: 9 };
  }
  return boutLineOf({ tf: { ...base, ...over } })!;
}

export function momentOf(id: FrayGameId, over: Partial<FrayMoment> = {}): FrayMoment {
  const start = over.start ?? startOf(id);
  const snap = over.snap === undefined ? snapOf(id) : over.snap;
  const side = over.side === undefined ? sideOf(id, start.s) : over.side;
  return {
    game: gameOf(id),
    start,
    snap,
    goals: frayGoals(id, snap, SELF, side),
    scoreTo: scoreToOf(id),
    time: 60,
    stage: 'play',
    landsAt: 6,
    endsAt: id === 'hunt' ? 246 : 306,
    alive: 5,
    side,
    seenAt: 0.5,
    dead: false,
    backAt: 0,
    killer: null,
    outside: false,
    burning: false,
    giant: id === 'hunt' ? { unitId: SELF + 3, name: NAMES[3]!, share: 0.6 } : null,
    chased: false,
    told: null,
    ...over,
  };
}
