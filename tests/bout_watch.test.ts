// A champion out for a Thornfray's round watches the rest of it
// (server/bout_watch.ts, the mode block's wa, src/game/crew_watch.ts): it
// follows whoever took it down, then whoever took that one down, else the
// standing champion with the most health, and is sent what that one's team
// sees and nothing it does not. Whoever stands is sent what they always
// were, and a battle royale's One life has none of it.

import { describe, expect, it } from 'vitest';
import { BoutWatch } from '../server/bout_watch';
import { RoyaleMatch } from '../server/royale_match';
import type { RoyaleBuild } from '../server/royale_sim';
import { buildRoyaleSnapshot } from '../server/royale_snapshot';
import { starOrchard } from '../server/star_orchard';
import { CrewCamera } from '../src/game/crew_watch';
import { ClientWorld } from '../src/net/client_world';
import type { ServerMsg } from '../src/net/protocol';
import type { Vec3 } from '../src/sim/geo';
import type { Unit } from '../src/sim/unit';
import { FakeRoyaleSim, fakeFactory, spot } from './royale_fake';
import { thornfrayHarness } from './thornfray_harness';

type Snap = Extract<ServerMsg, { t: 'snap' }>;

// Eight champions on one ring, 20 m apart or more, each its own team, each
// out of the others' sight; as many near one of them as a test moves there.
function field() {
  const sim = new FakeRoyaleSim('one_life');
  const seats: Unit[] = [];
  for (let i = 0; i < 8; i++) seats.push(sim.addChampion(i, 'fenn', spot(i, 8)));
  sim.royale.stage = 'play';
  const watch = new BoutWatch();
  const fall = (victim: number, killer: number | null): void => {
    sim.takedown(seats[victim]!.id, killer === null ? 0 : seats[killer]!.id);
    watch.note(sim.tick());
  };
  const of = (seat: number): number | null => {
    const w = watch.of(sim, seats[seat]!.id);
    return w ? seats.findIndex((u) => u.id === w.unitId) : null;
  };
  return { sim, seats, watch, fall, of };
}

describe('whom a champion out for the round follows', () => {
  it('nobody while it stands', () => {
    const f = field();
    f.fall(1, 2);
    expect(f.of(0)).toBeNull();
    expect(f.of(2)).toBeNull();
  });

  it('its taker, then whoever took that one down, up the line', () => {
    const f = field();
    f.fall(0, 1);
    expect(f.of(0)).toBe(1);
    f.fall(1, 2);
    expect(f.of(0)).toBe(2);
    // Two of the line gone between two looks.
    f.fall(2, 3);
    f.fall(3, 4);
    expect(f.of(0)).toBe(4);
    expect(f.of(1)).toBe(4);
  });

  it('the standing champion with the most health when nobody took it down', () => {
    const f = field();
    f.seats[5]!.hp = f.seats[5]!.maxHp + 200;
    f.fall(0, null);
    expect(f.of(0)).toBe(5);
    // And keeps to it, whoever has more health now.
    f.seats[6]!.hp = f.seats[5]!.hp + 200;
    expect(f.of(0)).toBe(5);
    f.fall(5, null);
    expect(f.of(0)).toBe(6);
  });

  it('two that took each other down follow the healthiest too', () => {
    const f = field();
    f.seats[7]!.hp += 50;
    f.sim.takedown(f.seats[0]!.id, f.seats[1]!.id);
    f.sim.takedown(f.seats[1]!.id, f.seats[0]!.id);
    f.watch.note(f.sim.tick());
    expect(f.of(0)).toBe(7);
    expect(f.of(1)).toBe(7);
  });

  it("nobody's sight goes to a side that still stands", () => {
    const f = field();
    f.seats[1]!.team = f.seats[0]!.team;
    f.fall(0, 2);
    expect(f.of(0)).toBeNull();
    f.fall(1, 3);
    expect(f.of(0)).toBe(2);
  });
});

// The person of seat 0 in Last One Standing's first round, landed; and one
// more person on seat 1.
function round() {
  const h = thornfrayHarness();
  const a = h.connect(1, 'ash');
  const b = h.connect(2, 'birch');
  h.enter(a);
  h.enter(b);
  h.say(a, { t: 'thornfray_start' });
  h.land();
  const sim = h.sim();
  const seats = sim.royale.bout!.seats;
  const unit = (seat: number): Unit => sim.units.get(seats[seat]!)!;
  const put = (seat: number, at: Vec3): void => {
    unit(seat).pos = { ...at };
  };
  // Everyone far from everyone.
  seats.forEach((_, i) => {
    put(i, spot(i, 8));
  });
  const snap = (to = 1): Snap => h.last(to, 'snap')!;
  return { h, sim, unit, put, snap };
}
const ids = (s: Snap): number[] => s.units.map((u) => u.i).sort((a, b) => a - b);

describe('what a champion out for the round is sent', () => {
  it("is the followed champion's sight, and nothing of a hidden one", () => {
    const f = round();
    const taker = f.unit(3);
    // One beside the taker, the others out of its sight.
    f.put(4, { ...taker.pos, x: taker.pos.x + 2 } as Vec3);
    const seen = f.sim.addProjectile(f.unit(4).id, 4, taker.pos as Vec3);
    const hidden = f.sim.addProjectile(f.unit(6).id, 6, f.unit(6).pos as Vec3);
    f.h.step(1);
    expect(ids(f.snap())).toEqual([f.unit(0).id]);
    f.sim.takedown(f.unit(0).id, taker.id);
    f.h.step(1);
    const s = f.snap();
    expect(ids(s)).toEqual([f.unit(0).id, taker.id, f.unit(4).id].sort((a, b) => a - b));
    expect(s.projectiles.map((p) => p.i)).toEqual([seen.id]);
    expect(s.royale!.wa?.i).toBe(taker.id);
    // Nothing on the wire says where a hidden one stands, nor its bolt.
    for (const seat of [1, 2, 5, 6, 7]) {
      const at = f.unit(seat).pos as Vec3;
      expect(JSON.stringify([s.units, s.projectiles, s.zones])).not.toContain(
        `"x":${Math.round(at.x * 100) / 100},"z":${Math.round(at.z * 100) / 100}`,
      );
    }
    expect(s.projectiles.some((p) => p.i === hidden.id)).toBe(false);
    // Its own state, score and place stay its own.
    expect(s.self?.dead).toBe(true);
    expect(s.royale!.score).toBe(0);
    expect(s.royale!.place).toBe(8);
  });

  it('moves on with whoever took the followed one down', () => {
    const f = round();
    f.sim.takedown(f.unit(0).id, f.unit(3).id);
    f.h.step(1);
    f.sim.takedown(f.unit(3).id, f.unit(5).id);
    f.h.step(1);
    const s = f.snap();
    expect(s.royale!.wa?.i).toBe(f.unit(5).id);
    expect(ids(s)).toEqual([f.unit(0).id, f.unit(5).id].sort((a, b) => a - b));
    expect(s.gone).toContain(f.unit(3).id);
  });

  it('lets go with the next round, the champion standing again', () => {
    const f = round();
    f.sim.takedown(f.unit(0).id, f.unit(3).id);
    f.h.step(1);
    f.h.nextBout();
    f.h.step(2);
    const s = f.h.last(1, 'snap')!;
    expect(s.royale).not.toHaveProperty('wa');
    expect(s.units.map((u) => u.i)).toEqual([f.h.sim().royale.bout!.seats[0]]);
  });

  it('changes nothing of what those still standing are sent', () => {
    // The same round twice, the first person's seat falling to seat 3 in
    // one of them only by a person, in the other by a bot in their place.
    const watched = round();
    const plain = round();
    plain.h.close(plain.h.clients.get(1)!);
    for (const f of [watched, plain]) {
      f.sim.takedown(f.unit(0).id, f.unit(3).id);
      f.h.step(3);
    }
    const strip = (s: Snap): unknown => {
      const { people: _, ...royale } = s.royale!;
      return { ...s, royale };
    };
    const s = watched.snap(2);
    expect(s.royale).not.toHaveProperty('wa');
    expect(ids(s)).toEqual([watched.unit(1).id]);
    expect(strip(s)).toEqual(strip(plain.snap(2)));
  });
});

describe("a battle royale's One life", () => {
  const person = (clientId: number) => ({
    clientId,
    owner: clientId,
    name: `p${clientId}`,
    guest: false,
    pick: { championId: 'fenn', sigils: ['zephyr', 'sear'] as [string, string], skin: 0 },
  });

  it('sends a fallen seat its own champion and nobody else', () => {
    const fake = fakeFactory();
    const build = (...args: Parameters<typeof fake.factory>): RoyaleBuild => fake.factory(...args);
    const m = new RoyaleMatch(1, 7, 'one_life', [person(1)], build, 6);
    const sim = fake.sims.at(-1)!;
    while (sim.royale.stage === 'drop') m.tick();
    const [own, taker] = m.unitIds;
    sim.takedown(own!, taker!);
    const events = m.tick();
    const s = m.snapshotFor(1) as Snap;
    expect(s.units.map((u) => u.i)).toEqual([own]);
    expect(s.royale).not.toHaveProperty('wa');
    // Word for word what the snapshot is with no watching at all.
    const p = m.players.get(1)!;
    const bare = buildRoyaleSnapshot(
      sim,
      { unitId: p.unitId, team: p.team, known: new Set(), seat: { ack: 0, ackAt: 0 } },
      events,
      {
        seat: (id) => m.seatLabel(id),
        seats: 6,
        people: 1,
        caches: s.royale!.caches !== undefined,
      },
    ) as Snap;
    expect({ ...s, gone: [] }).toEqual({ ...bare, gone: [] });
  });
});

describe('the camera of a champion out for the round', () => {
  const SELF = 1;
  const at = { x: 0, y: 80, z: 0 };
  const body = (i: number, over = {}) => ({ i, ...at, h: 500, m: 900, ...over });
  const block = (wa?: number): Snap['royale'] =>
    ({
      v: 'one_life',
      st: 'play',
      de: 0,
      end: 100,
      dusk: { p: 0, c: [0, 80, 0], r: 60, pe: 90, sh: 0, b: 0 },
      alive: 7,
      people: 1,
      score: 0,
      ...(wa === undefined
        ? {}
        : { wa: { i: wa, c: 'fenn', sk: 0, t: wa - 1, at: [0, 80, 0], h: 500, m: 900 } }),
    }) as Snap['royale'];
  const snap = (units: Snap['units'], royale: Snap['royale'], gone: number[] = []): Snap =>
    ({
      t: 'snap',
      time: 1,
      units,
      gone,
      projectiles: [],
      zones: [],
      walls: [],
      self: null,
      events: [],
      winner: null,
      royale,
    }) as Snap;

  function camera() {
    const world = new ClientWorld(() => undefined, starOrchard().map);
    world.applyServer({
      t: 'match_start',
      matchId: 1,
      selfUnitId: SELF,
      team: 0,
      seed: 1,
      royale: { variant: 'one_life', seats: 8, planet: 'wanderseed' },
    } as unknown as ServerMsg);
    const calls: string[] = [];
    const cam = new CrewCamera(
      world,
      { watchUnit: (id) => calls.push(`watch ${id}`), recenterCamera: () => calls.push('center') },
      SELF,
      0,
      (id) => calls.push(`see ${id}`),
    );
    const step = (s: Snap): string[] => {
      world.applyServer(s);
      cam.tick();
      return calls.splice(0);
    };
    return { cam, step, calls };
  }
  const known = (i: number, over = {}) => body(i, { k: 'champion', t: i - 1, c: 'fenn', ...over });

  it('follows whom the server names, with their sight, and lets go standing', () => {
    const { step } = camera();
    expect(step(snap([known(SELF)], block()))).toEqual([]);
    expect(step(snap([body(SELF, { d: 1, h: 0 }), known(4)], block(4)))).toEqual([
      'see 4',
      'watch 4',
      'center',
    ]);
    // Once, not every tick: a look elsewhere is the viewer's.
    expect(step(snap([body(SELF, { d: 1, h: 0 }), body(4)], block(4)))).toEqual([]);
    expect(step(snap([body(SELF, { d: 1, h: 0 }), known(6)], block(6), [4]))).toEqual([
      'see 6',
      'watch 6',
      'center',
    ]);
    expect(step(snap([body(SELF)], block(), [6]))).toEqual(['see null', 'watch null', 'center']);
  });

  it('takes the same champion up again after a lost connection', () => {
    const { cam, step, calls } = camera();
    step(snap([known(SELF, { d: 1, h: 0 }), known(4)], block(4)));
    cam.reset();
    expect(calls.splice(0)).toEqual(['see null']);
    expect(step(snap([body(SELF, { d: 1, h: 0 }), body(4)], block(4)))).toEqual([
      'see 4',
      'watch 4',
      'center',
    ]);
  });
});
