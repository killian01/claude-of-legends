// What a visitor can actually pick in a standing Solo, including any
// pending offer ahead of the Arrival and the bot's already held Grafts.
// COL_GRAFT_ARRIVAL_BENCH=1 vitest run tests/graft_arrival.test.ts --maxWorkers=1 --silent=false
import { expect, it } from 'vitest';
import { earnSoloCrest } from '../server/progress';
import { royaleFactory } from '../server/royale_build';
import { type RoyaleClient, RoyaleService } from '../server/royale_service';
import { graftOfferKey } from '../src/net/graft_choice';
import type { Progress } from '../src/net/progress';
import type { ServerMsg } from '../src/net/protocol';
import type { SnapRoyale } from '../src/net/royale_wire';
import { GRAFTS } from '../src/sim/content/grafts';
import { offerCtx } from '../src/sim/royale/grafts';
import { DROP_S, JOIN_UNTIL_END_S, PLAY_S, ROYALE_SEATS } from '../src/sim/royale/types';
import { Sim } from '../src/sim/sim';
import { TICK_RATE } from '../src/sim/types';
import { near } from './royale_fake';
import { loadPlanet } from './royale_planet';

const PRESS = ['hunters_eye', 'bloodsap'];
const ESCAPE = ['last_rush', 'second_breath'];

function standing(seed: number) {
  const client: RoyaleClient = {
    id: 1,
    accountId: -1,
    name: 'visitor',
    guest: true,
    matchId: null,
    country: null,
    mobile: false,
    browser: 'other',
    system: 'other',
    gaps: [],
    pings: [],
    fps: [],
    quality: null,
  };
  const snaps: SnapRoyale[] = [];
  const points: Extract<ServerMsg, { t: 'points' }>[] = [];
  const progress: Progress = { champions: {} };
  let total = 0;
  let now = 0;
  let next = 1;
  const service = new RoyaleService({
    standing: true,
    factory: royaleFactory(loadPlanet),
    newMatchId: () => next++,
    newSeed: () => seed,
    capacityLeft: () => 50,
    client: (id) => (id === client.id ? client : undefined),
    send: (_id, msg) => {
      if (msg.t === 'points') points.push(msg);
      if (msg.t === 'snap' && msg.royale) snaps.push(msg.royale);
      if (msg.t === 'match_start') expect(msg.dropIn).toBe(true);
      if (msg.t === 'error') throw new Error(msg.message);
    },
    leaveQueues: () => {},
    bank: (_owner, delta) => {
      total += delta;
      return total;
    },
    earnSoloCrest: (_owner, championId) => earnSoloCrest(progress, championId, now),
    appendSeat: () => {},
    saveReplay: () => {},
    now: () => now,
    log: (line) => {
      if (line.includes('failed')) throw new Error(line);
    },
  });
  service.tick();
  const match = service.matches.get(1)!.match;
  const sim = match.sim;
  if (!(sim instanceof Sim)) throw new Error('Expected the Wanderseed simulation');
  expect(match.openBotSeats).toBe(ROYALE_SEATS);
  const tick = () => {
    now = (sim.tickCount + 1) * (1000 / TICK_RATE);
    service.tick();
  };
  const playTo = (seconds: number) => {
    while (sim.tickCount < (DROP_S + seconds) * TICK_RATE) tick();
    expect(match.stage).toBe('play');
  };
  return { client, service, match, sim, snaps, tick, playTo, points, progress };
}

function visit(
  { client, service, match, sim, snaps, tick }: ReturnType<typeof standing>,
  championId: string,
) {
  const r = match.sim.royale;
  const before = new Map(
    match.unitIds.map((id) => [
      id,
      {
        held: [...(r.grafts.get(id) ?? [])],
        rush: sim.units.get(id)!.graftRushAt > sim.time,
        queue: [...(r.offers.get(id) ?? [])],
      },
    ]),
  );
  const ctx = offerCtx(sim.royaleMode!, sim);
  service.handle(client, {
    t: 'royale',
    v: 'respawn',
    championId,
    sigils: ['riftstep', 'mend'],
    skin: 0,
  });
  expect(client.matchId).toBe(match.id);
  const id = match.players.get(client.id)!.unitId;
  const u = sim.units.get(id)!;
  expect(u.championId).toBe(championId);
  const { held, queue } = before.get(id)!;
  const rushCooling = held.includes('last_rush') && u.graftRushAt > sim.time;
  expect(rushCooling).toBe(false);
  tick();
  const first = snaps[0]!;
  expect(first.gr ?? []).toEqual(held);
  const offer = first.offer;
  if (!offer) throw new Error(`No first offer for ${championId} at ${sim.time}s`);
  const head = r.offers.get(id)![0]!;
  expect(offer.c).toEqual(head.cards);
  expect(new Set(offer.c).size).toBe(3);
  const pending = queue.includes(head);
  // Boughs cannot repeat. A new Arrival draw also excludes the other
  // offers in the queue and cards ruled out by the phase.
  const claimed = new Set([...held, ...queue.flatMap((o) => o.cards)]);
  const eligible = (card: string) => !claimed.has(card) && (GRAFTS[card]!.offerIf?.(ctx) ?? true);
  for (const card of offer.c) {
    if (GRAFTS[card]!.grade !== 'sprout') {
      expect(held).not.toContain(card);
      if (!pending) expect(eligible(card)).toBe(true);
    }
  }
  const has = (plan: string[]) => plan.some((card) => offer.c.includes(card));
  if (!pending) {
    expect(offer.g).toBe('bough');
    for (const plan of [PRESS, ESCAPE]) if (plan.some(eligible)) expect(has(plan)).toBe(true);
  }
  // Pick exactly the first card received over the wire, and check both
  // the simulation and the next personal snapshot.
  const command = {
    t: 'graft' as const,
    pick: 0,
    offer: graftOfferKey(offer.c, offer.u, first.gr?.length ?? 0),
  };
  const stats = match.players.get(client.id)!.stats;
  expect(stats.firstGraftTick).toBeUndefined();
  service.handle(client, { ...command, offer: 'stale' });
  expect(stats.firstGraftTick).toBeUndefined();
  expect(service.handle(client, command)).toBe(true);
  expect(stats.firstGraftTick).toBe(sim.tickCount);
  const recorded = match.replayEvents.length;
  service.handle(client, command);
  expect(match.replayEvents).toHaveLength(recorded);
  expect(match.replayEvents.at(-1)?.c).toEqual({ t: 'graft', pick: 0 });
  const expected = [...held, offer.c[0]];
  expect(u.grafts).toEqual(expected);
  tick();
  expect(snaps[1]!.gr).toEqual(expected);
  return {
    championId,
    held,
    pending,
    botRushCooling: held.includes('last_rush') && before.get(id)!.rush,
    rushCooling,
    both: has(PRESS) && has(ESCAPE),
    early: sim.time < DROP_S + 60,
    missingPress: !has(PRESS),
    missingEscape: !has(ESCAPE),
    pressHeld: PRESS.every((card) => held.includes(card)),
    escapeHeld: ESCAPE.every((card) => held.includes(card)),
    cards: offer.c,
  };
}

it('keeps the first crest after a Graft, an attack and an early return to the menu', () => {
  const run = standing(17);
  const { client, service, match, sim, tick, playTo, points, progress } = run;
  playTo(1);
  visit(run, 'dain');
  playTo(8);
  const player = match.players.get(client.id)!;
  expect(player.credit?.liveOrder).toBeUndefined();
  const me = sim.units.get(player.unitId)!;
  const foe = match.unitIds.map((id) => sim.units.get(id)!).find((u) => u !== me && !u.dead)!;
  sim.detachPolicy(foe.id);
  sim.orderStop(foe.id);
  if (me.pos.y === undefined) throw new Error('Expected the Wanderseed sphere');
  foe.pos = near({ ...me.pos, y: me.pos.y }, 1.5);
  foe.hp = 1;
  tick();
  const before = me.kills;
  service.handle(client, { t: 'attack', targetId: me.id });
  expect(player.credit?.liveOrder).toBeUndefined();
  service.handle(client, { t: 'attack', targetId: foe.id });
  for (let i = 0; i < 3 * TICK_RATE && !foe.dead; i++) tick();
  expect(me.kills).toBe(before + 1);
  expect(points.filter((m) => m.reason === 'kill')).toEqual([
    expect.objectContaining({ delta: 10, soloCrest: { championId: 'dain', count: 1 } }),
  ]);
  service.handle(client, { t: 'leave' });
  expect(client.matchId).toBeNull();
  expect(match.stage).toBe('play');
  expect(progress).toEqual({ champions: {}, soloCrests: ['dain'] });
});

it('lets the visitor take the first card at landing and after the bot picked', () => {
  const landing = standing(17);
  landing.playTo(0);
  expect(visit(landing, 'dain')).toMatchObject({ held: [], pending: true, both: true });
  const later = standing(17);
  later.playTo(1);
  const first = visit(later, 'dain');
  expect(first.held).toHaveLength(1);
  expect(first).toMatchObject({ pending: false, both: true });
});

if (process.env.COL_GRAFT_ARRIVAL_BENCH === '1') {
  it('reports the first personal offer across the joinable Solo window', () => {
    const champions = ['dain', 'ashvyn', 'sylra'];
    const trials: ReturnType<typeof visit>[] = [];
    for (let seed = 1; seed <= 5; seed++) {
      const base = standing(seed);
      // One all-bot timeline per seed. Each visit gets its own matching
      // server and checkpoint, so no previous visit can skew the next draw.
      for (let s = 10; s < PLAY_S - JOIN_UNTIL_END_S; s += 20) {
        base.playTo(s);
        const checkpoint = base.sim.snapshot();
        for (const champion of champions) {
          const branch = standing(seed);
          branch.sim.restore(checkpoint);
          expect(branch.sim.checksum()).toBe(base.sim.checksum());
          trials.push(visit(branch, champion));
        }
      }
    }
    for (const champion of champions) {
      const group = trials.filter((t) => t.championId === champion);
      const early = group.filter((t) => t.early);
      console.log({
        champion,
        picks: group.length,
        both: group.filter((t) => t.both).length,
        firstMinuteBoth: group.filter((t) => t.early && t.both).length,
        firstMinutePicks: early.length,
        pending: group.filter((t) => t.pending).length,
        pendingMissingPlan: group.filter((t) => t.pending && !t.both).length,
        missingPress: group.filter((t) => t.missingPress).length,
        missingEscape: group.filter((t) => t.missingEscape).length,
        pressHeld: group.filter((t) => t.pressHeld).length,
        escapeHeld: group.filter((t) => t.escapeHeld).length,
        inherited: group.filter((t) => t.held.length > 0).length,
        inheritedLastRush: group.filter((t) => t.held.includes('last_rush')).length,
        botRushCooling: group.filter((t) => t.botRushCooling).length,
        rushCooling: group.filter((t) => t.rushCooling).length,
        uniqueHands: new Set(group.map((t) => [...t.cards].sort().join(','))).size,
        offered: Object.fromEntries(
          [...PRESS, ...ESCAPE].map((id) => [id, group.filter((t) => t.cards.includes(id)).length]),
        ),
      });
    }
  }, 300_000);
}
