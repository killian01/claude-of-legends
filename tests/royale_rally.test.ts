import { describe, expect, it } from 'vitest';
import { guestRefused } from '../server/guests';
import { type RoyaleClient, RoyaleService } from '../server/royale_service';
import { parseSoloInvite, soloInviteUrl } from '../src/game/solo_invite';
import { parseClientMsg, type ServerMsg } from '../src/net/protocol';
import type { RoyaleVariant } from '../src/net/royale_wire';
import { DT } from '../src/sim/types';
import { SoloRivals } from '../src/ui/solo_rivals';
import { fakeFactory, near, RADIUS } from './royale_fake';

const center = { x: RADIUS, y: 0, z: 0 };

// Real sockets' parser, service routing and per-seat snapshots. Only the
// simulation clock and terrain are a fixture, so a phase can end in one tick.
function room(people = 2, variant: RoyaleVariant = 'respawn', crew?: 3 | 5) {
  const fake = fakeFactory();
  const clients = new Map<number, RoyaleClient>();
  const last = new Map<number, Extract<ServerMsg, { t: 'snap' }>>();
  const starts = new Map<number, Extract<ServerMsg, { t: 'match_start' }>>();
  const bystander: ServerMsg[] = [];
  const blocks = new Set<string>();
  const service = new RoyaleService({
    send: (id, msg) => {
      if (msg.t === 'snap') last.set(id, msg);
      if (msg.t === 'match_start') starts.set(id, msg);
      if (id === 2) bystander.push(msg);
    },
    client: (id) => clients.get(id),
    factory: fake.factory,
    newMatchId: () => 100,
    newSeed: () => 13,
    capacityLeft: () => 50,
    leaveQueues: () => undefined,
    blocked: (a, b) => blocks.has(`${a}:${b}`) || blocks.has(`${b}:${a}`),
    bank: () => null,
    appendSeat: () => undefined,
    saveReplay: () => undefined,
    now: () => 1000000,
    log: (line) => {
      if (line.includes('failed')) throw new Error(line);
    },
  });
  const connect = (id: number, inviteKey?: string) => {
    const client: RoyaleClient = {
      id,
      accountId: id === 1 ? -1 : id,
      name: `Player ${id}`,
      guest: id === 1,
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
    clients.set(id, client);
    const join = {
      t: 'royale',
      v: variant,
      c: crew,
      inviteKey,
      championId: 'dain',
      sigils: ['zephyr', 'sear'],
    };
    service.handle(client, parseClientMsg(JSON.stringify(join))!);
  };
  for (let id = 1; id <= people; id++) connect(id);
  const match = service.matches.get(100)!.match;
  expect(match.players.size).toBe(people);
  const sim = fake.sims[0]!;
  sim.royale.dusk.next = { center, radius: 24 };
  sim.addCache(near(center, 8));
  sim.addCache(center);
  const client = (id: number) => clients.get(id)!;
  const player = (id: number) => match.players.get(id)!;
  const seek = (
    id: number,
    seek: unknown = true,
    link?: number,
    reply?: number,
    between?: unknown,
  ) => {
    const msg = parseClientMsg(JSON.stringify({ t: 'rally', seek, link, reply, between }))!;
    if (client(id).guest) expect(guestRefused(msg)).toBe(false);
    expect(service.handle(client(id), msg)).toBe(true);
  };
  const tick = (skipSeconds = 0) => {
    sim.tickCount += Math.round(skipSeconds / DT);
    service.tick();
  };
  const play = () => tick(sim.royale.dropEndsAt);
  const rally = (id: number) => last.get(id)!.royale!.rally;
  return {
    service,
    sim,
    match,
    client,
    player,
    blocks,
    last,
    play,
    tick,
    seek,
    rally,
    starts,
    bystander,
    connect,
  };
}

function linkedRoom(closingLeft?: number) {
  const h = room();
  h.play();
  if (closingLeft !== undefined) {
    h.sim.royale.dusk.phase = 1;
    h.sim.royale.dusk.shrinking = true;
    h.sim.royale.dusk.phaseEndsAt = h.sim.time + closingLeft;
  }
  h.seek(2);
  h.tick();
  expect([h.rally(1), h.rally(2)]).toEqual(['asked', 'waiting']);
  const url = soloInviteUrl(h.starts.get(1)!.soloKey!, 'https://game.example');
  h.connect(3, parseSoloInvite(new URL(url).hash));
  expect(h.starts.get(3)?.joinedByLink).toBe(true);
  h.tick();
  const link = (id: number) => h.last.get(id)!.royale!.rallyLink;
  const host = link(1);
  const guest = link(3);
  for (const token of [host, guest]) {
    expect(Number.isSafeInteger(token)).toBe(true);
    expect(token).toBeGreaterThan(0);
  }
  expect(link(2)).toBeUndefined();
  expect([h.rally(1), h.rally(3)]).toEqual(['open', 'open']);
  return { ...h, link, host, guest };
}

describe('Solo Respawn rendezvous', () => {
  it.each([
    [true, true, true],
    [true, undefined, false],
    [undefined, true, false],
    ['yes', true, false],
    [true, 'yes', false],
  ] as const)(
    'uses the pair once only on two explicit choices (%s, %s)',
    (hostChoice, guestChoice, usePair) => {
      const { sim, seek, tick, rally, player, host, guest } = linkedRoom();
      const a = sim.units.get(player(1).unitId)!;
      const b = sim.units.get(player(3).unitId)!;
      const spectator = sim.units.get(player(2).unitId)!;
      a.pos = near(center, 20);
      b.pos = near(center, 4);
      spectator.pos = near(center, -25);
      const spot = sim.royale.caches[0]!;
      spot.opener = spectator.id;
      sim.addCache(near(center, 12), true);
      sim.addCache(near(center, 26));
      seek(1, true, host, undefined, hostChoice);
      tick();
      expect(rally(1)).toBe('waiting');
      seek(3, true, guest, undefined, guestChoice);
      tick();
      const marker = rally(1);
      if (typeof marker !== 'object') throw Error('Expected a meeting');
      expect(marker.at.y).toBeCloseTo(usePair ? spot.pos.y : center.y, 2);
      expect(rally(3)).toMatchObject({ at: marker.at });
      expect(rally(2)).toBeUndefined();
      a.pos = near(center, -20);
      b.pos = near(center, -10);
      tick();
      expect(rally(1)).toMatchObject({ at: marker.at });
      expect(sim.orders).toEqual([]);
    },
  );

  it('skips a site when its transmitted coordinates would instantly cancel the meeting', () => {
    const { sim, seek, tick, rally, player, host, guest } = linkedRoom();
    const x = 76.4001;
    const edge = { x, y: Math.sqrt(RADIUS * RADIUS - x * x), z: 0 };
    sim.addCache(edge);
    for (const id of [1, 3]) sim.units.get(player(id).unitId)!.pos = { ...edge };
    seek(1, true, host, undefined, true);
    seek(3, true, guest, undefined, true);
    tick();
    const kept = rally(1);
    if (typeof kept !== 'object') throw Error('A lit fallback must survive its first snapshot');
    expect(kept.at.y).toBeCloseTo(sim.royale.caches[0]!.pos.y, 2);
    tick();
    expect(rally(3)).toMatchObject({ at: kept.at });
  });

  it('keeps post-deadline replies in the match totals only', () => {
    const { sim, seek, tick, player, host, guest } = linkedRoom();
    seek(1, true, host);
    seek(3, true, guest);
    const hit = (sourceId: number, targetId: number) =>
      sim.pending.push({
        type: 'damage',
        sourceId,
        targetId,
        amount: 10,
        dtype: 'physical',
      });
    hit(player(1).unitId, player(3).unitId);
    tick(60 - 2 * DT);
    expect(player(3).stats.human?.linkDuel).toBe('contact');
    hit(player(3).unitId, player(1).unitId);
    tick(DT);
    expect(player(3).stats.human?.exchangeTick).toBe(sim.tickCount);
    expect(player(3).stats.human?.linkDuel).toBe('contact');
  });

  it('ignores a request to use positions in a public duel', () => {
    const { play, seek, tick, sim, player, rally } = room();
    play();
    for (const id of [1, 2]) {
      sim.units.get(player(id).unitId)!.pos = near(center, 15);
      seek(id, true, undefined, undefined, true);
    }
    tick();
    expect(rally(1)).toMatchObject({ at: center });
  });

  it.each([false, true])('waits out a short first invitation window, closing=%s', (closing) => {
    const { sim, starts, play, connect, seek, tick, rally, last, player } = room();
    play();
    const dusk = sim.royale.dusk;
    dusk.phase = closing ? 1 : 0;
    dusk.shrinking = closing;
    dusk.phaseEndsAt = sim.time + 1;
    connect(3, starts.get(1)!.soloKey!);
    tick();
    expect([rally(1), rally(3)]).toEqual([undefined, undefined]);
    expect(player(3).stats.human?.linkDuel).toBe('admitted');
    seek(2);
    tick(1);
    expect([rally(1), rally(3)]).toEqual([undefined, undefined]);
    dusk.phase = 1;
    dusk.shrinking = !closing;
    dusk.phaseEndsAt += 45;
    tick();
    expect([rally(1), rally(2), rally(3)]).toEqual(['open', undefined, 'open']);
    const offer = (i: number) => last.get(i)!.royale!;
    const link = offer(1).rallyLink;
    expect(link).toBeGreaterThan(0);
    expect(offer(3).rallyLink).toBe(link);
    expect(offer(3).rallyUntil).toBe(dusk.phaseEndsAt);
    seek(3, true, link);
    const until = sim.time + 30;
    tick();
    expect([offer(1).rallyUntil, offer(3).rallyUntil]).toEqual([until, until]);
    seek(1, true, link);
    tick();
    expect(rally(1)).toMatchObject({ until: dusk.phaseEndsAt });
    expect(rally(3)).toEqual(rally(1));
  });

  it('keeps an unseen reservation in Grace across a closing without extending admission', () => {
    const { sim, starts, play, connect, tick, rally, last, player } = room(1);
    play();
    sim.royale.dusk.phaseEndsAt = sim.time + 3;
    const end = sim.time + 60;
    connect(2, starts.get(1)!.soloKey!);
    sim.royale.arriving.add(player(2).unitId);
    tick(3);
    sim.royale.dusk.phase++;
    sim.royale.dusk.phaseEndsAt += 100;
    tick(9);
    expect(rally(1)).toBeUndefined();
    sim.royale.arriving.clear();
    tick();
    expect(last.get(1)!.royale!.rallyUntil).toBe(end);
    tick(48);
    expect(rally(1)).toBe('open');
    expect(last.get(1)!.royale!.rallyLink).toBeUndefined();
  });

  it('drops a displayed invite when closing becomes a hold without a phase number change', () => {
    const { sim, tick, link, seek, guest, rally } = linkedRoom(20);
    const edge = sim.royale.dusk.phaseEndsAt;
    sim.royale.dusk.phaseEndsAt = edge + 45;
    sim.royale.dusk.shrinking = false;
    tick(20);
    expect(link(3)).toBeUndefined();
    seek(3, true, guest);
    tick();
    expect(rally(3)).toBe('open');
  });

  it('never converts a late public acceptance into seeking or taking a different offer', () => {
    const { play, seek, tick, rally, last } = room(3);
    play();
    seek(1);
    tick();
    const ask = () => last.get(2)!.royale!.rallyAsk;
    const first = ask();
    expect(first).toBeGreaterThan(0);
    seek(1, false);
    seek(2, true, undefined, first);
    tick();
    expect(rally(2)).toBe('open');
    seek(3);
    tick();
    expect(ask()).not.toBe(first);
    seek(2, true, undefined, first);
    tick();
    expect([rally(2), rally(3)]).toEqual(['asked', 'waiting']);
    seek(2, true, undefined, ask());
    tick();
    expect(rally(2)).toMatchObject({ at: center });
  });

  it('keeps a pair joined by link out of a third player’s earlier public request', () => {
    const { starts, bystander, tick, seek, rally, sim, link, host, guest, player } = linkedRoom();
    const before = [host, guest];
    seek(3, true, guest);
    tick();
    expect([link(1), link(3)]).toEqual(before);
    expect([rally(1), rally(3)]).toEqual(['asked', 'waiting']);
    // A public tap sent before the invitation arrived cannot accept it.
    seek(1);
    tick();
    expect([link(1), link(3)]).toEqual(before);
    expect([rally(1), rally(3)]).toEqual(['asked', 'waiting']);
    seek(1, true, host);
    const marker = { at: center, until: sim.time + 60 };
    tick();
    expect([rally(1), rally(3)]).toEqual([marker, marker]);
    // No recipient outside the pair ever gets a private link, a marker
    // or a rival id. Public scoreboard entries are still allowed.
    const sent = JSON.stringify(bystander);
    expect(sent).not.toContain(starts.get(1)!.soloKey!);
    expect(sent).not.toContain(starts.get(3)!.soloKey!);
    expect(sent).not.toContain('joinedByLink');
    expect(sent).not.toContain('rallyLink');
    for (const msg of bystander) {
      if (msg.t !== 'snap') continue;
      expect(typeof msg.royale?.rally).not.toBe('object');
      expect(msg.units.some((u) => u.i === player(1).unitId || u.i === player(3).unitId)).toBe(
        false,
      );
    }
    expect(sim.orders).toEqual([]);
  });

  it('never applies an expired link to a waiting public player after the host leaves', () => {
    const { service, client, tick, seek, rally, link, guest } = linkedRoom();
    seek(3, true, guest);
    tick();
    expect(rally(3)).toBe('waiting');
    service.handle(client(1), { t: 'leave' });
    tick();
    expect(link(3)).toBeUndefined();
    seek(2);
    tick();
    expect([rally(2), rally(3)]).toEqual(['waiting', 'asked']);
    seek(3, true, guest);
    tick();
    expect([rally(2), rally(3)]).toEqual(['waiting', 'asked']);
    seek(3);
    tick();
    expect(rally(3)).toMatchObject({ at: center });
    expect(rally(2)).toEqual(rally(3));
  });

  it('keeps the first pair when a second guest joins and refuses a copied ticket even as a public request', () => {
    const { connect, starts, seek, tick, link, host, guest, rally } = linkedRoom();
    seek(3, true, guest);
    connect(4, starts.get(1)!.soloKey);
    expect(starts.get(4)?.joinedByLink).toBe(true);
    tick();
    expect([link(1), link(3), link(2), link(4)]).toEqual([host, guest, undefined, undefined]);
    seek(2);
    tick();
    expect([rally(2), rally(4)]).toEqual(['waiting', 'asked']);
    seek(4, true, guest);
    seek(2, false, host);
    tick();
    expect([rally(1), rally(3)]).toEqual(['asked', 'waiting']);
    expect([rally(2), rally(4)]).toEqual(['waiting', 'asked']);
    seek(1, true, host);
    tick();
    expect(rally(1)).toMatchObject({ at: center });
    expect(rally(3)).toEqual(rally(1));
    expect([rally(2), rally(4)]).toEqual(['waiting', 'asked']);
  });

  it('expires the unclaimed invitation sixty seconds after admission', () => {
    const { sim, link, host, guest, seek, tick, rally } = linkedRoom();
    sim.royale.dusk.phaseEndsAt += 90;
    // Admission was one tick ago. Each call to tick() also advances one tick.
    tick(60 - 3 * DT);
    expect([link(1), link(3)]).toEqual([host, guest]);
    tick();
    expect([link(1), link(3)]).toEqual([undefined, undefined]);
    seek(3, true, guest);
    tick();
    expect(rally(3)).toBe('open');
  });

  it.each(['cancel', 'timeout', 'phase', 'death', 'block', 'rejoin'] as const)(
    'clears both private consents on %s and ignores late replies',
    (reason) => {
      const { sim, link, host, guest, seek, tick, rally, player, blocks, service, client } =
        linkedRoom();
      seek(3, true, guest);
      tick();
      expect([rally(1), rally(3)]).toEqual(['asked', 'waiting']);
      // An old public cancellation cannot dismiss the private request.
      seek(3, false);
      tick();
      expect([rally(1), rally(3)]).toEqual(['asked', 'waiting']);
      if (reason === 'cancel') seek(3, false, guest);
      if (reason === 'phase') sim.royale.dusk.phase++;
      if (reason === 'death') sim.takedown(player(3).unitId, player(2).unitId);
      if (reason === 'block') blocks.add('3:-1');
      if (reason === 'rejoin') {
        service.disconnect(client(3));
        expect(service.rejoin(client(3))).toBe(true);
      }
      tick(reason === 'timeout' ? 30 : 0);
      expect([link(1), link(3)]).toEqual([undefined, undefined]);
      blocks.clear();
      sim.units.get(player(3).unitId)!.dead = false;
      seek(1, true, host);
      tick();
      expect([link(1), link(3)]).toEqual([undefined, undefined]);
      expect([rally(1), rally(3)]).toEqual(['open', 'open']);
    },
  );

  it('offers one fresh try after losing a volunteer before contact, never a new agreement', () => {
    const { sim, link, host, guest, seek, tick, rally, player } = linkedRoom();
    const fallen = player(3);
    const human = fallen.stats.human!;
    seek(1, true, host);
    seek(3, true, guest);
    tick();
    expect(human.linkDuel).toBe('paired');
    sim.takedown(fallen.unitId, player(2).unitId);
    tick();
    expect(rally(1)).toBeUndefined();
    expect(link(1)).toBeUndefined();
    sim.units.get(fallen.unitId)!.dead = false;
    tick(5);
    expect(human.linkDuel).toBe('paired');
    const retry = link(1);
    expect(retry).toBeGreaterThan(0);
    expect(retry).not.toBe(host);
    expect([rally(1), rally(3)]).toEqual(['open', 'open']);
    seek(1, true, host);
    seek(3, true, guest);
    tick();
    expect([rally(1), rally(3)]).toEqual(['open', 'open']);
    seek(1, true, retry);
    tick();
    expect(rally(3)).toBe('asked');
    seek(3, true, link(3));
    tick();
    expect(rally(1)).toMatchObject({ at: center });
    expect(rally(3)).toEqual(rally(1));
    sim.takedown(fallen.unitId, player(2).unitId);
    tick();
    sim.units.get(fallen.unitId)!.dead = false;
    tick(5);
    expect(link(1)).toBeUndefined();
    expect(link(3)).toBeUndefined();
    expect(sim.orders).toEqual([]);
  });

  it.each(['decline', 'phase', 'expiry', 'contact'] as const)('ends the retry on %s', (reason) => {
    const { sim, link, host, guest, seek, tick, player } = linkedRoom();
    seek(1, true, host);
    seek(3, true, guest);
    const fallen = player(3);
    if (reason === 'contact')
      sim.pending.push({
        type: 'damage',
        sourceId: player(1).unitId,
        targetId: fallen.unitId,
        amount: 10,
        dtype: 'physical',
      });
    sim.takedown(fallen.unitId, player(2).unitId);
    tick();
    if (reason === 'phase') sim.royale.dusk.phase++;
    sim.units.get(fallen.unitId)!.dead = false;
    tick(5);
    if (reason === 'decline' || reason === 'expiry') {
      expect(link(1)).toBeGreaterThan(0);
      if (reason === 'decline') seek(3, false, link(3));
      tick(15);
    }
    expect(link(1)).toBeUndefined();
    expect(link(3)).toBeUndefined();
  });

  it('prefers a plain public site away from a contested event, even with no visible opponent', () => {
    const { sim, play, tick, seek, rally, last } = room();
    const at = near(center, 23);
    sim.addCache(at);
    sim.royale.seedfalls.push({
      id: 8,
      pos: center,
      announcedAt: 0,
      landsAt: 60,
      landed: false,
      cacheId: null,
    });
    play();
    const until = sim.time + 30;
    seek(1);
    tick();
    expect(last.get(1)?.royale?.rallyUntil).toBe(until);
    expect(last.get(2)?.royale?.rallyUntil).toBe(until);
    seek(2);
    tick();
    expect(last.get(1)?.royale?.rallyUntil).toBeUndefined();
    const point = rally(1);
    if (typeof point !== 'object') throw Error('Expected a meeting');
    expect(point.at.x).toBeCloseTo(at.x, 2);
    expect(point.at.z).toBeCloseTo(at.z, 2);
    expect(point.at.y).toBeCloseTo(at.y, 2);
    seek(1, false);
    sim.royale.caches[2]!.present = false;
    seek(1);
    seek(2);
    tick();
    expect(rally(1)).toMatchObject({ at: center });
  });

  it('only shares a fixed public landmark with two volunteers and never issues an order', () => {
    const { sim, match, player, last, play, tick, seek, rally } = room(3);
    play();
    const activity = () =>
      [...match.players.values()].map((p) => [p.lastCommandAt, p.stats.orders, p.ack]);
    const before = activity();
    const recorded = match.replayEvents.length;
    expect(rally(1)).toBe('open');
    seek(1);
    tick();
    expect([rally(1), rally(2), rally(3)]).toEqual(['waiting', 'asked', 'asked']);
    seek(2);
    const marker = { at: center, until: sim.time + 60 };
    tick();
    expect([rally(1), rally(2), rally(3)]).toEqual([marker, marker, undefined]);
    expect(last.get(1)!.units.some((u) => u.i === player(2).unitId)).toBe(false);
    sim.units.get(player(2).unitId)!.pos = { x: -RADIUS, y: 0, z: 0 };
    sim.royale.caches[1]!.present = false;
    seek(2);
    tick();
    expect([rally(1), rally(2)]).toEqual([marker, marker]);
    seek(1, false);
    tick();
    expect([rally(1), rally(2)]).toEqual(['open', 'open']);
    expect(activity()).toEqual(before);
    expect(sim.orders).toEqual([]);
    expect(match.replayEvents).toHaveLength(recorded);
  });

  it('identifies only the visible, targetable rival for each viewer without changing the shared marker', () => {
    const { sim, player, last, play, tick, seek, rally } = room(3);
    play();
    const a = sim.units.get(player(1).unitId)!;
    const b = sim.units.get(player(2).unitId)!;
    seek(1);
    seek(2);
    const marker = { at: center, until: sim.time + 60 };
    tick();
    expect(rally(1)).toEqual(marker);
    const sight = sim.isVisible.bind(sim);
    sim.isVisible = (team, id) => (team === a.team && id === b.id) || sight(team, id);
    tick();
    expect(last.get(1)!.units.some((u) => u.i === b.id)).toBe(true);
    expect(last.get(2)!.units.some((u) => u.i === a.id)).toBe(false);
    expect([rally(1), rally(2), rally(3)]).toEqual([{ ...marker, rival: b.id }, marker, undefined]);
    sim.isVisible = sight;
    tick();
    expect(rally(1)).toEqual(marker);
    a.pos = { ...center };
    b.pos = near(center, 4);
    tick();
    expect([rally(1), rally(2)]).toEqual([
      { ...marker, rival: b.id },
      { ...marker, rival: a.id },
    ]);
    for (const kind of ['untargetable', 'stealth'] as const) {
      b.statuses.push({ kind, until: sim.time + 1 });
      tick();
      expect(rally(1)).toEqual(marker);
      expect(rally(2)).toEqual({ ...marker, rival: a.id });
      tick(1);
      expect(rally(1)).toEqual({ ...marker, rival: b.id });
    }
    b.pos = { x: -RADIUS, y: 0, z: 0 };
    tick();
    expect([rally(1), rally(2)]).toEqual([marker, marker]);
    expect(sim.orders).toEqual([]);
  });

  it('refuses malformed requests, the drop, grace, blocked players and dead seats, with no deferred consent', () => {
    const { sim, player, blocks, play, tick, seek, rally } = room();
    seek(1);
    seek(2);
    tick();
    expect(rally(1)).toBeUndefined();
    play();
    seek(1, 'true');
    tick();
    expect(rally(1)).toBe('open');
    const id = player(2).unitId;
    sim.royale.arriving.add(id);
    seek(1);
    seek(2);
    tick();
    expect([rally(1), rally(2)]).toEqual([undefined, undefined]);
    expect(sim.royale.arriving.has(id)).toBe(true);
    sim.royale.arriving.delete(id);
    tick();
    expect(rally(2)).toBe('open');
    seek(1);
    seek(2);
    blocks.add('2:-1');
    tick();
    expect([rally(1), rally(2)]).toEqual([undefined, undefined]);
    seek(2);
    blocks.clear();
    tick();
    expect(rally(1)).toBe('open');
    seek(1);
    seek(2);
    sim.takedown(id, player(1).unitId);
    tick();
    expect([rally(1), rally(2)]).toEqual([undefined, undefined]);
    seek(2);
    sim.units.get(id)!.dead = false;
    tick();
    expect(rally(1)).toBe('open');
  });

  it('expires unanswered requests, accepted meetings and phase changes even without new input', () => {
    const { sim, play, tick, seek, rally } = room();
    play();
    sim.royale.dusk.phaseEndsAt += 90;
    seek(1);
    tick(20);
    seek(1);
    tick(10);
    expect(rally(2)).toBe('open');
    seek(1);
    seek(2);
    tick(60);
    expect(rally(1)).toBe('open');
    sim.royale.dusk.phaseEndsAt = sim.time + 4;
    seek(1);
    seek(2);
    tick();
    expect(rally(1)).toEqual({ at: center, until: sim.royale.dusk.phaseEndsAt });
    sim.royale.dusk.phase++;
    tick();
    expect(rally(1)).toBe('open');
    seek(1);
    seek(2);
    sim.finish(null);
    tick();
    expect(rally(1)).toBeUndefined();
    seek(1);
  });

  it('drops both consents on disconnect or leave, even before a rejoin in the same tick', () => {
    const { service, client, play, tick, seek, rally } = room();
    play();
    seek(1);
    seek(2);
    service.disconnect(client(2));
    expect(service.rejoin(client(2))).toBe(true);
    tick();
    expect([rally(1), rally(2)]).toEqual(['open', 'open']);
    seek(1);
    seek(2);
    service.handle(client(2), { t: 'leave' });
    tick();
    expect(rally(1)).toBeUndefined();
    seek(2);
  });

  it('requires a present cache in both circles', () => {
    const { sim, play, tick, seek, rally } = room();
    sim.royale.caches[1]!.present = false;
    sim.royale.dusk.next!.radius = 3;
    play();
    seek(1);
    tick();
    expect(rally(1)).toBeUndefined();
    sim.royale.caches[1]!.present = true;
    tick();
    expect(rally(1)).toBe('open');
  });

  it.each([false, true])(
    'tells both seats about the other human, public offer available=%s',
    (available) => {
      const h = room(1);
      if (!available) {
        h.sim.royale.caches[1]!.present = false;
        h.sim.royale.dusk.next!.radius = 3;
      }
      const incumbent = new SoloRivals();
      const arrival = new SoloRivals();
      const sounds: number[] = [];
      const read = (id: number, view: SoloRivals) => {
        const snap = h.last.get(id)!;
        return view.step(snap.royale!, snap.time, false, () => sounds.push(id));
      };
      h.play();
      expect(read(1, incumbent)).toBeNull();
      h.connect(2);
      h.tick();
      expect(h.rally(1)).toBe(available ? 'open' : undefined);
      expect(read(1, incumbent)).toBe('Human rival joined!');
      expect(read(2, arrival)).toBe('1 human rival here');
      expect(sounds).toEqual([1, 2]);
      h.service.handle(h.client(2), { t: 'leave' });
      h.tick();
      expect(read(1, incumbent)).toBeNull();
      expect(sounds).toEqual([1, 2]);
    },
  );

  it.each([
    ['a lone human', () => room(1)],
    ['One Life', () => room(2, 'one_life')],
    ['Crews', () => room(2, 'respawn', 3)],
  ] as const)('does not invite in the case of %s', (_, create) => {
    const { play, tick, seek, rally } = create();
    play();
    seek(1);
    tick();
    expect(rally(1)).toBeUndefined();
  });
});
