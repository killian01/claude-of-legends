// A Thornfray's whole server path on the real sim (ADR 0035): the service
// (server/thornfray_service.ts) over the battle royale's factory handed each
// round (server/royale_build.ts, buildBoutSim on the shipped Wanderseed),
// two people's sockets faked and six house bots. They enter Last One
// Standing and start it at once, one gives an order now and then; every
// round starts with its seats and plays to its end, its result shown before
// the next, the match's result comes once after the last, and each round's
// replay is kept under its own id and plays back to the very sim that ran
// it.

import { describe, expect, it } from 'vitest';
import { royaleFactory } from '../server/royale_build';
import type { RoyaleReplay } from '../server/royale_match';
import type { RoyaleClient } from '../server/royale_service';
import type { RoyaleBuild, RoyaleSimFactory } from '../server/royale_sim';
import type { SeatReport } from '../server/seat_report';
import { ThornfrayService } from '../server/thornfray_service';
import type { ServerMsg } from '../src/net/protocol';
import { applyReplayEvent, loadRoyaleReplay, royaleReplayPlayable } from '../src/net/replay';
import { FRAY_GAMES, frayGameOf } from '../src/sim/content/bouts/games';
import { BOUT_SEATS, RESULT_S } from '../src/sim/content/bouts/match';
import type { Sim } from '../src/sim/sim';
import { loadPlanet } from './royale_planet';

const ROUNDS = frayGameOf('last_standing')!.rounds;

type Msg<T extends ServerMsg['t']> = Extract<ServerMsg, { t: T }>;

const connection = (id: number, accountId: number, name: string): RoyaleClient => ({
  id,
  accountId,
  name,
  guest: false,
  matchId: null,
  country: null,
  mobile: false,
  browser: 'other',
  system: 'other',
  pings: [],
  gaps: [],
  fps: [],
  quality: null,
});

describe('a Thornfray on the real sim', () => {
  it('plays its rounds to one result, each kept and played back alike', () => {
    // What each connection was sent, the snapshots trimmed.
    const inbox = new Map<number, ServerMsg[]>([
      [1, []],
      [2, []],
    ]);
    const replays = new Map<number, RoyaleReplay>();
    const seats: SeatReport[] = [];
    // The sim the factory built for each round, by its index.
    const built = new Map<number, RoyaleBuild>();
    const real = royaleFactory(loadPlanet);
    const factory: RoyaleSimFactory = (...args) => {
      const b = real(...args);
      built.set(b.replay.royale.bout!.index, b);
      return b;
    };
    const ash = connection(1, 41, 'ash');
    const birch = connection(2, 42, 'birch');
    let now = 1_000_000;
    let nextId = 700;
    // Snapshots with the round's block, and those with its result.
    let blocks = 0;
    let results = 0;
    // Snapshots to a person out for the round, whose champion watches
    // another (server/bout_watch.ts): how many, the units seen in them, and
    // those that did not hold exactly what the followed one's team sees.
    let watching = 0;
    let shown = 0;
    const wrong: unknown[] = [];
    const checkWatch = (msg: Msg<'snap'>): void => {
      const sim = [...built.values()].at(-1)!.sim;
      const self = msg.units.find((u) => u.d === 1)?.i ?? -1;
      const out = sim.royale.eliminated.includes(self);
      const wa = msg.royale?.wa;
      if (!wa) {
        const stands = [...sim.units.values()].some((u) => u.kind === 'champion' && !u.dead);
        if (out && stands) wrong.push({ time: msg.time, self });
        return;
      }
      watching++;
      const team = sim.units.get(wa.i)?.team ?? -1;
      const sees = [...sim.units.values()].filter((u) => sim.isVisible(team, u.id));
      shown += sees.length;
      const want = [self, ...sees.map((u) => u.id)].sort();
      const got = msg.units.map((u) => u.i).sort();
      if (!out || want.join() !== got.join()) wrong.push({ time: msg.time, self, wa, want, got });
    };
    const service: ThornfrayService = new ThornfrayService({
      send: (to, msg) => {
        const box = inbox.get(to)!;
        box.push(msg);
        if (msg.t === 'snap' && msg.royale?.st !== 'drop') checkWatch(msg);
        if (to === 1 && msg.t === 'snap' && msg.royale?.tf) {
          blocks++;
          if (msg.royale.tf.o) results++;
        }
        if (box.length > 2000) {
          const old = box.splice(0, 1000).filter((m) => m.t !== 'snap');
          box.unshift(...old);
        }
      },
      client: (id) => [ash, birch].find((c) => c.id === id),
      factory,
      games: FRAY_GAMES,
      newMatchId: () => nextId++,
      newSeed: (id) => id * 13,
      capacityLeft: () => 50 - service.load(),
      leaveQueues: () => undefined,
      bank: () => 0,
      appendSeat: (rec) => seats.push(rec),
      saveReplay: (id, record) => replays.set(id, record),
      now: () => now,
      log: () => undefined,
    });
    for (const [c, championId] of [
      [ash, 'torv'],
      [birch, 'maera'],
    ] as const) {
      service.handle(c, {
        t: 'thornfray',
        game: 'last_standing',
        championId,
        sigils: ['riftstep', 'mend'],
      });
    }
    service.handle(ash, { t: 'thornfray_start' });
    const of = <T extends ServerMsg['t']>(to: number, t: T): Msg<T>[] =>
      inbox.get(to)!.filter((m) => m.t === t) as Msg<T>[];
    for (let tick = 0; tick < 20 * 60 * 10 && of(1, 'thornfray_result').length === 0; tick++) {
      now += 50;
      service.tick();
      const last = inbox.get(1)!.at(-1);
      const r = last?.t === 'snap' ? last.royale : undefined;
      // An order now and then once landed.
      if (r?.st === 'play' && tick % 200 === 0) {
        const [x, y, z] = r.dusk.c;
        service.handle(ash, { t: 'move', x, y, z });
      }
    }
    const result = of(1, 'thornfray_result')[0]!;
    expect(result).toMatchObject({ g: 'last_standing', of: BOUT_SEATS, seat: 0 });
    expect(result.table).toHaveLength(BOUT_SEATS);
    // Seven points a round shared out: 7 + 6 + ... + 0, three times over.
    expect(result.table.reduce((a, row) => a + row[5], 0)).toBe(28 * ROUNDS);
    // Every takedown is one of the falls.
    const takedowns = result.table.reduce((a, row) => a + row[6], 0);
    const falls = result.table.reduce((a, row) => a + row[7], 0);
    expect(takedowns).toBeGreaterThan(0);
    expect(takedowns).toBeLessThanOrEqual(falls);
    expect(of(2, 'thornfray_result')).toHaveLength(1);
    expect(of(1, 'royale_result')).toEqual([]);
    expect(of(1, 'match_start').map((m) => m.royale?.tf?.b)).toEqual([0, 1, 2]);
    expect(blocks).toBeGreaterThan(ROUNDS * 7);
    expect(results).toBe(ROUNDS);
    // Out early, it watched for a while, and not only the one it follows.
    expect(wrong).toEqual([]);
    expect(watching).toBeGreaterThan(200);
    expect(shown).toBeGreaterThan(watching);
    expect(ash.matchId).toBeNull();
    expect(seats.map((s) => [s.queue, s.how, s.dropIn])).toEqual([
      ['thornfray', 'ended', false],
      ['thornfray', 'ended', false],
    ]);
    // Each round kept, its own sim; each plays back to where it ended.
    expect(result.replays).toHaveLength(ROUNDS);
    result.replays.forEach((id, i) => {
      const record = replays.get(id)!;
      expect(record.royale.bout?.index).toBe(i);
      expect(royaleReplayPlayable(record)).toBe(true);
      const again = loadRoyaleReplay(loadPlanet(), { ...record, picks: [...record.picks] })!;
      const teams = new Map<number, number>();
      for (const u of again.sim.units.values()) teams.set(u.id, u.team);
      const queue = [...record.events];
      let decidedAt = 0;
      while (again.sim.tickCount < record.ticks) {
        while (queue.length > 0 && queue[0]!.k === again.sim.tickCount) {
          applyReplayEvent(again.sim, teams, queue.shift()!);
        }
        again.sim.tick();
        if (!decidedAt && again.sim.royale!.bout!.ranking) decidedAt = again.sim.time;
      }
      expect(again.sim.time - decidedAt).toBeCloseTo(RESULT_S, 6);
      const live = built.get(i)!.sim as unknown as Sim;
      expect(again.sim.checksum()).toBe(live.checksum());
    });
  }, 300_000);
});
