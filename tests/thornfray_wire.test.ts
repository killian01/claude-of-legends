// A Thornfray on the wire (src/net/fray_wire.ts, src/net/goal_wire.ts,
// server/thornfray_snapshot.ts; ADR 0035): the tf block of eight rows at a
// round's start and again on a rejoin, the snapshot's tf (every count, the
// place, the goals, the result while it stands) sent when it changes, every
// goal primitive round trip, and the mirror keeping the last tf until a new
// match.

import { describe, expect, it } from 'vitest';
import { ClientWorld } from '../src/net/client_world';
import { goalOffWire, goalOnWire, type WireGoal } from '../src/net/goal_wire';
import type { ServerMsg } from '../src/net/protocol';
import type { SnapRoyale } from '../src/net/royale_wire';
import { boutLineOf, boutStartOf } from '../src/net/thornfray_client';
import { BOUT_SEATS } from '../src/sim/content/bouts/match';
import { Sim } from '../src/sim/sim';
import { thornfrayHarness } from './thornfray_harness';

type Snap = Extract<ServerMsg, { t: 'snap' }>;

// One person in Last One Standing, its first round built.
function entered(account = 1) {
  const h = thornfrayHarness();
  const a = h.connect(1, 'ash', account);
  h.enter(a);
  h.say(a, { t: 'thornfray_start' });
  const tf = (): SnapRoyale['tf'] => (h.last(1, 'snap') as Snap).royale!.tf;
  return { h, a, tf };
}

const LEVEL = { cs: [0, 0, 0, 0, 0, 0, 0, 0], pl: 1 };

describe("a round's start", () => {
  it('carries the game, the round, the seat and eight rows in seat order', () => {
    const { h } = entered();
    const start = h.last(1, 'match_start')!;
    const tf = start.royale!.tf!;
    expect(tf).toMatchObject({ g: 'last_standing', b: 0, n: 3, s: 0 });
    expect(tf.t).toHaveLength(BOUT_SEATS);
    tf.t.forEach(([unitId, name, championId, bot, side, points], seat) => {
      expect(h.sim().royale.bout!.seats[seat]).toBe(unitId);
      expect(h.sim().units.get(unitId)?.championId).toBe(championId);
      expect(name.length).toBeGreaterThan(0);
      expect(bot).toBe(seat === 0 ? 0 : 1);
      expect([side, points]).toEqual([null, 0]);
    });
    expect(tf.t[0]![1]).toBe('ash');
    expect(start.selfUnitId).toBe(tf.t[0]![0]);
    // The reader takes it as it is.
    expect(boutStartOf(JSON.parse(JSON.stringify(start.royale)))).toEqual(tf);
    // The next round's: the same order, the points of the one before.
    h.counts([1, 2, 3, 4, 5, 6, 7, 8]);
    h.nextBout();
    const next = h.last(1, 'match_start')!.royale!.tf!;
    expect(next.b).toBe(1);
    expect(next.t.map((r) => r[5])).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    for (const r of next.t) expect(h.sim().units.has(r[0])).toBe(true);
  });

  it('is sent again, whole, on a rejoin', () => {
    const { h, a } = entered(5);
    const first = h.last(1, 'match_start')!.royale!.tf!;
    h.step(10);
    h.close(a);
    const back = h.connect(2, 'ash', 5);
    h.enter(back);
    expect(back.matchId).not.toBeNull();
    expect(h.last(2, 'match_start')!.royale!.tf).toEqual(first);
  });
});

describe("the snapshot's tf", () => {
  it('tells every count, the place and the goals, when they change', () => {
    const { h, tf } = entered();
    h.step(1);
    expect(tf()).toEqual(LEVEL);
    h.step(1);
    expect(tf()).toBeUndefined();
    h.land();
    h.counts([2.5, 4, 0, 0, 0, 0, 0, 0]);
    const sim = h.sim();
    sim.goals = [
      { shape: 'carrier', at: { x: 1, y: 79.9, z: 2 }, radius: 2, holder: 1 },
      { shape: 'circle', at: { x: 0, y: 80, z: 0 }, radius: 6, holder: null },
    ];
    h.step(1);
    expect(tf()).toEqual({
      cs: [2, 4, 0, 0, 0, 0, 0, 0],
      pl: 2,
      g: [
        ['carrier', 1, 79.9, 2, 2, sim.royale.bout!.seats[1]],
        ['circle', 0, 80, 0, 6, null],
      ],
    });
    expect(boutLineOf({ tf: tf() })?.goals).toHaveLength(2);
    h.step(1);
    expect(tf()).toBeUndefined();
  });

  it('tells who holds each goal and who is taking it, in their order', () => {
    const { h, tf } = entered();
    h.land();
    const spot = { x: 0, y: 80, z: 0 };
    h.sim().goals = [0, 1].map(() => ({ shape: 'circle', at: spot, radius: 5.5, holder: null }));
    h.sim().claims = [
      { held: 1, taking: 0, share: 1 / 3, contested: true },
      { held: null, taking: null, share: 0, contested: false },
    ];
    h.step(1);
    expect(tf()!.gp).toEqual([
      [1, 0, 0.33, 1],
      [null, null, 0, 0],
    ]);
    expect(boutLineOf({ tf: tf() })?.claims).toEqual(tf()!.gp);
    h.step(1);
    expect(tf()).toBeUndefined();
  });

  it('tells the result once, while it stands', () => {
    const { h, tf } = entered();
    h.land();
    h.counts([0, 0, 0, 5, 0, 0, 0, 0]);
    while (!h.sim().royale.bout!.ranking) h.step(1);
    expect(tf()).toEqual({ cs: [0, 0, 0, 5, 0, 0, 0, 0], pl: 2, o: { w: 3 } });
    h.step(1);
    expect(tf()).toBeUndefined();
  });

  it('starts over at each round', () => {
    const { h, tf } = entered();
    h.step(2);
    h.nextBout();
    h.step(1);
    // The same block as the round before, sent again to the new seat.
    expect(tf()).toEqual(LEVEL);
  });
});

describe('a goal primitive', () => {
  it('makes the round trip in every shape, held or not', () => {
    const goals: WireGoal[] = [
      { shape: 'circle', at: { x: 1.234, y: -79.5, z: 3 }, radius: 6, holder: null },
      { shape: 'carrier', at: { x: 0, y: 80, z: 0.5 }, radius: 2, holder: 17 },
      { shape: 'target', at: { x: -40.25, y: 0, z: 69.1 }, radius: 3.5, holder: null },
    ];
    for (const g of goals) {
      const back = goalOffWire(JSON.parse(JSON.stringify(goalOnWire(g))));
      expect(back).toEqual({
        ...g,
        at: { x: Math.round(g.at.x * 100) / 100, y: g.at.y, z: g.at.z },
      });
    }
  });

  it('is refused off the wire when it is not one', () => {
    for (const bad of [
      null,
      ['ring', 0, 0, 0, 1, null],
      ['circle', 0, 0, 0, -1, null],
      ['circle', 0, 'x', 0, 1, null],
      ['carrier', 0, 0, 0, 1, 1.5],
      ['target', 0, 0, 0, 1],
    ]) {
      expect(goalOffWire(bad)).toBeNull();
    }
  });
});

describe('the mirror', () => {
  it('keeps the last tf between sends, and lets it go at a new match', () => {
    const world = new ClientWorld(
      () => undefined,
      new Sim(1).map,
      null,
      () => 0,
    );
    const start: ServerMsg = {
      t: 'match_start',
      selfUnitId: 1,
      team: 0,
      royale: { v: 'one_life', seats: 8 },
    };
    world.applyServer(start);
    const base: SnapRoyale = {
      v: 'one_life',
      st: 'play',
      de: 10,
      end: 130,
      dusk: { p: 0, c: [0, 80, 0], r: 40, pe: 30, sh: 0, b: 0.03 },
      alive: 8,
      people: 1,
    };
    const snap = (royale: SnapRoyale): Snap => ({
      t: 'snap',
      time: 1,
      units: [],
      gone: [],
      projectiles: [],
      zones: [],
      walls: [],
      self: null,
      events: [],
      winner: null,
      royale,
    });
    world.applyServer(snap({ ...base, tf: { cs: [3, 5], pl: 2 } }));
    world.applyServer(snap(base));
    expect(world.royaleView()?.tf).toEqual({ cs: [3, 5], pl: 2 });
    world.applyServer(start);
    world.applyServer(snap(base));
    expect(world.royaleView()).not.toHaveProperty('tf');
  });
});
