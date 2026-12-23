// The Hunt on the server and the wire (docs/design/thornfray.md): a champion
// changes sides while the round runs, and everything that keeps a team
// beside it follows. The seat and the person on it (server/royale_match.ts),
// their orders, their snapshots' sight and identities, the mirror world that
// reads them (src/net/client_world.ts), and the replay, whose orders are
// checked against the team the unit is on when they come. Real rounds on the
// shipped Wanderseed.

import { describe, expect, it } from 'vitest';
import { royaleFactory } from '../server/royale_build';
import { RoyaleMatch } from '../server/royale_match';
import type { RoyalePerson } from '../server/royale_seats';
import { starOrchard } from '../server/star_orchard';
import { dealThornfray, nextBoutBuild, startRows } from '../server/thornfray_match';
import { ClientWorld } from '../src/net/client_world';
import type { ClientMsg, ServerMsg } from '../src/net/protocol';
import {
  applyReplayEvent,
  CHECK_TICKS,
  loadRoyaleReplay,
  royaleReplayPlayable,
} from '../src/net/replay';
import { boutLineOf } from '../src/net/thornfray_client';
import { frayGameOf } from '../src/sim/content/bouts/games';
import { HUNT } from '../src/sim/content/bouts/hunt';
import { HUNTER } from '../src/sim/content/bouts/hunter';
import { copy, dist, heading, type Vec3 } from '../src/sim/geo';
import { hunterTurn } from '../src/sim/royale/bouts/hunter';
import { along } from '../src/sim/royale/layout';
import type { Sim } from '../src/sim/sim';
import { DT } from '../src/sim/types';
import { loadPlanet } from './royale_planet';

import { farOut, idle, strikeDown } from './thornfray_fixture';

type Snap = Extract<ServerMsg, { t: 'snap' }>;

const person = (clientId: number, championId: string): RoyalePerson => ({
  clientId,
  owner: 100 + clientId,
  name: `p${clientId}`,
  guest: false,
  pick: { championId, sigils: ['riftstep', 'mend'], skin: 0 },
});

// A hosted round of The Hunt: persons on the first two seats, house bots on
// the rest, and a mirror world for each person.
function hosted(seed = 5) {
  const people = [person(1, 'torv'), person(2, 'vesk')];
  const m = dealThornfray(people, seed, frayGameOf('hunt')!);
  const build = nextBoutBuild(m, (owner) => owner - 100)!;
  const match = new RoyaleMatch(
    1,
    build.seed,
    build.kind.base,
    people,
    royaleFactory(loadPlanet),
    build.seats.length,
    1,
    { seats: build.seats, bout: build.bout },
  );
  const sim = match.sim as unknown as Sim;
  const mirrors = new Map(
    [1, 2].map((id) => {
      const world = new ClientWorld(() => {}, starOrchard().map);
      world.applyServer({
        t: 'match_start',
        selfUnitId: match.players.get(id)!.unitId,
        team: match.players.get(id)!.team,
        teams: sim.teamCount,
        royale: { v: 'respawn', seats: 8 },
      });
      return [id, world] as const;
    }),
  );
  const last = new Map<number, Snap>();
  const tick = (n = 1): void => {
    for (let i = 0; i < n; i++) {
      match.tick();
      for (const [id, world] of mirrors) {
        const snap = match.snapshotFor(id) as Snap;
        last.set(id, snap);
        world.applyServer(snap);
      }
    }
  };
  const unit = (seat: number) => sim.units.get(match.unitIds[seat]!)!;
  const hunter = () => hunterTurn(sim.royale!.bout);
  return { m, match, sim, mirrors, last, tick, unit, hunter };
}

// The same with nobody deciding, and the role brought to a person's seat
// (`first`), its guard run out: the first hunter, a bot, falls to it.
function hunting(first = 0, seed = 5) {
  const r = hosted(seed);
  while (r.sim.royale!.stage === 'drop') r.tick();
  idle(r.sim, r.match.unitIds);
  for (const id of r.match.unitIds) r.sim.units.get(id)!.holding = true;
  const start = (): void => r.tick(Math.round((HUNTER.warnS + HUNTER.guardS) / DT) + 3);
  // The hunter brought down by `seat`, which then hunts.
  const passTo = (seat: number): void => {
    strikeDown(r.sim, r.unit(r.hunter()!.seat).id, r.unit(seat).id);
    r.tick();
    start();
  };
  start();
  expect(r.match.unitIds.map((_, i) => i).slice(2)).toContain(r.hunter()!.seat);
  passTo(first);
  return { ...r, first, other: 1 - first, passTo };
}

describe('a champion that changes sides on the server', () => {
  it('takes its seat and its person with it, both ways', () => {
    const { match, first, other, passTo, hunter } = hunting();
    const of = (seat: number) => match.players.get(seat + 1)!;
    expect([of(first).team, of(other).team]).toEqual([1, 0]);
    expect(match.rankedSeats().map((s) => s.team)).toEqual(
      [0, 1, 2, 3, 4, 5, 6, 7].map((s) => (s === first ? 1 : 0)),
    );
    passTo(other);
    expect(hunter()!.seat).toBe(other);
    expect([of(first).team, of(other).team]).toEqual([0, 1]);
  });

  it('takes its orders by what its new side sees', () => {
    const { match, first, unit, tick, sim } = hunting();
    const [near, far] = [unit(3), unit(4)];
    near.pos = copy(unit(first).pos);
    far.pos = { ...farOut(sim) };
    far.statuses = [{ kind: 'untargetable', until: sim.time + 60 }];
    tick();
    const attack = (targetId: number): void =>
      match.handleCommand(first + 1, { t: 'attack', targetId });
    attack(far.id);
    expect(unit(first).attackTargetId).toBeNull();
    attack(near.id);
    expect(unit(first).attackTargetId).toBe(near.id);
    // The hunted see the hunter wherever it is.
    match.handleCommand(2 - first, { t: 'attack', targetId: unit(first).id });
    expect(unit(1 - first).attackTargetId).toBe(unit(first).id);
  });

  it('sees with its new side in its snapshots, and shows its new team and body to all', () => {
    const { first, other, unit, tick, sim, last, mirrors } = hunting();
    for (let s = 2; s < 8; s++) unit(s).pos = { ...farOut(sim) };
    for (let s = 2; s < 8; s++) {
      unit(s).statuses = [{ kind: 'untargetable', until: sim.time + 60 }];
    }
    tick(3);
    const seen = (id: number) => last.get(id)!.units.map((u) => u.i);
    expect(seen(first + 1)).not.toContain(unit(5).id);
    expect(seen(other + 1)).toContain(unit(5).id);
    expect(seen(other + 1)).toContain(unit(first).id);
    const [mine, theirs] = [mirrors.get(first + 1)!, mirrors.get(other + 1)!];
    expect([mine.selfTeam, theirs.selfTeam]).toEqual([1, 0]);
    expect(theirs.units.get(unit(first).id)!.team).toBe(1);
    expect(theirs.units.get(unit(first).id)!.radius).toBeCloseTo(unit(first).radius, 9);

    // The other person is named, then hunts: on the server its side turns as
    // it starts, on the page as it is named (src/net/hunter_side.ts).
    strikeDown(sim, unit(first).id, unit(other).id);
    tick();
    expect([unit(first).team, unit(other).team]).toEqual([0, 0]);
    expect([mine.selfTeam, theirs.selfTeam]).toEqual([0, 1]);
    expect(mine.units.get(unit(other).id)!.team).toBe(1);
    tick(Math.round(HUNTER.warnS / DT) + 1);
    expect([mine.selfTeam, theirs.selfTeam]).toEqual([0, 1]);
    expect(mine.units.get(unit(first).id)!.team).toBe(0);
    expect(mine.units.get(unit(other).id)!.team).toBe(1);
    expect(theirs.units.get(unit(other).id)!.radius).toBeCloseTo(unit(other).radius, 9);
    // The new hunter keeps no picture of the ones it no longer sees.
    expect(theirs.units.has(unit(5).id)).toBe(false);
    expect(theirs.units.has(unit(first).id)).toBe(false);
    expect(mine.units.has(unit(5).id)).toBe(true);
  });

  it('takes what it has in flight and on the ground, in the mirrors too', () => {
    const { first, other, unit, tick, sim, mirrors } = hunting();
    const at = copy(unit(other).pos);
    const common = { sourceId: unit(first).id, team: 1, power: { ad: 0, ap: 0 } };
    sim.projectiles.set(9001, {
      ...common,
      id: 9001,
      pos: copy(at),
      dir: { x: 0, y: 0, z: 0 } as typeof at,
      speed: 0,
      radius: 0.5,
      maxRange: 9,
      traveled: 0,
      homingTargetId: null,
      pierce: true,
      hitIds: new Set(),
      onHit: [],
      allyEffects: [],
      chain: null,
      leaveWall: null,
      aftershock: null,
      splashOnHit: null,
      vfx: null,
    });
    sim.zones.set(9002, {
      ...common,
      id: 9002,
      pos: copy(at),
      radius: 3,
      until: sim.time + 60,
      tickEvery: 1,
      nextTickAt: sim.time + 60,
      onEnter: [],
      onTick: [],
      allyOnTick: [],
      detonateAt: null,
      onDetonate: [],
      entered: new Set(),
      reveal: false,
      boundary: null,
      boundaryNextAt: new Map(),
      insideIds: new Set(),
      leaveZone: null,
      vfx: null,
    });
    tick();
    const theirs = mirrors.get(other + 1)!;
    expect([theirs.projectiles.get(9001)!.team, theirs.zones.get(9002)!.team]).toEqual([1, 1]);
    strikeDown(sim, unit(first).id, unit(other).id);
    tick(2);
    expect([theirs.projectiles.get(9001)!.team, theirs.zones.get(9002)!.team]).toEqual([0, 0]);
  });
});

describe('the role on the wire', () => {
  it('says who is about to hunt and from when, then who hunts, then that it burns', () => {
    const r = hosted();
    while (r.sim.royale!.stage === 'drop') r.tick();
    idle(r.sim, r.match.unitIds);
    for (const id of r.match.unitIds) r.sim.units.get(id)!.holding = true;
    // The block as the mirror keeps it: the last one sent.
    const line = () => boutLineOf(r.mirrors.get(1)!.royaleView())!;
    r.tick();
    const seat = r.hunter()!.seat;
    const from = line().hunter!;
    expect(from).toMatchObject({ seat, weak: false });
    expect(from.at).toBeGreaterThan(r.sim.time);
    expect(line().goals).toMatchObject([{ shape: 'target', holder: r.unit(seat).id }]);
    r.tick(Math.round(HUNTER.warnS / DT) + 1);
    expect(line().hunter!.at).toBeLessThanOrEqual(r.sim.time);
    expect(line().goals).toMatchObject([{ shape: 'carrier', holder: r.unit(seat).id }]);
    r.tick(Math.round(HUNTER.staleS / DT) + 2);
    expect(line().hunter).toMatchObject({ seat, weak: true });
    // Each for itself: no scores for two sides, and the seats' sides now.
    expect(line().ss).toBeNull();
    const rows = startRows(r.m, r.match.unitIds, (s) => ({
      name: '',
      bot: false,
      side: r.unit(s).team === 1 ? 1 : 0,
    }));
    expect(rows.map((row) => row[4])).toEqual(rows.map((_, s) => (s === seat ? 1 : 0)));
  });
});

describe('what each side is told of the other', () => {
  it('tells the hunter alone where the nearest is, and one of the hunted that it is after it', () => {
    const { first, other, unit, tick, sim, last, mirrors } = hunting();
    const [me, prey] = [unit(first), unit(other)];
    // The other person 12 m off, everyone else on the far side of the globe,
    // out of the hunter's sight.
    const ground = sim.royaleMode!.ground;
    const p = me.pos as Vec3;
    const at = along(p, heading(p, 1) as Vec3, 12, sim.royaleMode!.layout.radius);
    for (let s = 0; s < 8; s++) {
      const u = unit(s);
      if (s !== first) u.pos = { ...(s === other ? ground.nearestWalkable(at)! : farOut(sim)) };
      if (s !== first) u.statuses = [{ kind: 'untargetable', until: sim.time + 60 }];
    }
    tick(11);
    // The block as each mirror keeps it.
    const line = (seat: number) => boutLineOf(mirrors.get(seat + 1)!.royaleView())!;
    const told = line(first).prey!;
    expect(dist(told, prey.pos)).toBeLessThan(0.05);
    expect(line(other).prey).toBeUndefined();
    expect(line(other).chased).toBeUndefined();
    // Out of its sight as well, looked for every half second.
    prey.pos = { ...farOut(sim) };
    tick();
    expect(last.get(first + 1)!.units.map((u) => u.i)).not.toContain(prey.id);
    expect(dist(line(first).prey!, told)).toBeLessThan(0.05);
    tick(10);
    expect(dist(line(first).prey!, prey.pos)).toBeLessThan(0.05);
    // After it: near, and walking to it.
    prey.pos = { ...ground.nearestWalkable(at)! };
    sim.orderMove(me.id, prey.pos.x, prey.pos.z, prey.pos.y);
    tick(2);
    expect(line(other).chased).toBe(true);
    expect(line(first).chased).toBeUndefined();
  });
});

describe('what the takedowns made of a champion, on the wire', () => {
  it('reaches the page with its new body as it grows, and as a fall takes it back', () => {
    const { first, other, unit, mirrors, sim, tick } = hunting();
    // Everyone in sight of the other person, who sees the giant anyway.
    const seen = () => mirrors.get(other + 1)!.units.get(unit(first).id)!;
    // Bringing the first giant down was a step already.
    expect(unit(first).stature).toBe(1);
    expect(seen().stature).toBe(1);
    strikeDown(sim, unit(5).id, unit(first).id);
    tick();
    expect(unit(first).stature).toBe(2);
    expect([seen().stature, seen().radius]).toEqual([2, unit(first).radius]);
    // Down: the fallen person watches the one that did it, crown and all.
    const taker = unit(other);
    strikeDown(sim, unit(first).id, taker.id);
    tick();
    expect(unit(first).stature).toBe(1);
    expect(taker.stature).toBe(3);
    const own = mirrors.get(other + 1)!.units.get(taker.id)!;
    expect([own.stature, own.radius]).toEqual([3, taker.radius]);
    expect(mirrors.get(first + 1)!.units.get(taker.id)?.stature).toBe(3);
  });
});

describe('a replay of The Hunt', () => {
  it('plays back to the same checksums, orders of a champion that changed sides included', () => {
    const { match, sim, tick, hunter } = hosted(5);
    const checks: number[] = [];
    const held = new Set<number>();
    // Orders at anyone, in sight or not: some of them only one team may give.
    let refused = 0;
    while (sim.royale!.stage !== 'over') {
      const n = sim.tickCount;
      if (sim.royale!.stage === 'play' && n % 7 === 0) {
        for (const id of [1, 2]) {
          const targetId = match.unitIds[(n / 7 + id) % 8]!;
          const me = match.players.get(id)!;
          if (me.team === 1 && !sim.isVisible(1, targetId)) refused++;
          const [x, y, z] = Object.values(sim.royale!.dusk.now.center) as number[];
          const msg = n % 3 === 0 ? { t: 'move', x, y, z } : { t: 'attack', targetId };
          match.handleCommand(id, msg as ClientMsg);
        }
      }
      tick();
      if (hunter()?.hunting) held.add(hunter()!.seat);
      if (sim.tickCount % CHECK_TICKS === 0) checks.push(sim.checksum());
    }
    expect(held.has(0) || held.has(1)).toBe(true);
    expect(refused).toBeGreaterThan(0);
    const record = match.replayRecord()!;
    expect(record.picks.every((p) => p.team === 0)).toBe(true);
    expect(record.royale.bout?.kind).toBe(HUNT.id);
    expect(royaleReplayPlayable(record)).toBe(true);
    const again = loadRoyaleReplay(loadPlanet(), { ...record, picks: [...record.picks] })!.sim;
    const teams = new Map(match.unitIds.map((id) => [id, 0]));
    const queue = [...record.events];
    const replayed: number[] = [];
    while (again.tickCount < record.ticks) {
      while (queue[0]?.k === again.tickCount) applyReplayEvent(again, teams, queue.shift()!);
      again.tick();
      if (again.tickCount % CHECK_TICKS === 0) replayed.push(again.checksum());
    }
    expect(replayed).toEqual(checks);
    expect(again.checksum()).toBe(sim.checksum());
  }, 120_000);
});
