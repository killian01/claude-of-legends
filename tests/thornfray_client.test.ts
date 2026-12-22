// The client's side of a Thornfray on the wire (src/net/thornfray_client.ts):
// the enter and Start now messages, and tolerant readers of the gathering,
// a round's start, the snapshot's block and the result, on the pattern of
// tests/royale_client.test.ts. And the flow it drives
// (src/game/thornfray_flow.ts): one screen across the rounds, and what
// comes after the end.

import { describe, expect, it } from 'vitest';
import { boutArrival, thornfrayNext } from '../src/game/thornfray_flow';
import type { FrayResult, FrayStart } from '../src/net/fray_wire';
import { goalOnWire } from '../src/net/goal_wire';
import {
  boutLineOf,
  boutStartOf,
  isThornfrayGather,
  thornfrayEnterMsg,
  thornfrayOpenMsgs,
  thornfrayResultOf,
  thornfrayStartMsg,
} from '../src/net/thornfray_client';
import { BOUT_KINDS } from '../src/sim/content/bouts';
import { REGION_IDS } from '../src/sim/royale/layout';
import { buildBout } from './thornfray_fixture';

const START: FrayStart = {
  g: 'last_standing',
  b: 1,
  n: 3,
  s: 1,
  t: [
    [1, 'Fogtinder', 'vesk', 1, null, 4],
    [2, 'Wren', 'torv', 0, null, 7],
  ],
};

const RESULT: FrayResult = {
  t: 'thornfray_result',
  g: 'last_standing',
  won: false,
  place: 2,
  of: 8,
  seat: 1,
  points: 45,
  table: [
    [0, 'Fogtinder', 'vesk', 1, null, 17, 5, 1],
    [1, 'Wren', 'torv', 0, null, 15, 2, 2],
  ],
  replays: [41, 42, 43],
};

const pick = {
  game: 'last_standing' as const,
  championId: 'torv',
  sigils: ['mend', 'riftstep'] as [string, string],
  skin: 2,
};

describe('entering a game', () => {
  it("sends the game, the pick's champion, skin and sigils, and the opener's Start now", () => {
    expect(thornfrayEnterMsg(pick)).toEqual({ t: 'thornfray', ...pick });
    expect(thornfrayStartMsg()).toEqual({ t: 'thornfray_start' });
  });

  it('opens its socket with the entry alone, never a hello', () => {
    // A hello takes back any other seat the account holds (a 5v5's, a
    // battle royale's): that match would play on the Thornfray's screen,
    // and the entry be ignored. The entry takes back a held Thornfray seat
    // by itself.
    expect(thornfrayOpenMsgs(pick)).toEqual([thornfrayEnterMsg(pick)]);
  });
});

describe('reading a Thornfray off the wire', () => {
  it('reads the gathering, and nothing else as one', () => {
    const g = {
      t: 'thornfray_gather',
      game: 'team_takedowns',
      people: 2,
      of: 8,
      startsIn: 9.5,
      opener: true,
    };
    expect(isThornfrayGather(g)).toBe(true);
    expect(isThornfrayGather({ ...g, people: '2' })).toBe(false);
    expect(isThornfrayGather({ ...g, game: 'nothing' })).toBe(false);
    expect(isThornfrayGather({ ...g, t: 'royale_result' })).toBe(false);
    expect(isThornfrayGather(null)).toBe(false);
  });

  it("reads a round's start from match_start's royale block", () => {
    expect(boutStartOf({ v: 'respawn', seats: 8, tf: START })).toEqual(START);
    const sided = { ...START, t: START.t.map((r, i) => [...r.slice(0, 4), i % 2, r[5]]) };
    expect(boutStartOf({ tf: sided })?.t.map((r) => r[4])).toEqual([0, 1]);
    // A battle royale's carries none.
    expect(boutStartOf({ v: 'respawn', seats: 50 })).toBeNull();
    expect(boutStartOf(undefined)).toBeNull();
    // A round out of range, a game nobody knows, a seat with no row, a row
    // that cannot be read: the rows are the seats, so the whole is refused.
    for (const bad of [
      { b: 3 },
      { g: 'lastwick' },
      { s: 2 },
      { t: [] },
      { t: [...START.t, [1, 'x']] },
      { t: [[1, 'Wren', 'torv', 0, 2, 0]] },
    ]) {
      expect(boutStartOf({ tf: { ...START, ...bad } })).toBeNull();
    }
  });

  it("reads the snapshot's block of the round, its goals back from the wire", () => {
    const goal = goalOnWire({ shape: 'circle', at: { x: 1, y: 2, z: 3 }, radius: 6, holder: 4 });
    expect(
      boutLineOf({
        tf: { cs: [7, 9], pl: 2, ss: [12, 9], g: [goal], gp: [[0, 1, 0.4, 0]], o: { sd: 0 } },
      }),
    ).toEqual({
      cs: [7, 9],
      pl: 2,
      ss: [12, 9],
      goals: [{ shape: 'circle', at: { x: 1, y: 2, z: 3 }, radius: 6, holder: 4 }],
      claims: [[0, 1, 0.4, 0]],
      o: { sd: 0 },
    });
    expect(boutLineOf({ tf: { cs: [0, 0], pl: 1 } })).toEqual({
      cs: [0, 0],
      pl: 1,
      ss: null,
      goals: [],
      claims: [],
      o: null,
    });
    expect(boutLineOf({ tf: { cs: [3], pl: 1, o: { w: 5 } } })?.o).toEqual({ w: 5 });
    // The Hunt: who hunts since when, and whether its health burns.
    const hunt = (hu: unknown) => boutLineOf({ tf: { cs: [3], pl: 1, hu } })?.hunter;
    expect(hunt({ s: 5, at: 12.5 })).toEqual({ seat: 5, at: 12.5, weak: false });
    expect(hunt({ s: 5, at: 12.5, w: 1 })).toEqual({ seat: 5, at: 12.5, weak: true });
    expect(hunt({ s: 'x', at: 1 })).toBeUndefined();
    expect(boutLineOf({})).toBeNull();
    expect(boutLineOf(null)).toBeNull();
    expect(boutLineOf({ tf: { cs: ['x'], pl: 1 } })).toBeNull();
    // Claims that do not match the goals say nothing.
    expect(boutLineOf({ tf: { cs: [0], pl: 1, g: [goal], gp: [] } })?.claims).toEqual([]);
  });

  it('reads the result, refusing one it cannot', () => {
    expect(thornfrayResultOf(RESULT)).toEqual(RESULT);
    const sides: FrayResult = { ...RESULT, g: 'team_takedowns', ss: [30, 22], won: true };
    expect(thornfrayResultOf(sides)).toEqual(sides);
    expect(thornfrayResultOf({ ...RESULT, replays: [41, 'x', 42, 43] })).toEqual(RESULT);
    expect(thornfrayResultOf({ ...RESULT, table: [...RESULT.table, [9, 'x']] })).toBeNull();
    expect(thornfrayResultOf({ ...RESULT, place: 'second' })).toBeNull();
    expect(thornfrayResultOf({ ...RESULT, t: 'royale_result' })).toBeNull();
  });
});

describe("a Thornfray's flow", () => {
  it('follows one unit id per seat in every round, whatever its kind and region', () => {
    // The screen keeps its champion from round to round (boutArrival's
    // 'switch'): buildBoutSim seats the eight in seat order on a map no
    // round adds a unit to before them.
    const seen = new Set<string>();
    for (const kind of BOUT_KINDS) {
      for (const region of kind.yard.regions ?? REGION_IDS) {
        seen.add(buildBout({ kind, region, seed: 9 }).unitIds.join(','));
      }
    }
    expect([...seen]).toHaveLength(1);
  });

  it('opens on the first round, switches the screen at every later one', () => {
    expect(boutArrival(null, 3)).toBe('open');
    expect(boutArrival(3, 3)).toBe('switch');
    // Another unit to follow: the screen is built again on it.
    expect(boutArrival(3, 4)).toBe('rebuild');
  });

  it('plays again into a gathering, or opens the battle royale, or goes home', () => {
    expect(thornfrayNext('again')).toEqual({ to: 'thornfray' });
    expect(thornfrayNext('other')).toEqual({ to: 'royale', variant: 'respawn' });
    expect(thornfrayNext('menu')).toEqual({ to: 'home' });
  });
});
