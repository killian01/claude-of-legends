import { expect, it } from 'vitest';
import { royaleFactory } from '../server/royale_build';
import { type RoyaleClient, RoyaleService } from '../server/royale_service';
import { graftOfferKey } from '../src/net/graft_choice';
import { applyReplayEvent, loadRoyaleReplay } from '../src/net/replay';
import type { SnapRoyale } from '../src/net/royale_wire';
import type { Sim } from '../src/sim/sim';
import { TICK_RATE } from '../src/sim/types';
import { loadPlanet } from './royale_planet';

// Each return uses a fresh connection for the same Guest. Run a second of
// actual bot play between visits. Switch cards on the fourth visit.
function visits(exit: 'leave' | 'disconnect') {
  const visitor = (id: number) => ({
    id,
    accountId: -1,
    name: 'visitor',
    guest: true,
    matchId: null,
    country: null,
    mobile: false,
    browser: 'other' as const,
    system: 'other' as const,
    pings: [],
    gaps: [],
    fps: [],
    quality: null,
  });
  let client: RoyaleClient = visitor(1);
  let now = 0;
  let next = 1;
  const frames: SnapRoyale[] = [];
  const service = new RoyaleService({
    standing: true,
    factory: royaleFactory(loadPlanet),
    newMatchId: () => next++,
    // A seed whose draw gives the returning visitor the same Dain seat.
    newSeed: () => 5,
    capacityLeft: () => 50,
    client: (id) => (client.id === id ? client : undefined),
    send: (id, msg) => {
      if (id === client.id && msg.t === 'snap' && msg.royale) frames.push(msg.royale);
      if (msg.t === 'error') throw new Error(msg.message);
    },
    leaveQueues: () => {},
    bank: () => null,
    appendSeat: () => {},
    saveReplay: () => {},
    now: () => now,
    log: (line) => {
      if (line.includes('failed')) throw new Error(line);
    },
  });
  const tick = (n = 1) => {
    for (let i = 0; i < n; i++) {
      now += 1000 / TICK_RATE;
      service.tick();
    }
  };
  tick();
  const match = service.matches.get(1)!.match;
  tick(40 * TICK_RATE);
  expect(match.stage).toBe('play');
  let seat: number | undefined;
  const offers: string[][] = [];
  let stale: string | undefined;
  const builds: string[][] = [];
  for (let i = 0; i < 4; i++) {
    if (i > 0) {
      if (exit === 'leave') service.handle(client, { t: 'leave' });
      service.disconnect(client);
      client = visitor(i + 1);
      tick(TICK_RATE);
    }
    // Exclude any offer earned by the bot between visits.
    if (seat !== undefined) expect(match.sim.royale.offers.has(seat)).toBe(false);
    const enteredAt = match.sim.time;
    // The page says hello first (server/main.ts), then sends its pick.
    expect(service.rejoin(client)).toBe(i > 0 && exit === 'disconnect');
    service.handle(client, {
      t: 'royale',
      v: 'respawn',
      championId: 'dain',
      sigils: ['riftstep', 'mend'],
      skin: 0,
    });
    expect(client.matchId).toBe(match.id);
    const unitId = match.players.get(client.id)!.unitId;
    seat ??= unitId;
    expect(unitId).toBe(seat);
    const unit = match.sim.units.get(unitId)!;
    expect(unit.championId).toBe('dain');
    frames.length = 0;
    tick();
    const first = frames[0]!;
    const held = first.gr ?? [];
    if (i === 0) expect(first.offer?.g).toBe('bough');
    if (first.offer) {
      expect(first.offer.prev).toBe(i === 0 ? undefined : 0);
      expect(first.offer.u).toBeCloseTo(enteredAt, 2);
      offers.push([...first.offer.c]);
      const pick = i === 3 ? 1 : 0;
      const card = first.offer.c[pick]!;
      const offer = graftOfferKey(first.offer.c, first.offer.u, held.length);
      if (stale) service.handle(client, { t: 'graft', pick: 2, offer: stale });
      service.handle(client, { t: 'graft', pick, offer });
      stale = offer;
      tick();
      expect(frames[1]!.gr).toEqual([...held, card]);
      expect(frames[1]!.offer).toBeUndefined();
    }
    builds.push([...unit.grafts]);
  }
  if (exit === 'leave') {
    const record = match.replayRecord()!;
    const { sim } = loadRoyaleReplay(loadPlanet(), { ...record, picks: [...record.picks] })!;
    const teams = new Map([...sim.units.values()].map((u) => [u.id, u.team]));
    const events = [...record.events];
    while (sim.tickCount < record.ticks) {
      while (events[0]?.k === sim.tickCount) applyReplayEvent(sim, teams, events.shift()!);
      sim.tick();
    }
    expect(sim.units.get(seat!)!.grafts).toEqual(builds[3]);
    expect(sim.checksum()).toBe((match.sim as unknown as Sim).checksum());
  }
  return { offers, builds };
}

for (const exit of ['disconnect', 'leave'] as const) {
  it(`keeps the first Bough without granting another on repeated Solo returns after ${exit}`, () => {
    const { offers, builds } = visits(exit);
    expect(offers).toHaveLength(exit === 'leave' ? 4 : 1);
    for (const cards of offers) expect(cards).toEqual(offers[0]);
    expect(builds[1]).toEqual(builds[0]);
    expect(builds[2]).toEqual(builds[0]);
    expect(builds[3]).toEqual(
      exit === 'leave' ? [...builds[0]!.slice(0, -1), offers[0]![1]] : builds[0],
    );
  }, 15000);
}
