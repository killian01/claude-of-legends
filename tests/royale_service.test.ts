// The battle royale on the server (server/royale_service.ts, ADR 0031) on a
// fake sim (tests/royale_fake.ts): entering starts a match or drops into
// one, the drop and the orders reach the sim, each person gets their own
// snapshots, the end tells each their result, Respawn lets everyone go and
// its Play the next match drops them into the match kept running, One life
// offers Play again, a dropped seat waits for its owner, and the points bank
// as they come.

import { describe, expect, it, vi } from 'vitest';
import { ACTIVE_END_TICKS } from '../server/points';
import type { Finish } from '../server/progress';
import type { RoyaleReplay } from '../server/royale_match';
import { respawnSeatTally } from '../server/royale_ranking';
import {
  ROYALE_LINGER_MS,
  ROYALE_MATCH_WEIGHT,
  ROYALE_MAX_FAILURES,
  ROYALE_REJOIN_GRACE_MS,
  ROYALE_SCORE_EVERY_TICKS,
  type RoyaleClient,
  RoyaleService,
} from '../server/royale_service';
import type { SeatReport } from '../server/seat_report';
import { BEHIND_EVERY, BUFFERED_LIMIT, SnapPace } from '../server/snap_pace';
import { starOrchard } from '../server/star_orchard';
import { parseSoloInvite, soloInviteUrl } from '../src/game/solo_invite';
import { lastSoloScore, SoloScore } from '../src/game/solo_score';
import { ClientWorld } from '../src/net/client_world';
import type { ClientMsg, ServerMsg } from '../src/net/protocol';
import { royaleEnterMsg } from '../src/net/royale_client';
import type { RoyaleResult } from '../src/net/royale_wire';
import type { SoloCrestAward } from '../src/net/solo_crests';
import { CHAMPION_LIST } from '../src/sim/content/champions';
import { clampSkin } from '../src/sim/content/skins';
import {
  CALM_S,
  DROP_S,
  JOIN_UNTIL_END_S,
  PLAY_S,
  ROYALE_RULES_VERSION,
  ROYALE_SEATS,
} from '../src/sim/royale/types';
import { Sim } from '../src/sim/sim';
import { TICK_RATE } from '../src/sim/types';
import { respawnTally } from '../src/ui/royale_result';
import { fakeFactory, near } from './royale_fake';
import { thornfrayHarness } from './thornfray_harness';

type Msg<T extends ServerMsg['t']> = Extract<ServerMsg, { t: T }>;

function harness(
  opts: {
    capacity?: number;
    open?: boolean;
    standing?: boolean;
    bankGoneFor?: number;
    earnSoloCrest?: (owner: number, championId: string) => SoloCrestAward | undefined;
    // The lines' Respawn bests: kept (the default), gone (every line
    // answers null), or not wired at all.
    bests?: 'kept' | 'gone' | 'none';
    wearable?: (owner: number, championId: string, skin: number) => number;
    countTakedowns?: (owner: number, championId: string, takedowns: number) => void;
    // Whether a line holds a seat in another mode.
    elsewhere?: (owner: number) => boolean;
    blocked?: (a: number, b: number) => boolean;
    // A line whose Respawn best throws when raised.
    raiseThrowsFor?: number;
    // A send to this person that throws, for messages of this kind.
    sendThrows?: { to: number; t: ServerMsg['t'] };
    // Each person's snapshot pace (server/snap_pace.ts).
    pace?: (clientId: number) => SnapPace | undefined;
    // Where the service's log lines go.
    log?: (line: string) => void;
  } = {},
) {
  const sent: { to: number; msg: ServerMsg }[] = [];
  const clients = new Map<number, RoyaleClient>();
  const seats: SeatReport[] = [];
  const banked = new Map<number, number>();
  const finishes: { owner: number; result: Finish }[] = [];
  const starts: [owner: number, place: string, championId: string][] = [];
  const bests = new Map<number, number>();
  const raised: [owner: number, tally: number][] = [];
  const raiseBest = (owner: number, tally: number): number | null => {
    raised.push([owner, tally]);
    if (owner === opts.raiseThrowsFor) throw new Error('best store failed');
    if (opts.bests === 'gone') return null;
    const before = bests.get(owner) ?? 0;
    bests.set(owner, Math.max(before, tally));
    return before;
  };
  const replays = new Map<number, RoyaleReplay>();
  const fake = fakeFactory();
  let now = 1_000_000;
  let nextId = 100;
  // Snapshots are many: the last few per person are kept.
  const keep = (to: number, msg: ServerMsg): void => {
    if (opts.sendThrows?.to === to && opts.sendThrows.t === msg.t) throw new Error('socket failed');
    sent.push({ to, msg });
    if (msg.t !== 'snap') return;
    const snaps = sent.filter((s) => s.to === to && s.msg.t === 'snap');
    if (snaps.length > 40) sent.splice(sent.indexOf(snaps[0]!), 1);
  };
  const service: RoyaleService = new RoyaleService({
    send: keep,
    client: (id) => clients.get(id),
    factory: opts.open === false ? null : fake.factory,
    newMatchId: () => nextId++,
    newSeed: (id) => id * 7,
    capacityLeft: () => (opts.capacity ?? 50) - service.load(),
    leaveQueues: () => undefined,
    bank: (owner, delta) => {
      if (owner === opts.bankGoneFor) return null;
      const total = (banked.get(owner) ?? 0) + delta;
      banked.set(owner, total);
      return total;
    },
    earnSoloCrest: opts.earnSoloCrest,
    wearable: opts.wearable,
    countTakedowns: opts.countTakedowns,
    finishProgress: (owner, result) => finishes.push({ owner, result }),
    started: (...start) => starts.push(start),
    ...(opts.bests === 'none' ? {} : { raiseBest }),
    ...(opts.elsewhere ? { seatedElsewhere: opts.elsewhere } : {}),
    blocked: opts.blocked,
    ...(opts.pace ? { pace: opts.pace } : {}),
    appendSeat: (rec) => seats.push(rec),
    saveReplay: (id, record) => replays.set(id, record),
    now: () => now,
    log: opts.log ?? (() => undefined),
    standing: opts.standing === true,
  });
  const connect = (
    id: number,
    name: string,
    guest = false,
    accountId = guest ? -id : id,
  ): RoyaleClient => {
    const c: RoyaleClient = {
      id,
      accountId,
      name,
      guest,
      matchId: null,
      country: null,
      mobile: false,
      browser: 'other',
      system: 'other',
      pings: [],
      gaps: [],
      fps: [],
      quality: null,
    };
    clients.set(id, c);
    return c;
  };
  const say = (c: RoyaleClient, msg: ClientMsg): boolean => service.handle(c, msg);
  const enter = (c: RoyaleClient, v: 'respawn' | 'one_life' = 'respawn', championId = 'fenn') =>
    say(c, { t: 'royale', v, championId, sigils: ['zephyr', 'sear'], skin: 1 });
  const to = <T extends ServerMsg['t']>(id: number, t: T): Msg<T>[] =>
    sent.filter((s) => s.to === id && s.msg.t === t).map((s) => s.msg as Msg<T>);
  const last = <T extends ServerMsg['t']>(id: number, t: T): Msg<T> | undefined => to(id, t).at(-1);
  const step = (ticks: number): void => {
    for (let i = 0; i < ticks; i++) {
      now += 50;
      service.tick();
    }
  };
  // Runs the newest match's clock to `time` seconds (or its end).
  const runTo = (time: number): void => {
    const sim = fake.sims.at(-1)!;
    while (sim.time < time && sim.royale.stage !== 'over') step(1);
    if (sim.royale.stage === 'over') step(1);
  };
  return {
    service,
    sent,
    seats,
    banked,
    finishes,
    starts,
    bests,
    raised,
    replays,
    fake,
    connect,
    say,
    enter,
    to,
    last,
    step,
    runTo,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

describe("a match on its player's screen", () => {
  it('is told once, under its rule set and with the champion played', () => {
    const h = harness();
    const a = h.connect(1, 'ash', true);
    h.enter(a, 'one_life', 'dain');
    h.step(1);
    expect(h.starts).toEqual([]);
    h.say(a, { t: 'loaded', ms: 900 });
    h.say(a, { t: 'loaded', ms: 900 });
    expect(h.starts).toEqual([[-1, 'one_life', 'dain']]);
  });
});

describe('joining the same public Solo match by invitation', () => {
  it('discards ambiguous links and never carries an invite through replay picks', () => {
    for (const hash of [
      '#solo=a',
      `#solo=${'a'.repeat(17)}`,
      '#solo=1234567890123456?join=x',
      '#ladder',
    ]) {
      expect(parseSoloInvite(hash)).toBeUndefined();
    }
    expect(() => soloInviteUrl('invalid', 'https://game.example')).toThrow();
    expect(royaleEnterMsg('respawn', pick)).not.toHaveProperty('inviteKey');
  });

  const pick = { championId: 'dain', sigils: ['zephyr', 'sear'] as [string, string], skin: 0 };
  const join = (key: string) => royaleEnterMsg('respawn', pick, key);

  it('takes an invited Guest into the right match even when a busier one is open', () => {
    const h = harness();
    const first = h.connect(1, 'host', true);
    h.enter(first);
    const greeting = h.last(1, 'match_start')!;
    const world = new ClientWorld(() => {}, new Sim(3).map);
    world.applyServer(greeting);
    h.step(1);
    world.applyServer(h.last(1, 'snap')!);
    const key = world.royaleView()!.inviteKey!;
    expect(key).toMatch(/^[a-zA-Z0-9_-]{16}$/);
    const url = new URL(soloInviteUrl(key, 'https://game.example'));
    const fromLink = parseSoloInvite(url.hash);
    expect(fromLink).toBe(key);
    const original = h.fake.sims[0]!.royale;
    const end = original.endsAt;
    original.endsAt = JOIN_UNTIL_END_S;
    h.enter(h.connect(2, 'other'));
    h.enter(h.connect(3, 'third'));
    original.endsAt = end;
    expect(h.fake.sims).toHaveLength(2);
    const friend = h.connect(4, 'friend', true);
    h.say(friend, join(fromLink!));
    const start = h.last(4, 'match_start')!;
    expect(start.joinedByLink).toBe(true);
    expect(start.soloKey).not.toBe(key);
    expect(first.matchId).toBe(friend.matchId);
    expect(h.service.presence().playing).toBe(4);
    // The match Play now drops into, and only who plays in that one.
    expect(h.service.openToJoin()).toHaveLength(2);
    expect(h.fake.sims).toHaveLength(2);
    h.step(1);
    expect(h.last(4, 'snap')?.royale?.rally).not.toBe('waiting');
    expect(JSON.stringify(h.sent.filter((s) => s.to !== first.id))).not.toContain(key);
    h.say(friend, { t: 'leave' });
    expect(h.seats.at(-1)).toMatchObject({
      joinedByLink: true,
      linkOrigin: 'live',
      firstPeerS: 0,
      linkDuel: 'admitted',
    });
    expect(JSON.stringify(h.seats)).not.toContain(key);
    h.say(first, { t: 'leave' });
    expect(h.seats.at(-1)).not.toHaveProperty('joinedByLink');
    world.clearSoloActions();
    expect(world.royaleView()?.inviteKey).toBeUndefined();
  });

  it('keeps only the invited guest’s furthest step with this host, even on a fatal reply', () => {
    const h = harness();
    const host = h.connect(1, 'host');
    const guest = h.connect(2, 'guest', true);
    const third = h.connect(3, 'third');
    h.enter(host);
    const key = h.last(1, 'match_start')!.soloKey!;
    const sim = h.fake.sims[0]!;
    sim.addCache({ x: 80, y: 0, z: 0 });
    h.say(guest, join(key));
    h.enter(third);
    const match = h.service.matches.get(host.matchId!)!.match;
    const player = (id: number) => match.players.get(id)!;
    const human = player(2).stats.human!;
    expect(human.linkDuel).toBe('admitted');
    sim.tickCount += Math.round(sim.royale.dropEndsAt * 20);
    const hit = (from: number, to: number, amount = 10) =>
      sim.pending.push({
        type: 'damage',
        sourceId: player(from).unitId,
        targetId: player(to).unitId,
        amount,
        dtype: 'physical',
      });
    hit(1, 2);
    h.step(1);
    expect(human.linkDuel).toBe('offered');
    for (const client of [guest, host]) {
      const link = h.last(client.id, 'snap')!.royale!.rallyLink!;
      expect(link).toBeGreaterThan(0);
      h.say(client, { t: 'rally', seek: true, link });
    }
    hit(2, 3);
    hit(2, 1, 0);
    h.step(1);
    hit(3, 2);
    h.step(1);
    expect(human.exchangeTick).toBe(sim.tickCount);
    expect(human.linkDuel).toBe('paired');
    hit(1, 2);
    hit(2, 1);
    h.step(1);
    expect(human.linkDuel).toBe('contact');
    sim.tickCount += 100;
    hit(2, 1);
    h.step(1);
    expect(human.linkDuel).toBe('contact');
    sim.tickCount += 99;
    hit(2, 1);
    hit(1, 2);
    sim.takedown(player(2).unitId, player(1).unitId);
    h.step(1);
    expect(human.linkDuel).toBe('exchange');
    expect(h.last(2, 'snap')!.royale!.rallyLink).toBeUndefined();
    h.say(guest, { t: 'leave' });
    h.say(host, { t: 'leave' });
    expect(h.seats.at(-2)).toMatchObject({ joinedByLink: true, linkDuel: 'exchange' });
    expect(h.seats.at(-1)).not.toHaveProperty('linkDuel');
    expect(JSON.stringify(h.seats)).not.toContain(key);
    expect(JSON.stringify(h.seats)).not.toContain('rallyLink');
  });

  it('closes the link on disconnect, renews on rejoin and refuses the old link', () => {
    const h = harness();
    const host = h.connect(1, 'host');
    h.enter(host);
    const old = h.last(1, 'match_start')!.soloKey!;
    h.service.disconnect(host);
    const friend = h.connect(2, 'friend');
    h.say(friend, join(old));
    expect(friend.matchId).toBeNull();
    const back = h.connect(3, 'host', false, host.accountId);
    expect(h.service.rejoin(back)).toBe(true);
    const fresh = h.last(3, 'match_start')!.soloKey!;
    expect(fresh).toBeTruthy();
    expect(fresh).not.toBe(old);
    h.say(friend, join(old));
    expect(friend.matchId).toBeNull();
    h.say(friend, join(fresh));
    expect(friend.matchId).toBe(back.matchId);
    expect(h.fake.sims).toHaveLength(1);
  });

  it('refuses blocked, stale, malformed and wrong-mode links without starting another game', () => {
    const h = harness({ blocked: (a, b) => a === 1 && b === 2 });
    const host = h.connect(1, 'host');
    h.enter(host);
    const key = h.last(1, 'match_start')!.soloKey!;
    const blocked = h.connect(2, 'blocked');
    h.say(blocked, join(key));
    expect(blocked.matchId).toBeNull();
    const friend = h.connect(3, 'friend');
    h.say(friend, join('malformed'));
    h.say(friend, { ...join(key), c: 3 });
    h.say(friend, { ...join(key), v: 'one_life' });
    expect(h.to(3, 'error')).toHaveLength(3);
    expect(friend.matchId).toBeNull();
    h.fake.sims[0]!.royale.endsAt = JOIN_UNTIL_END_S;
    h.say(friend, join(key));
    expect(friend.matchId).toBeNull();
    expect(h.last(3, 'error')?.message).toContain('unavailable');
    expect(h.fake.sims).toHaveLength(1);
    h.enter(friend, 'one_life');
    expect(h.last(3, 'match_start')?.soloKey).toBeUndefined();
  });
});

describe('Solo pre-invitation', () => {
  const join = (key: string) =>
    royaleEnterMsg('respawn', { championId: 'fenn', sigils: ['zephyr', 'sear'], skin: 1 }, key);

  function invite(h: ReturnType<typeof harness>, first = 1) {
    const host = h.connect(first, 'host', true);
    const friend = h.connect(first + 1, 'friend');
    const hostMsg: ClientMsg = {
      t: 'solo_host',
      championId: 'dain',
      sigils: ['riftstep', 'mend'],
      skin: 0,
    };
    expect(h.say(host, hostMsg)).toBe(true);
    const room = h.last(host.id, 'solo_room');
    if (room?.state !== 'host') throw Error('Expected an invitation for the host');
    const key = room.key;
    expect(parseSoloInvite(new URL(soloInviteUrl(key, 'https://game.example')).hash)).toBe(key);
    expect(room.remainingMs).toBe(120_000);
    const ready = () => {
      h.say(friend, join(key));
      expect(h.last(friend.id, 'solo_room')).toEqual({
        t: 'solo_room',
        state: 'guest',
        remainingMs: 30_000,
      });
      const notice = h.last(host.id, 'solo_room');
      if (notice?.state !== 'ready') throw Error('Expected a new start ticket for the host');
      expect(notice.remainingMs).toBe(30_000);
      expect(Number.isSafeInteger(notice.ticket)).toBe(true);
      expect(notice.ticket).toBeGreaterThan(0);
      return { t: 'solo_start' as const, ticket: notice.ticket };
    };
    return { host, friend, key, ready };
  }

  it('only starts both players on the host’s live ticket and keeps the code private', () => {
    const logs: string[] = [];
    const h = harness({ log: (line) => logs.push(line) });
    const { host, friend, key, ready } = invite(h);
    h.advance(119_999);
    const start = ready();
    const third = h.connect(3, 'third', true);
    h.say(third, join(key));
    expect(h.last(3, 'error')).toBeDefined();
    h.say(third, start);
    h.say(friend, start);
    h.say(host, { ...start, ticket: start.ticket + 1 });
    h.advance(29_999);
    expect(h.fake.sims).toHaveLength(0);
    expect(h.service.presence()).toMatchObject({ playing: 0, soloPlaying: 0 });
    expect(h.seats).toHaveLength(0);
    expect([host.matchId, friend.matchId, third.matchId]).toEqual([null, null, null]);
    h.say(host, start);
    h.say(host, start);
    expect(h.fake.sims).toHaveLength(1);
    expect(host.matchId).not.toBeNull();
    expect(friend.matchId).toBe(host.matchId);
    expect(h.to(host.id, 'match_start')).toHaveLength(1);
    expect(h.to(friend.id, 'match_start')).toHaveLength(1);
    expect(h.last(host.id, 'match_start')).not.toHaveProperty('joinedByLink');
    expect(h.last(friend.id, 'match_start')?.joinedByLink).toBe(true);
    const sim = h.fake.sims[0]!;
    const unit = (id: number) => sim.units.get(h.last(id, 'match_start')!.selfUnitId);
    expect(unit(host.id)).toMatchObject({ championId: 'dain', sigils: ['riftstep', 'mend'] });
    expect(unit(friend.id)).toMatchObject({ championId: 'fenn', sigils: ['zephyr', 'sear'] });
    h.say(third, join(key));
    expect(third.matchId).toBeNull();
    expect(h.to(3, 'solo_room')).toHaveLength(0);
    sim.addCache({ x: 80, y: 0, z: 0 });
    sim.tickCount = sim.royale.dropEndsAt * TICK_RATE;
    h.step(1);
    const view = (id: number) => h.last(id, 'snap')!.royale!;
    expect(view(host.id).rallyLink).toBeGreaterThan(0);
    expect(view(friend.id).rallyLink).toBe(view(host.id).rallyLink);
    expect([view(host.id).rally, view(friend.id).rally]).toEqual(['open', 'open']);
    sim.finish(null);
    h.step(1);
    expect(h.seats).toHaveLength(2);
    expect(h.seats.filter((s) => s.joinedByLink)).toMatchObject([
      { linkDuel: 'offered', linkOrigin: 'before' },
    ]);
    expect(h.seats.filter((s) => s.linkOrigin)).toHaveLength(1);
    const outside = h.sent.filter(({ to, msg }) => to !== host.id || msg.t !== 'solo_room');
    expect(JSON.stringify([outside, logs, h.seats, ...h.replays.values()])).not.toContain(key);
  });

  it('refuses the same owner, blocks and other modes without consuming the invitation', () => {
    const h = harness({ blocked: (a, b) => a === -1 && b === 4 });
    const { host, friend, key, ready } = invite(h);
    const same = h.connect(3, 'other tab', true, host.accountId);
    const blocked = h.connect(4, 'blocked');
    h.say(same, join(key));
    h.say(blocked, join(key));
    h.say(friend, { ...join(key), v: 'one_life' });
    h.say(friend, { ...join(key), c: 3 });
    for (const c of [same, blocked, friend]) {
      expect(h.last(c.id, 'error')).toBeDefined();
      expect(h.last(c.id, 'solo_room')).toBeUndefined();
    }
    expect(h.last(host.id, 'solo_room')?.state).toBe('host');
    h.say(host, ready());
    expect(host.matchId).not.toBeNull();
    expect(friend.matchId).toBe(host.matchId);
    expect(h.service.presence().playing).toBe(2);
  });

  it.each(['leave', 'disconnect'] as const)('cancels on %s by either waiting player', (how) => {
    for (const side of ['host', 'friend'] as const) {
      const h = harness();
      const { host, friend, key, ready } = invite(h);
      const start = ready();
      const leaving = side === 'host' ? host : friend;
      const other = side === 'host' ? friend : host;
      if (how === 'leave') h.say(leaving, { t: 'leave' });
      else h.service.disconnect(leaving);
      expect(h.last(other.id, 'error')).toBeDefined();
      expect(h.service.reserved(leaving.accountId)).toBe(false);
      h.say(host, start);
      h.say(h.connect(3, 'late'), join(key));
      expect(h.last(3, 'error')).toBeDefined();
      expect(h.fake.sims).toHaveLength(0);
      expect(h.seats).toHaveLength(0);
    }
  });

  it('rechecks the block at Start, then forgets both picks and the spent ticket', () => {
    let blocked = false;
    const h = harness({ blocked: () => blocked });
    const { host, friend, ready } = invite(h);
    const start = ready();
    blocked = true;
    h.say(host, start);
    for (const c of [host, friend]) {
      expect(h.last(c.id, 'error')).toBeDefined();
      expect(h.service.waiting(c.id)).toBe(false);
    }
    blocked = false;
    h.say(host, start);
    expect(h.fake.sims).toHaveLength(0);
    h.enter(friend);
    expect(friend.matchId).not.toBeNull();
    expect(host.matchId).toBeNull();
    expect(h.last(friend.id, 'match_start')).not.toHaveProperty('joinedByLink');
  });

  it('expires idle rooms without a click and ignores repeated Play while waiting', () => {
    const h = harness();
    const { host, friend, ready } = invite(h);
    ready();
    h.enter(host);
    h.enter(friend, 'one_life');
    expect(h.fake.sims).toHaveLength(0);
    h.advance(30_000);
    h.step(1);
    for (const c of [host, friend]) {
      expect(h.last(c.id, 'error')).toBeDefined();
      expect(h.service.waiting(c.id)).toBe(false);
    }
    expect(h.seats).toHaveLength(0);
  });

  it.each(['host', 'ready'] as const)('rejects an expired %s before the next tick', (state) => {
    const h = harness();
    const { host, friend, key, ready } = invite(h);
    if (state === 'host') {
      h.advance(120_000);
      h.say(friend, join(key));
    } else {
      const start = ready();
      h.advance(30_000);
      h.say(host, start);
    }
    h.step(1);
    for (const c of [host, friend]) expect(h.last(c.id, 'error')).toBeDefined();
    expect(h.fake.sims).toHaveLength(0);
    expect(h.seats).toHaveLength(0);
  });

  it.each([true, false])(
    'rechecks room for both at start, capacity for a new match=%s',
    (canStart) => {
      const h = harness({ capacity: ROYALE_MATCH_WEIGHT * (canStart ? 2 : 1) });
      const { host, friend, ready } = invite(h);
      const start = ready();
      // Other people can still join the public game while the host decides.
      for (let i = 0; i < ROYALE_SEATS - 1; i++) h.enter(h.connect(i + 10, `player${i}`));
      const first = h.service.matches.get(100)!.match;
      expect(first.openBotSeats).toBe(1);
      h.say(host, start);
      expect(first.openBotSeats).toBe(1);
      expect(host.matchId).toBe(canStart ? 101 : null);
      expect(friend.matchId).toBe(host.matchId);
      if (!canStart) for (const c of [host, friend]) expect(h.last(c.id, 'error')).toBeDefined();
    },
  );

  it('joins a running Solo with exactly two places even at the server match limit', () => {
    const h = harness({ capacity: ROYALE_MATCH_WEIGHT });
    for (let i = 0; i < ROYALE_SEATS - 2; i++) h.enter(h.connect(i + 10, `player${i}`));
    const first = h.service.matches.get(100)!.match;
    first.sim.royale.stage = 'play';
    const { host, friend, ready } = invite(h);
    const start = ready();
    expect(first.openBotSeats).toBe(2);
    h.say(host, start);
    expect([host.matchId, friend.matchId]).toEqual([100, 100]);
    for (const c of [host, friend]) expect(h.last(c.id, 'match_start')?.dropIn).toBe(true);
    expect(first.openBotSeats).toBe(0);
    expect(h.fake.sims).toHaveLength(1);
    h.say(friend, { t: 'leave' });
    expect(h.seats.at(-1)).toMatchObject({ joinedByLink: true, linkOrigin: 'before' });
  });

  describe('Solo rematch', () => {
    type Room = ReturnType<typeof harness>;

    function pair(h: Room, first = 1) {
      const { host, friend, ready } = invite(h, first);
      h.say(host, ready());
      expect(host.matchId).not.toBeNull();
      expect(friend.matchId).toBe(host.matchId);
      return { host, friend };
    }

    function end(h: Room) {
      h.fake.sims.at(-1)!.finish(null);
      h.step(1);
    }

    function offer(h: Room, client: RoyaleClient) {
      const result = h.last(client.id, 'royale_result')!;
      expect(result.rematch).toMatchObject({ remainingMs: 45_000 });
      const { ticket } = result.rematch!;
      expect(Number.isSafeInteger(ticket)).toBe(true);
      expect(ticket).toBeGreaterThan(0);
      const yes = { t: 'solo_again' as const, ticket, accept: true };
      const next: ClientMsg = {
        t: 'solo_continue',
        ticket,
        championId: client.guest ? 'dain' : 'fenn',
        sigils: client.guest ? ['riftstep', 'mend'] : ['zephyr', 'sear'],
        skin: 0,
      };
      return {
        client,
        yes,
        next,
        vote: (accept = true) => h.say(client, { ...yes, accept }),
        proceed: () => h.say(client, next),
        state: (state: Msg<'solo_again'>['state']) =>
          expect(h.last(client.id, 'solo_again')).toMatchObject({ ticket, state }),
      };
    }

    it.each(['room', 'match', 'result', 'handoff'] as const)(
      'does not restore a %s offer on unblock',
      (phase) => {
        let blocked = false;
        const h = harness({ blocked: (a, b) => blocked && (a === -1 || b === -1) });
        const { host, friend, ready } = invite(h);
        const start = ready();
        if (phase !== 'room') h.say(host, start);
        if (phase === 'result' || phase === 'handoff') {
          end(h);
          offer(h, host).vote();
          if (phase === 'handoff') offer(h, friend).vote();
        }
        blocked = true;
        h.service.revokeBlocked();
        blocked = false;
        if (phase === 'room') h.say(host, start);
        else if (phase === 'match') {
          end(h);
          for (const c of [host, friend])
            expect(h.last(c.id, 'royale_result')).not.toHaveProperty('rematch');
        } else {
          for (const c of [host, friend]) {
            const next = offer(h, c);
            next.vote();
            next.proceed();
            if (phase === 'result') next.state('closed');
            else expect(h.last(c.id, 'error')).toBeDefined();
          }
        }
        for (const c of [host, friend]) {
          expect(c.matchId).toBeNull();
          expect(h.service.waiting(c.id)).toBe(false);
        }
      },
    );

    it.each(['host', 'friend'] as const)(
      'waits for two votes and two closed results, %s first',
      (who) => {
        const h = harness();
        const players = pair(h);
        end(h);
        const first = offer(h, players[who]);
        const second = offer(h, who === 'host' ? players.friend : players.host);
        h.advance(44_999);
        first.vote();
        first.state('waiting');
        second.state('asked');
        first.vote();
        second.proceed(); // A premature continuation cannot stand for a later one.
        expect(h.to(second.client.id, 'solo_again').some((m) => m.state === 'launch')).toBe(false);
        second.vote();
        first.state('launch');
        second.state('launch');
        first.proceed();
        first.proceed();
        h.advance(9_999);
        expect(h.service.presence().playing).toBe(0);
        expect(h.seats).toHaveLength(2);
        expect(h.fake.sims).toHaveLength(1);
        second.proceed();
        expect(h.fake.sims).toHaveLength(2);
        expect(players.host.matchId).not.toBeNull();
        expect(players.friend.matchId).toBe(players.host.matchId);
        const sim = h.fake.sims[1]!;
        for (const c of [players.host, players.friend]) {
          const starts = h.to(c.id, 'match_start');
          expect(starts).toHaveLength(2);
          const start = starts[1]!;
          expect(start.soloKey).not.toBe(starts[0]!.soloKey);
          expect(start.royale?.resumed).toBeUndefined();
          expect(start.joinedByLink).toBe(c === players.friend ? true : undefined);
          expect(sim.units.get(start.selfUnitId)?.championId).toBe(
            c === players.friend ? 'fenn' : 'dain',
          );
        }
        sim.addCache({ x: 80, y: 0, z: 0 });
        sim.tickCount = sim.royale.dropEndsAt * TICK_RATE;
        h.step(1);
        const view = (c: RoyaleClient) => h.last(c.id, 'snap')!.royale!;
        expect(view(players.host).rallyLink).toBeGreaterThan(0);
        expect(view(players.friend).rallyLink).toBe(view(players.host).rallyLink);
        expect([view(players.host).rally, view(players.friend).rally]).toEqual(['open', 'open']);
        end(h);
        expect(h.seats.map((s) => s.how)).toEqual(['ended', 'ended', 'ended', 'ended']);
        expect(h.seats.filter((s) => s.joinedByLink).map((s) => s.linkOrigin)).toEqual([
          'before',
          'rematch',
        ]);
        expect(JSON.stringify([h.seats, ...h.replays.values()])).not.toContain('ticket');
        const fresh = offer(h, first.client);
        const peer = offer(h, second.client);
        first.vote();
        second.vote();
        first.proceed();
        second.proceed();
        expect(h.fake.sims).toHaveLength(2);
        fresh.vote();
        peer.state('asked');
      },
    );

    it.each(['decline', 'leave', 'disconnect', 'timeout', 'block'] as const)(
      'cancels on %s both while voting and after launch without a partial seat',
      (reason) => {
        for (const launched of [false, true]) {
          let blocked = false;
          const h = harness({ blocked: () => blocked });
          const { host, friend } = pair(h);
          end(h);
          const a = offer(h, host);
          const b = offer(h, friend);
          a.vote();
          if (launched) {
            b.vote();
            a.state('launch');
            a.proceed();
          }
          if (reason === 'decline') b.vote(false);
          if (reason === 'leave') h.say(friend, { t: 'leave' });
          if (reason === 'disconnect') h.service.disconnect(friend);
          if (reason === 'block' || reason === 'timeout') {
            if (reason === 'block') blocked = true;
            else h.advance(launched ? 10_000 : 45_000);
            if (launched) b.proceed();
            else b.vote();
          }
          h.step(1);
          if (launched) expect(h.last(host.id, 'error')).toBeDefined();
          else a.state('closed');
          blocked = false;
          a.vote();
          b.vote();
          a.proceed();
          b.proceed();
          expect([host.matchId, friend.matchId]).toEqual([null, null]);
          expect(h.fake.sims).toHaveLength(1);
          expect(h.seats).toHaveLength(2);
          expect(h.service.reserved(friend.accountId)).toBe(false);
        }
      },
    );

    it('keeps two pairs separate from each other, a live-link guest and another socket', () => {
      const h = harness();
      const left = pair(h);
      const right = pair(h, 3);
      const third = h.connect(5, 'live');
      h.say(third, join(h.last(left.host.id, 'match_start')!.soloKey!));
      expect(third.matchId).toBe(left.host.matchId);
      expect(right.host.matchId).toBe(left.host.matchId);
      end(h);
      expect(h.last(third.id, 'royale_result')!).not.toHaveProperty('rematch');
      const a = offer(h, left.host);
      const b = offer(h, left.friend);
      const c = offer(h, right.host);
      const d = offer(h, right.friend);
      a.vote();
      d.vote();
      const tab = h.connect(6, 'same account', false, left.friend.accountId);
      for (const outsider of [third, tab]) {
        h.say(outsider, b.yes);
        h.say(outsider, b.next);
        expect(h.to(outsider.id, 'solo_again')).toHaveLength(0);
      }
      a.state('waiting');
      b.state('asked');
      c.state('asked');
      d.state('waiting');
      b.vote();
      a.proceed();
      h.say(tab, b.next);
      h.say(third, b.next);
      expect(h.service.presence().playing).toBe(0);
      b.proceed();
      expect(h.service.presence().playing).toBe(2);
      expect([left.host.matchId, left.friend.matchId]).toEqual([101, 101]);
      expect([right.host.matchId, right.friend.matchId, third.matchId, tab.matchId]).toEqual([
        null,
        null,
        null,
        null,
      ]);
      c.vote();
      c.proceed();
      d.proceed();
      expect([right.host.matchId, right.friend.matchId]).toEqual([101, 101]);
      expect(h.last(right.friend.id, 'match_start')?.dropIn).toBe(true);
      h.say(right.friend, { t: 'leave' });
      expect(h.seats.at(-1)).toMatchObject({ joinedByLink: true, linkOrigin: 'rematch' });
    });

    it.each(['host', 'friend'] as const)(
      'forgets the pair if the %s re-enters the same match by live link or reconnects',
      (who) => {
        for (const reconnect of [false, true]) {
          const h = harness();
          const players = pair(h);
          const leaving = players[who];
          const other = who === 'host' ? players.friend : players.host;
          let back = leaving;
          if (reconnect) {
            h.service.disconnect(leaving);
            back = h.connect(3, leaving.name, leaving.guest, leaving.accountId);
            expect(h.service.rejoin(back)).toBe(true);
            expect(h.last(back.id, 'match_start')?.royale?.resumed).toBe(true);
          } else {
            h.say(leaving, { t: 'leave' });
            h.say(back, join(h.last(other.id, 'match_start')!.soloKey!));
            expect(h.to(back.id, 'match_start')).toHaveLength(2);
            expect(h.last(back.id, 'match_start')?.joinedByLink).toBe(true);
          }
          expect([other.matchId, back.matchId]).toEqual([100, 100]);
          end(h);
          for (const c of [other, back]) {
            expect(h.last(c.id, 'royale_result')!).not.toHaveProperty('rematch');
            expect(h.service.waiting(c.id)).toBe(false);
          }
        }
      },
    );

    it('withholds both offers when the pair is blocked before results', () => {
      let blocked = false;
      const h = harness({ blocked: () => blocked });
      const { host, friend } = pair(h);
      blocked = true;
      end(h);
      for (const c of [host, friend]) {
        expect(h.last(c.id, 'royale_result')!).not.toHaveProperty('rematch');
        expect(h.service.waiting(c.id)).toBe(false);
      }
    });

    it('never sends a shared replay offer for a live link, One life or Crews', () => {
      for (const mode of ['live', 'one_life', 'crews']) {
        const h = harness();
        const a = h.connect(1, 'alice');
        const b = h.connect(2, 'bob');
        if (mode === 'live') {
          h.enter(a);
          h.say(b, join(h.last(a.id, 'match_start')!.soloKey!));
          expect(h.last(b.id, 'match_start')!.joinedByLink).toBe(true);
        } else {
          const rules =
            mode === 'one_life'
              ? { v: 'one_life' as const }
              : { v: 'respawn' as const, c: 3 as const };
          for (const client of [a, b])
            h.say(client, {
              t: 'royale',
              ...rules,
              championId: 'dain',
              sigils: ['riftstep', 'mend'],
            });
        }
        end(h);
        for (const client of [a, b])
          expect(h.last(client.id, 'royale_result')!).not.toHaveProperty('rematch');
      }
    });

    it('keeps the final public seat free when two players cannot fit at continuation', () => {
      const h = harness({ capacity: ROYALE_MATCH_WEIGHT });
      const { host, friend } = pair(h);
      end(h);
      const a = offer(h, host);
      const b = offer(h, friend);
      a.vote();
      b.vote();
      a.proceed();
      for (let i = 0; i < ROYALE_SEATS - 1; i++) h.enter(h.connect(i + 10, `player${i}`));
      b.proceed();
      expect(h.service.matches.get(101)!.match.openBotSeats).toBe(1);
      for (const client of [host, friend]) {
        expect(client.matchId).toBeNull();
        expect(h.to(client.id, 'match_start')).toHaveLength(1);
        expect(h.last(client.id, 'error')).toBeDefined();
      }
      expect(h.seats).toHaveLength(2);
    });
  });
});

describe('entering', () => {
  it('says so while the mode is not open', () => {
    const h = harness({ open: false });
    const a = h.connect(1, 'alice');
    h.enter(a);
    expect(h.last(1, 'error')?.message).toMatch(/not open/);
    expect(h.service.owns(1)).toBe(false);
  });

  it('starts a match at once with the person and forty-nine bots', () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    h.enter(a);
    const start = h.last(1, 'match_start')!;
    expect(start.royale).toEqual({ v: 'respawn', seats: ROYALE_SEATS });
    expect(start.teams).toBe(ROYALE_SEATS);
    expect(start.dropIn).toBeUndefined();
    const picks = h.fake.picks[0]!;
    expect(picks).toHaveLength(ROYALE_SEATS);
    expect(picks[0]).toMatchObject({ name: 'alice', championId: 'fenn', skin: 1 });
    expect(picks.filter((p) => p.bot).length).toBe(ROYALE_SEATS - 1);
    expect(a.matchId).toBe(100);
    expect(h.service.owns(1)).toBe(true);
    expect(h.service.load()).toBe(ROYALE_MATCH_WEIGHT);
  });

  it('refuses a new match when the server is full', () => {
    const h = harness({ capacity: ROYALE_MATCH_WEIGHT - 1 });
    const a = h.connect(1, 'alice');
    h.enter(a);
    expect(h.last(1, 'error')?.message).toMatch(/capacity/);
  });

  it('drops a second person into the running match, in a bot seat of their champion', () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    h.enter(a);
    h.step(40);
    const sim = h.fake.sims[0]!;
    const picks = h.fake.picks[0]!;
    const vesk = picks.findIndex((p, i) => i > 0 && p.championId === 'vesk');
    const b = h.connect(2, 'bob');
    h.enter(b, 'respawn', vesk >= 0 ? 'vesk' : 'fenn');
    const start = h.last(2, 'match_start')!;
    expect(start.dropIn).toBe(true);
    expect(h.fake.sims).toHaveLength(1);
    expect(sim.policies.has(start.selfUnitId)).toBe(false);
    if (vesk >= 0) expect(sim.units.get(start.selfUnitId)?.championId).toBe('vesk');
    expect(h.last(1, 'player_joined')?.name).toBe('bob');
    h.step(1);
    expect(h.last(2, 'snap')?.royale?.people).toBe(2);
  });

  it('holds one account to one mode: a Thornfray seat keeps a second tab out, and back', () => {
    // Both services wired to each other the way server/main.ts wires them.
    const th = thornfrayHarness({ elsewhere: (owner) => h.service.playing(owner) });
    const h = harness({ elsewhere: (owner) => th.service.holds(owner) });
    const a = th.connect(1, 'alice');
    th.enter(a);
    expect(th.service.holds(1)).toBe(true);
    // A second tab of the same account, at the battle royale's door.
    const b = h.connect(2, 'alice');
    (b as { accountId: number }).accountId = 1;
    h.enter(b);
    expect(h.last(2, 'error')?.message).toBe('You are already in another match.');
    expect(h.service.owns(2)).toBe(false);
    expect(h.last(2, 'match_start')).toBeUndefined();
    th.say(a, { t: 'thornfray_start' });
    expect(a.matchId).not.toBeNull();
    h.enter(b);
    expect(h.last(2, 'match_start')).toBeUndefined();
    // Once the first tab leaves, the second one enters.
    th.say(a, { t: 'leave' });
    expect(th.service.holds(1)).toBe(false);
    h.enter(b);
    expect(h.service.owns(2)).toBe(true);
    expect(h.service.playing(1)).toBe(true);
    // And now the Thornfray's door is the one shut to the first tab.
    th.enter(a);
    expect(th.last(1, 'error')?.message).toBe('You are already in another match.');
    expect(a.matchId).toBeNull();
    expect(th.service.holds(1)).toBe(false);
  });

  it('holds one account to one seat: a second tab is refused while the first plays', () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    h.enter(a);
    const b = h.connect(2, 'alice');
    (b as { accountId: number }).accountId = 1;
    h.enter(b);
    expect(h.last(2, 'error')?.message).toBe('You are already in a battle royale.');
    expect(h.service.owns(2)).toBe(false);
    expect(h.last(2, 'match_start')).toBeUndefined();
    // Once the first tab leaves, the second one enters.
    h.say(a, { t: 'leave' });
    h.enter(b);
    expect(h.service.owns(2)).toBe(true);
  });

  it('lets a second tab enter once the first seat is out for good', () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    h.enter(a, 'one_life');
    h.runTo(Number.POSITIVE_INFINITY);
    const b = h.connect(2, 'alice');
    (b as { accountId: number }).accountId = 1;
    h.enter(b, 'one_life');
    expect(h.service.owns(2)).toBe(true);
  });

  it('One life takes no newcomer past the calm: a new match starts instead', () => {
    const h = harness();
    h.enter(h.connect(1, 'alice'), 'one_life');
    h.runTo(DROP_S + CALM_S + 1);
    h.enter(h.connect(2, 'bob'), 'one_life');
    expect(h.fake.sims).toHaveLength(2);
    expect(h.last(2, 'match_start')?.dropIn).toBeUndefined();
  });
});

describe('playing', () => {
  it('hands the drop pick and the orders, y and all, to the sim', () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    h.enter(a);
    const self = h.last(1, 'match_start')!.selfUnitId;
    const sim = h.fake.sims[0]!;
    h.say(a, { t: 'drop', x: 0, y: 80, z: 0 });
    expect(sim.royale.drops.get(self)).toEqual({ x: 0, y: 80, z: 0 });
    h.runTo(DROP_S + 1);
    h.say(a, { t: 'move', x: 1, y: 79.9, z: 2, n: 1 });
    h.say(a, { t: 'cast', key: 'Q', x: 1, y: 79.9, z: 2 });
    // The 5v5's shop and recall are nobody's here.
    h.say(a, { t: 'buy', itemId: 'longblade' });
    h.say(a, { t: 'recall' });
    expect(sim.orders.map((o) => o.kind)).toEqual(['move', 'cast']);
    // Recorded for the replay as applied: the drop, then the two orders,
    // the order number left out.
    const events = h.service.matches.get(a.matchId!)!.match.replayEvents;
    expect(events.map((e) => e.c?.t)).toEqual(['drop', 'move', 'cast']);
    expect(events[1]?.c).toEqual({ t: 'move', x: 1, y: 79.9, z: 2 });
    expect(sim.orders[0]?.p).toEqual({ x: 1, y: 79.9, z: 2 });
    // A drop pick after the drop is nothing.
    h.say(a, { t: 'drop', x: 80, y: 0, z: 0 });
    expect(sim.royale.drops.get(self)).toEqual({ x: 0, y: 80, z: 0 });
  });

  it('binds a pick to the cards on screen, then records only the accepted index', () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    h.enter(a);
    const sim = h.fake.sims[0]!;
    h.runTo(DROP_S + 1);
    const match = h.service.matches.get(a.matchId!)!.match;
    const id = h.last(1, 'match_start')!.selfUnitId;
    const count = match.replayEvents.length;
    const cards = ['quick_sap', 'keen_edge', 'ironbark'];
    const command = { t: 'graft', pick: 1, offer: '0:1005:quick_sap,keen_edge,ironbark' } as const;
    h.say(a, command); // No hand.
    const offer = { grade: 'sprout' as const, offeredAt: 10.049999999, cards };
    sim.royale.offers.set(id, [offer]);
    h.say(a, { ...command, offer: '0:1005:keen_edge,quick_sap,ironbark' });
    h.say(a, { ...command, offer: '0:1000:quick_sap,keen_edge,ironbark' });
    h.say(a, { ...command, pick: -1 });
    expect(match.replayEvents).toHaveLength(count);
    expect(sim.graftPicks).toHaveLength(0);
    h.say(a, command);
    // Even an identical queued offer from the same tick now follows a pick.
    sim.royale.grafts.set(id, ['keen_edge']);
    h.say(a, command);
    expect(sim.graftPicks).toEqual([{ unitId: id, pick: 1 }]);
    expect(match.replayEvents).toHaveLength(count + 1);
    expect(match.replayEvents.at(-1)?.c).toEqual({ t: 'graft', pick: 1 });
  });

  it('hands a Graft pick to the sim, recorded, and takes a watch request as nothing yet', () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    h.enter(a);
    const sim = h.fake.sims[0]!;
    h.runTo(DROP_S + 1);
    const match = h.service.matches.get(a.matchId!)!.match;
    const recorded = match.replayEvents.length;
    const sentBefore = h.sent.length;
    const state = structuredClone(sim.royale);
    expect(h.say(a, { t: 'graft', pick: 1 })).toBe(true);
    const self = h.last(1, 'match_start')!.selfUnitId;
    expect(sim.graftPicks).toEqual([{ unitId: self, pick: 1 }]);
    expect(match.replayEvents).toHaveLength(recorded + 1);
    expect(match.replayEvents.at(-1)?.c).toEqual({ t: 'graft', pick: 1 });
    // A card out of range reaches nothing, recorded or not.
    h.say(a, { t: 'graft', pick: 3 });
    expect(sim.graftPicks).toHaveLength(1);
    expect(h.say(a, { t: 'watch', next: true })).toBe(true);
    expect(sim.orders).toEqual([]);
    expect(match.replayEvents).toHaveLength(recorded + 2);
    expect(h.sent).toHaveLength(sentBefore);
    expect(sim.royale).toEqual(state);
  });

  it('sends each person their own snapshots, with the mode and the caches once a second', () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    h.enter(a);
    const sim = h.fake.sims[0]!;
    sim.addCache({ x: 80, y: 0, z: 0 });
    h.step(20);
    const snaps = h.to(1, 'snap');
    expect(snaps.length).toBe(20);
    expect(snaps.filter((s) => s.royale?.caches !== undefined).length).toBe(2);
    expect(snaps.at(-1)?.royale?.st).toBe('drop');
    const self = h.last(1, 'match_start')!.selfUnitId;
    expect(snaps.at(-1)?.units.map((u) => u.i)).toEqual([self]);
    expect(snaps.at(-1)?.units[0]?.y).toBeDefined();
    // The scoreboard at once, every seat named and every bot marked.
    const score = h.to(1, 'score')[0]!;
    expect(score.rows).toHaveLength(ROYALE_SEATS);
    expect(score.rows.find((r) => r.unitId === self)).toMatchObject({ player: 'alice' });
    expect(score.rows.filter((r) => r.b === 1)).toHaveLength(ROYALE_SEATS - 1);
    expect(h.to(1, 'score')).toHaveLength(1);
  });

  it('banks points as they come, and tells the person', () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    h.enter(a);
    h.runTo(DROP_S + 1);
    const sim = h.fake.sims[0]!;
    const self = h.last(1, 'match_start')!.selfUnitId;
    const victim = [...sim.units.values()].find((u) => u.kind === 'champion' && u.id !== self)!;
    sim.takedown(victim.id, self);
    h.step(1);
    expect(h.last(1, 'points')).toEqual({ t: 'points', delta: 10, total: 10, reason: 'kill' });
    expect(h.banked.get(1)).toBe(10);
    // The kill feed: everyone hears it, with the names.
    const death = h.last(1, 'snap')?.events.find((e) => e.e === 'death');
    expect(death).toMatchObject({ e: 'death', unitId: victim.id, kn: 'alice', vb: 1 });
  });
});

describe('Solo crests', () => {
  const move = { t: 'move', x: 1, y: 79.9, z: 2 } as const;

  it('privately awards the Guest’s actual champion on a first-tick kill before leaving', () => {
    const earnSoloCrest = vi.fn(
      (_owner: number, championId: string): SoloCrestAward => ({
        championId,
        count: 3,
        prism: true,
      }),
    );
    const h = harness({ earnSoloCrest });
    h.enter(h.connect(1, 'host'), 'respawn', 'dain');
    const sim = h.fake.sims[0]!;
    sim.royale.dropEndsAt = 0;
    h.step(1);
    // Take every remaining Dain, so the Guest gets a different champion.
    const copies = [...sim.units.values()].filter((u) => u.championId === 'dain').length;
    for (let id = 2; id <= copies; id++) h.enter(h.connect(id, `holder ${id}`), 'respawn', 'dain');
    const guest = h.connect(99, 'guest', true, -7);
    h.enter(guest, 'respawn', 'dain');
    const self = h.last(guest.id, 'match_start')!.selfUnitId;
    const actual = sim.units.get(self)!.championId!;
    expect(actual).not.toBe('dain');
    h.say(guest, move);
    sim.takedown([...sim.policies][0]!, self);
    h.step(1);
    expect(earnSoloCrest.mock.calls).toEqual([[guest.accountId, actual]]);
    expect(h.sent.filter(({ msg }) => msg.t === 'points')).toEqual([
      {
        to: guest.id,
        msg: {
          t: 'points',
          reason: 'kill',
          delta: 20,
          total: 20,
          soloCrest: { championId: actual, count: 3, prism: true },
        },
      },
    ]);
    h.say(guest, { t: 'leave' });
    expect(h.finishes).toEqual([]);
    expect(h.banked.get(guest.accountId)).toBe(20);
    expect(h.seats.at(-1)).toMatchObject({ how: 'menu', points: 20 });
    expect(h.seats.at(-1)).not.toHaveProperty('soloCrest');
  });

  it('ignores assists, caches, stand-ins and kills before a fresh order on rejoin', () => {
    const earnSoloCrest = vi.fn(() => ({ championId: 'fenn', count: 1 }));
    const h = harness({ earnSoloCrest });
    const player = h.connect(1, 'alice');
    h.enter(player);
    h.enter(h.connect(2, 'bob'));
    const self = h.last(1, 'match_start')!.selfUnitId;
    const sim = h.fake.sims[0]!;
    const victims = [...sim.policies];
    sim.royale.dropEndsAt = 0;
    h.step(1);
    h.say(player, move);
    sim.units.get(self)!.assists++;
    const cacheId = sim.addCache({ x: 0, y: 80, z: 0 });
    sim.pending.push({ type: 'royale_cache', unitId: self, cacheId });
    h.step(1);
    expect(h.to(1, 'points').map((m) => m.reason)).toEqual(['assist', 'cache']);
    h.service.disconnect(player);
    sim.takedown(victims[0]!, self);
    h.step(1);
    expect(h.banked.get(player.accountId)).toBe(12);
    const back = h.connect(3, 'alice', false, player.accountId);
    expect(h.service.rejoin(back)).toBe(true);
    sim.units.get(self)!.dead = true;
    h.say(back, move);
    sim.units.get(self)!.dead = false;
    h.say(back, { t: 'stop' });
    // The usual fake declines every Graft. Even an accepted card is not a live order.
    const graft = vi.spyOn(sim, 'pickGraft').mockReturnValueOnce(true);
    h.say(back, { t: 'graft', pick: 1 });
    expect(graft).toHaveBeenCalledWith(self, 1);
    h.say(back, { t: 'attack', targetId: -1 });
    h.say(back, { t: 'cast', key: 'Q', x: Number.NaN, z: 0 });
    sim.takedown(victims[1]!, self);
    h.step(1);
    expect(h.to(3, 'points')).toEqual([{ t: 'points', reason: 'kill', delta: 20, total: 32 }]);
    expect(earnSoloCrest).not.toHaveBeenCalled();
    h.say(back, move);
    sim.takedown(victims[2]!, self);
    h.step(1);
    expect(earnSoloCrest.mock.calls).toEqual([[player.accountId, 'fenn']]);
    expect(h.last(3, 'points')).toMatchObject({
      total: 52,
      soloCrest: { championId: 'fenn', count: 1 },
    });
    sim.takedown(victims[3]!, self);
    h.step(1);
    expect(earnSoloCrest).toHaveBeenCalledTimes(1);
    expect(h.last(3, 'points')).toEqual({ t: 'points', reason: 'kill', delta: 20, total: 72 });
  });

  it.each([
    { method: 'castAbility', command: { t: 'cast', key: 'Q', x: 1, y: 79.9, z: 2 } },
    { method: 'castSigil', command: { t: 'sigil', slot: 0, x: 1, y: 79.9, z: 2 } },
  ] as const)('waits for the sim to accept a valid $method command', ({ method, command }) => {
    const earnSoloCrest = vi.fn(() => ({ championId: 'fenn', count: 1 }));
    const h = harness({ earnSoloCrest });
    const player = h.connect(1, 'alice');
    h.enter(player);
    const sim = h.fake.sims[0]!;
    const self = h.last(1, 'match_start')!.selfUnitId;
    const victims = [...sim.policies];
    sim.royale.dropEndsAt = 0;
    h.step(1);
    const cast = vi.spyOn(sim, method).mockReturnValueOnce(false);
    h.say(player, command);
    expect(cast).toHaveReturnedWith(false);
    sim.takedown(victims[0]!, self);
    h.step(1);
    expect(earnSoloCrest).not.toHaveBeenCalled();
    expect(h.last(1, 'points')).toEqual({ t: 'points', reason: 'kill', delta: 10, total: 10 });
    h.say(player, command);
    expect(cast).toHaveReturnedWith(true);
    sim.takedown(victims[1]!, self);
    h.step(1);
    expect(earnSoloCrest).toHaveBeenCalledTimes(1);
    expect(h.last(1, 'points')).toMatchObject({ total: 20, soloCrest: { championId: 'fenn' } });
  });

  it.each([
    { mode: 'Solo with no bank', rules: { v: 'respawn' }, gone: true, checks: 0 },
    { mode: 'Solo with an existing crest', rules: { v: 'respawn' }, gone: false, checks: 1 },
    { mode: 'Trios', rules: { v: 'respawn', c: 3 }, gone: false, checks: 0 },
    { mode: 'Fives', rules: { v: 'respawn', c: 5 }, gone: false, checks: 0 },
    { mode: 'One life', rules: { v: 'one_life' }, gone: false, checks: 0 },
  ] as const)('leaves ladder payments unchanged in $mode', ({ rules, gone, checks }) => {
    const earnSoloCrest = vi.fn(() => undefined);
    const h = harness({ earnSoloCrest, bankGoneFor: gone ? 1 : undefined });
    const player = h.connect(1, 'alice');
    h.say(player, { t: 'royale', ...rules, championId: 'fenn', sigils: ['zephyr', 'sear'] });
    const sim = h.fake.sims[0]!;
    sim.royale.dropEndsAt = 0;
    h.step(1);
    const self = h.last(1, 'match_start')!.selfUnitId;
    const foes = [...sim.units.values()].filter((u) => u.team !== sim.units.get(self)!.team);
    h.say(player, move);
    for (const victim of foes.slice(0, 2)) {
      sim.takedown(victim.id, self);
      h.step(1);
    }
    expect(earnSoloCrest).toHaveBeenCalledTimes(checks);
    expect(h.to(1, 'points')).toEqual(
      gone ? [] : [10, 20].map((total) => ({ t: 'points', reason: 'kill', delta: 10, total })),
    );
  });
});

describe('a connection that falls behind', () => {
  it('gets a fifth of the snapshots, missing no kill and no caches list, then every one again', () => {
    let buffered = BUFFERED_LIMIT + 1;
    const pace = new SnapPace({ now: () => 0, buffered: () => buffered, oldestProbe: () => null });
    const h = harness({ pace: (id) => (id === 1 ? pace : undefined) });
    const a = h.connect(1, 'alice');
    const b = h.connect(2, 'bob');
    h.enter(a);
    h.enter(b);
    h.runTo(DROP_S + 1);
    const sim = h.fake.sims[0]!;
    sim.addCache({ x: 80, y: 0, z: 0 });
    const self = h.last(1, 'match_start')!.selfUnitId;
    // Snapshots kept are the last 40: counted by their match time.
    const t0 = sim.time;
    const since = (id: number, t: number) => h.to(id, 'snap').filter((s) => s.time > t + 1e-6);
    h.step(1);
    const victim = [...sim.units.values()].find(
      (u) =>
        u.kind === 'champion' && u.id !== self && u.id !== h.last(2, 'match_start')!.selfUnitId,
    )!;
    sim.takedown(victim.id, self);
    h.step(39);
    expect(since(2, t0)).toHaveLength(40);
    const told = since(1, t0);
    expect(told).toHaveLength(40 / BEHIND_EVERY);
    expect(told.flatMap((s) => s.events).filter((e) => e.e === 'death')).toEqual([
      expect.objectContaining({ e: 'death', unitId: victim.id }),
    ]);
    expect(told.filter((s) => s.royale?.caches !== undefined).length).toBeGreaterThanOrEqual(2);
    // Caught up: an echo back quickly with the buffer drained.
    buffered = 0;
    pace.echoed(100);
    const t1 = sim.time;
    h.step(10);
    expect(since(1, t1)).toHaveLength(10);
  });

  it('One life: the fall comes in a snapshot just before the result, never after it', () => {
    const pace = new SnapPace({
      now: () => 0,
      buffered: () => BUFFERED_LIMIT + 1,
      oldestProbe: () => null,
    });
    const logs: string[] = [];
    const h = harness({ pace: (id) => (id === 1 ? pace : undefined), log: (l) => logs.push(l) });
    const a = h.connect(1, 'alice');
    h.enter(a, 'one_life');
    h.runTo(DROP_S + 1);
    const sim = h.fake.sims[0]!;
    const self = h.last(1, 'match_start')!.selfUnitId;
    const killer = [...sim.units.values()].find((u) => u.kind === 'champion' && u.id !== self)!;
    // Just after a snapshot went: the paced link's next four are skipped.
    const lastSnapTime = () => h.last(1, 'snap')?.time ?? -1;
    for (let before = lastSnapTime(); lastSnapTime() === before; ) h.step(1);
    sim.takedown(self, killer.id);
    h.step(1);
    const mine = h.sent.filter((s) => s.to === 1).map((s) => s.msg);
    const at = mine.findIndex((m) => m.t === 'royale_result');
    expect(at).toBeGreaterThan(0);
    const before = mine
      .slice(0, at)
      .filter((m) => m.t === 'snap')
      .at(-1)!;
    expect(before.royale?.place).toBe(h.last(1, 'royale_result')!.place);
    expect(before.royale?.place).toBeGreaterThan(1);
    expect(before.events.filter((e) => e.e === 'death')).toEqual([
      expect.objectContaining({ e: 'death', unitId: self }),
    ]);
    expect(logs.filter((l) => l.includes('result flushed past the pace'))).toHaveLength(1);
  });
});

describe('the end', () => {
  it('Respawn tells each person their result and the end, and moves nobody', () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    const b = h.connect(2, 'bob');
    h.enter(a);
    h.enter(b);
    // Both play to the end: an order in the last three minutes each.
    h.runTo(DROP_S + PLAY_S - 60);
    h.say(a, { t: 'stop' });
    h.say(b, { t: 'stop' });
    h.runTo(DROP_S + PLAY_S + 0.1);
    const result = h.last(1, 'royale_result')!;
    expect(result).toMatchObject({ v: 'respawn', of: ROYALE_SEATS });
    expect(result.top.length).toBeGreaterThan(0);
    expect(h.last(2, 'royale_result')).toBeDefined();
    // The result, then the end: no next match behind the end screen.
    for (const id of [1, 2]) {
      const kinds = h.sent.filter((s) => s.to === id && s.msg.t !== 'snap').map((s) => s.msg.t);
      expect(kinds.slice(-2)).toEqual(['royale_result', 'match_end']);
      expect(h.to(id, 'match_start')).toHaveLength(1);
    }
    expect(h.fake.sims).toHaveLength(1);
    expect(h.service.matches.size).toBe(0);
    expect(a.matchId).toBeNull();
    expect(b.matchId).toBeNull();
    expect(h.service.owns(1)).toBe(false);
    h.step(5);
    expect(h.to(1, 'match_start')).toHaveLength(1);
    // The finished match's replay: its picks, the drop picks and the mode.
    const replay = h.replays.get(100)!;
    expect(replay.royale).toEqual({
      variant: 'respawn',
      guestsOnly: false,
      rules: ROYALE_RULES_VERSION,
    });
    expect(replay.picks).toHaveLength(ROYALE_SEATS);
    expect(replay.ticks).toBeGreaterThan(0);
    // Each seat that ended wrote its report, the variant noted.
    expect(h.seats.map((s) => [s.how, s.queue, s.variant])).toEqual([
      ['ended', 'royale', 'respawn'],
      ['ended', 'royale', 'respawn'],
    ]);
  });

  it('Respawn: Play the next match enters anew with the same pick', () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    h.enter(a, 'respawn', 'torv');
    h.runTo(DROP_S + PLAY_S + 0.1);
    expect(h.last(1, 'match_end')).toBeDefined();
    // The end screen's first button: the same entry as Play now. With no
    // match running, a new one starts with the person in it.
    h.enter(a, 'respawn', 'torv');
    expect(h.fake.sims).toHaveLength(2);
    expect(h.to(1, 'match_start')).toHaveLength(2);
    const start = h.last(1, 'match_start')!;
    const entry = h.service.matches.get(a.matchId!)!;
    expect(entry.match.sim.units.get(start.selfUnitId)?.championId).toBe('torv');
  });

  it('One life tells the fallen at once, and Play again enters anew', () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    h.enter(a, 'one_life');
    h.runTo(DROP_S + 1);
    const sim = h.fake.sims[0]!;
    const self = h.last(1, 'match_start')!.selfUnitId;
    const killer = [...sim.units.values()].find((u) => u.kind === 'champion' && u.id !== self)!;
    sim.takedown(self, killer.id);
    h.step(1);
    const result = h.last(1, 'royale_result')!;
    expect(result).toMatchObject({ v: 'one_life', place: ROYALE_SEATS, of: ROYALE_SEATS });
    expect(h.last(1, 'snap')?.royale?.place).toBe(ROYALE_SEATS);
    // Play again: out of the old match, into a new one.
    h.enter(a, 'one_life');
    expect(h.fake.sims).toHaveLength(2);
    expect(h.to(1, 'match_start')).toHaveLength(2);
    expect(h.seats.at(-1)).toMatchObject({ how: 'menu', variant: 'one_life' });
  });

  it('One life lingers on its end, then closes', () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    h.enter(a, 'one_life');
    h.runTo(DROP_S + 1);
    const sim = h.fake.sims[0]!;
    const self = h.last(1, 'match_start')!.selfUnitId;
    sim.finish(self);
    h.step(1);
    expect(h.last(1, 'royale_result')).toMatchObject({ place: 1, winner: 'alice' });
    expect(h.last(1, 'snap')?.royale?.place).toBe(1);
    expect(h.last(1, 'points')?.reason).toBe('last_standing');
    h.advance(ROYALE_LINGER_MS);
    h.step(1);
    expect(h.last(1, 'match_end')).toBeDefined();
    expect(h.service.matches.size).toBe(0);
    expect(a.matchId).toBeNull();
  });
});

describe('the Respawn best (ADR 0033)', () => {
  it("raises each person's line at the end with that seat's tally, and tells the one before", () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    h.enter(a);
    h.runTo(DROP_S + 1);
    const sim = h.fake.sims[0]!;
    const alice = h.last(1, 'match_start')!.selfUnitId;
    // Every other seat scored three before anyone dropped in.
    for (const u of sim.units.values()) {
      if (u.kind === 'champion' && u.id !== alice) sim.royale.scores.set(u.id, 3);
    }
    // A Guest drops in: their tally counts from their landing.
    const b = h.connect(2, 'bob', true);
    h.enter(b);
    const bob = h.last(2, 'match_start')!.selfUnitId;
    expect(h.last(2, 'match_start')!.dropIn).toBe(true);
    const others = [...sim.units.values()].filter(
      (u) => u.kind === 'champion' && u.id !== alice && u.id !== bob,
    );
    sim.takedown(others[0]!.id, alice);
    sim.takedown(others[1]!.id, alice);
    sim.takedown(others[2]!.id, bob);
    h.bests.set(1, 5);
    h.runTo(DROP_S + PLAY_S + 0.1);
    // Once per person, with the tally the card counts.
    expect(h.raised).toEqual([
      [1, 2],
      [-2, 1],
    ]);
    const ra = h.last(1, 'royale_result')!;
    const rb = h.last(2, 'royale_result')!;
    expect(ra.score).toBe(2);
    expect(ra.bestBefore).toBe(5);
    expect(rb.score).toBe(4);
    expect(rb.window?.score).toBe(1);
    expect(rb.bestBefore).toBe(0);
    expect(h.bests.get(-2)).toBe(1);
    expect(h.bests.get(1)).toBe(5);
  });

  it('sends no best before when the line is gone, or none is kept', () => {
    for (const bests of ['gone', 'none'] as const) {
      const h = harness({ bests });
      h.enter(h.connect(1, 'alice'));
      h.runTo(DROP_S + PLAY_S + 0.1);
      const result = h.last(1, 'royale_result')!;
      expect(result.v).toBe('respawn');
      expect(result).not.toHaveProperty('bestBefore');
      expect(h.raised).toHaveLength(bests === 'gone' ? 1 : 0);
    }
  });

  it("keeps everyone's end when one person's best fails to raise", () => {
    const h = harness({ raiseThrowsFor: 1 });
    h.enter(h.connect(1, 'alice'));
    h.enter(h.connect(2, 'bob'));
    h.runTo(DROP_S + PLAY_S + 0.1);
    // Alice's card still comes, without a best before; Bob's is whole.
    expect(h.last(1, 'royale_result')).not.toHaveProperty('bestBefore');
    expect(h.last(2, 'royale_result')!.bestBefore).toBe(0);
    // Respawn closes at once, both seats are told, and the replay is kept.
    expect(h.to(1, 'match_end')).toHaveLength(1);
    expect(h.to(2, 'match_end')).toHaveLength(1);
    expect(h.seats.map((s) => s.how)).toEqual(['ended', 'ended']);
    expect(h.replays.size).toBe(1);
    expect(h.service.load()).toBe(0);
  });

  it("keeps everyone's end when one person's card or match_end fails to send", () => {
    for (const t of ['royale_result', 'match_end'] as const) {
      const h = harness({ sendThrows: { to: 1, t } });
      h.enter(h.connect(1, 'alice'));
      h.enter(h.connect(2, 'bob'));
      h.runTo(DROP_S + PLAY_S + 0.1);
      expect(h.last(2, 'royale_result')).toBeDefined();
      expect(h.to(2, 'match_end')).toHaveLength(1);
      expect(h.seats.map((s) => s.how)).toEqual(['ended', 'ended']);
      expect(h.replays.size).toBe(1);
      expect(h.service.load()).toBe(0);
    }
  });

  it('is never asked in One life', () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    h.enter(a, 'one_life');
    h.runTo(DROP_S + 1);
    const sim = h.fake.sims[0]!;
    const self = h.last(1, 'match_start')!.selfUnitId;
    const victim = [...sim.units.values()].find((u) => u.kind === 'champion' && u.id !== self)!;
    sim.takedown(victim.id, self);
    sim.finish(self);
    h.step(1);
    const result = h.last(1, 'royale_result')!;
    expect(result).toMatchObject({ v: 'one_life', place: 1 });
    expect(result).not.toHaveProperty('bestBefore');
    expect(h.raised).toEqual([]);
  });

  it("judges a seat by the end card's own tally, with a window or without", () => {
    const base: RoyaleResult = {
      t: 'royale_result',
      v: 'respawn',
      place: 4,
      of: ROYALE_SEATS,
      score: 7,
      winner: 'Quillon',
      top: [],
    };
    const dropIn: RoyaleResult = { ...base, window: { rank: 2, of: ROYALE_SEATS, score: 3 } };
    const nothingSince: RoyaleResult = { ...base, window: { rank: 9, of: ROYALE_SEATS, score: 0 } };
    const returned = { ...dropIn, creditedScore: 2 };
    for (const r of [
      base,
      dropIn,
      nothingSince,
      returned,
      { ...base, creditedScore: 0 },
      { ...dropIn, creditedScore: 4 },
      { ...base, creditedScore: -1 },
    ]) {
      expect(respawnSeatTally(r)).toBe(respawnTally(r));
    }
    expect(respawnSeatTally(returned)).toBe(2);
    expect(respawnSeatTally(base)).toBe(7);
    expect(respawnSeatTally(dropIn)).toBe(3);
    expect(respawnSeatTally(nothingSince)).toBe(0);
  });
});

describe('a tab left open', () => {
  it('hears its Respawn result, and no match starts for it', () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    h.enter(a);
    h.runTo(DROP_S + PLAY_S + 0.1);
    expect(h.last(1, 'royale_result')).toBeDefined();
    expect(h.last(1, 'match_end')).toBeDefined();
    expect(h.fake.sims).toHaveLength(1);
    expect(h.service.matches.size).toBe(0);
    expect(a.matchId).toBeNull();
  });
});

describe('Solo Respawn progress across a dropped connection', () => {
  it('restores the seat amount and ladder total privately, even across a second idle rejoin', () => {
    const h = harness();
    const guest = h.connect(1, 'alice', true);
    h.banked.set(guest.accountId, 40);
    h.enter(guest);
    h.runTo(DROP_S + 1);
    const sim = h.fake.sims[0]!;
    const start = h.last(1, 'match_start')!;
    expect(start.royale).not.toHaveProperty('resumedPoints');
    const self = start.selfUnitId;
    const victims = [...sim.units.keys()].filter((id) => id !== self);
    sim.takedown(victims[0]!, self);
    h.step(1);
    expect(h.last(1, 'points')).toMatchObject({ delta: 10, total: 50 });
    h.service.disconnect(guest);
    sim.takedown(victims[1]!, self);
    h.step(1);
    for (const id of [2, 3]) {
      const back = h.connect(id, 'alice', true, guest.accountId);
      expect(h.service.rejoin(back)).toBe(true);
      expect(h.last(id, 'match_start')!.royale?.resumed).toBe(true);
      expect(h.last(id, 'match_start')!.royale?.resumedPoints).toEqual({ earned: 10, total: 50 });
      h.step(1);
      expect(h.to(id, 'points')).toEqual([]);
      expect(h.banked.get(guest.accountId)).toBe(50);
      h.service.disconnect(back);
      h.step(1);
    }
  });

  it('keeps a Guest drop-in eligible without a new order and leaves the seat reports separate', () => {
    const h = harness();
    h.enter(h.connect(1, 'alice'));
    h.runTo(DROP_S + 1);
    const sim = h.fake.sims[0]!;
    const other = h.last(1, 'match_start')!.selfUnitId;
    // The fake keeps pre-landing scores, so the drop-in window matters.
    for (const id of sim.units.keys()) sim.royale.scores.set(id, 3);
    const guest = h.connect(2, 'bob', true);
    h.enter(guest);
    const self = h.last(2, 'match_start')!.selfUnitId;
    const unit = sim.units.get(self)!;
    const victims = [...sim.units.keys()].filter((id) => id !== self && id !== other);
    h.say(guest, { t: 'stop' });
    h.step(1);
    expect(h.last(2, 'snap')?.royale).toMatchObject({ score: 3, creditedScore: 0 });
    const practice = new SoloScore(unit.championId!, null, h.last(2, 'snap')!.royale);
    practice.observe(h.last(2, 'snap')!.royale);
    expect(practice.previous).toBeNull();
    expect(lastSoloScore('fenn')).toBeNull();
    expect(h.last(1, 'snap')?.royale).not.toHaveProperty('creditedScore');
    sim.takedown(victims[0]!, self);
    sim.royale.scores.set(self, 5); // A double score for one kill.
    unit.assists++;
    h.step(1);
    practice.observe(h.last(2, 'snap')!.royale);
    expect(lastSoloScore('fenn')).toBe(2);
    expect(h.finishes).toHaveLength(0);
    h.service.disconnect(guest);
    sim.takedown(victims[1]!, self);
    unit.assists++;
    h.step(1);
    const back = h.connect(3, 'bob', true, guest.accountId);
    expect(h.service.rejoin(back)).toBe(true);
    h.step(1);
    expect(h.last(3, 'snap')?.royale).toMatchObject({ score: 6, creditedScore: 2 });
    practice.observe(h.last(3, 'snap')!.royale);
    expect(practice.previous).toBeNull();
    expect(lastSoloScore('fenn')).toBe(2);
    sim.royale.scores.set(other, 9);
    sim.finish(other);
    h.step(2);
    expect(h.finishes).toEqual([
      {
        owner: guest.accountId,
        result: {
          mode: 'respawn',
          champion: 'fenn',
          won: false,
          kills: 1,
          assists: 1,
          takedowns: 2,
          points: 30,
        },
      },
    ]);
    expect(h.banked.get(guest.accountId)).toBe(30);
    expect(h.bests.get(guest.accountId)).toBe(2);
    const result = h.last(3, 'royale_result')!;
    expect(result).toMatchObject({
      score: 6,
      window: { score: 3 },
      creditedScore: 2,
    });
    expect(respawnTally(result)).toBe(2);
    const reports = h.seats.filter((row) => row.guest);
    expect(reports.map(({ how, orders, points }) => [how, orders, points])).toEqual([
      ['closed', 1, 30],
      ['ended', 0, 0],
    ]);
    expect(reports[1]).toMatchObject({ firstOrderS: null, firstTakedownS: null });
    expect(reports[1]).not.toHaveProperty('credit');
  });

  it('adds successive connected segments once and banks the end award once', () => {
    const h = harness();
    let player = h.connect(1, 'alice');
    h.enter(player);
    h.runTo(DROP_S + 1);
    const sim = h.fake.sims[0]!;
    const self = h.last(1, 'match_start')!.selfUnitId;
    const victims = [...sim.units.keys()].filter((id) => id !== self);
    for (const id of [2, 3]) {
      h.say(player, { t: 'stop' });
      h.step(1);
      sim.takedown(victims.shift()!, self);
      h.step(1);
      h.service.disconnect(player);
      sim.takedown(victims.shift()!, self);
      h.step(1);
      player = h.connect(id, 'alice', false, 1);
      expect(h.service.rejoin(player)).toBe(true);
      const earned = (id - 1) * 10;
      expect(h.last(id, 'match_start')!.royale?.resumedPoints).toEqual({ earned, total: earned });
    }
    h.step(1);
    sim.units.get(self)!.assists++;
    sim.finish(self);
    h.step(3);
    expect(h.banked.get(1)).toBe(75);
    expect(h.finishes).toHaveLength(1);
    expect(h.finishes[0]?.result).toMatchObject({
      won: true,
      points: 75,
      kills: 2,
      assists: 1,
      takedowns: 2,
    });
    expect(h.raised).toEqual([[1, 2]]);
    expect(h.last(3, 'royale_result')).toMatchObject({ place: 1, score: 4, creditedScore: 2 });
  });

  it('a reconnect alone neither qualifies an idle seat nor renews its end bonus', () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    h.enter(a);
    const sim = h.fake.sims[0]!;
    const self = h.last(1, 'match_start')!.selfUnitId;
    sim.tickCount += ACTIVE_END_TICKS + 1;
    h.step(1);
    h.service.disconnect(a);
    sim.royale.scores.set(self, 4);
    h.step(1);
    expect(h.service.rejoin(h.connect(2, 'alice', false, 1))).toBe(true);
    expect(h.last(2, 'match_start')!.royale).not.toHaveProperty('resumedPoints');
    sim.finish(self);
    h.step(1);
    expect(h.banked.size).toBe(0);
    expect(h.finishes).toEqual([]);
    expect(h.raised).toEqual([[1, 0]]);
    expect(h.last(2, 'royale_result')?.creditedScore).toBe(0);
  });

  it('a released seat gives its next player no previous progress', () => {
    const h = harness();
    const first = h.connect(1, 'alice');
    h.enter(first);
    h.enter(h.connect(2, 'bob'));
    h.runTo(DROP_S + 1);
    const sim = h.fake.sims[0]!;
    const self = h.last(1, 'match_start')!.selfUnitId;
    h.say(first, { t: 'stop' });
    sim.units.get(self)!.assists++;
    sim.royale.scores.set(self, 2);
    h.step(1);
    h.service.disconnect(first);
    const other = h.connect(3, 'carol');
    expect(h.service.rejoin(other)).toBe(false);
    h.advance(ROYALE_REJOIN_GRACE_MS + 1);
    h.step(1);
    h.enter(other);
    expect(h.last(3, 'match_start')!.selfUnitId).toBe(self);
    expect(h.last(3, 'match_start')!.royale).not.toHaveProperty('resumed');
    expect(h.last(3, 'match_start')!.royale).not.toHaveProperty('resumedPoints');
    h.say(other, { t: 'stop' });
    sim.finish(h.last(2, 'match_start')!.selfUnitId);
    h.step(1);
    expect(h.finishes).toHaveLength(1);
    expect(h.finishes[0]).toMatchObject({
      owner: 3,
      result: { points: 0, assists: 0, takedowns: 0 },
    });
    expect(h.last(3, 'royale_result')).not.toHaveProperty('creditedScore');
  });

  it('leaves One life and Crews on their existing result and progress rules', () => {
    for (const rules of [
      { v: 'one_life' },
      { v: 'respawn', c: 3 },
      { v: 'respawn', c: 5 },
    ] as const) {
      const h = harness();
      const player = h.connect(1, 'alice');
      h.say(player, { t: 'royale', ...rules, championId: 'fenn', sigils: ['zephyr', 'sear'] });
      expect(h.last(1, 'match_start')!.royale).not.toHaveProperty('resumed');
      h.runTo(DROP_S + 1);
      const sim = h.fake.sims[0]!;
      const self = h.last(1, 'match_start')!.selfUnitId;
      sim.units.get(self)!.assists++;
      h.step(1);
      expect(h.last(1, 'points')?.delta).toBe(5);
      h.service.disconnect(player);
      const back = h.connect(2, 'alice', false, 1);
      expect(h.service.rejoin(back)).toBe(true);
      expect(h.last(2, 'match_start')!.royale).toMatchObject({ ...rules, resumed: true });
      expect(h.last(2, 'match_start')!.royale).not.toHaveProperty('resumedPoints');
      h.say(back, { t: 'stop' });
      sim.royale.scores.set(self, 2);
      sim.finish(self);
      h.step(2);
      const result = h.last(2, 'royale_result')!;
      expect(result).not.toHaveProperty('creditedScore');
      expect(h.finishes).toHaveLength(1);
      expect(h.finishes[0]?.result).toMatchObject({ mode: rules.v, takedowns: 2 });
      expect(respawnSeatTally({ ...result, creditedScore: 1 })).toBe(2);
    }
  });
});

describe('direct Solo resume', () => {
  it('only advertises the time left in the match without shortening the reservation', () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    h.enter(a);
    const sim = h.fake.sims[0]!;
    sim.tickCount = (sim.royale.endsAt - 5) * TICK_RATE - 1;
    h.step(1);
    h.service.disconnect(a);
    const offer = h.service.soloResume(a.accountId)!;
    expect(offer.remainingMs).toBe(5_000);
    h.step(5);
    expect(h.service.soloResume(a.accountId)).toEqual({ ...offer, remainingMs: 4_750 });
    // Wall time and simulation time can advance independently.
    h.advance(ROYALE_REJOIN_GRACE_MS - 250 - 1);
    expect(h.service.soloResume(a.accountId)).toEqual({ ...offer, remainingMs: 1 });
    const back = h.connect(2, 'alice', false, a.accountId);
    expect(h.service.resumeSolo(back, offer.ticket)).toBe(true);
    expect(h.last(2, 'match_start')!.selfUnitId).toBe(h.last(1, 'match_start')!.selfUnitId);
  });

  it('still accepts the original ticket on the last live tick before the result', () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    h.enter(a);
    const sim = h.fake.sims[0]!;
    sim.tickCount = (sim.royale.endsAt - 0.25) * TICK_RATE - 1;
    h.step(1);
    h.service.disconnect(a);
    const offer = h.service.soloResume(a.accountId)!;
    expect(offer.remainingMs).toBe(250);
    // The real simulation advances its clock after checking for the end.
    h.advance(250);
    sim.time = sim.royale.endsAt;
    sim.tickCount = sim.time * TICK_RATE;
    const back = h.connect(2, 'alice', false, a.accountId);
    expect(h.service.resumeSolo(back, offer.ticket)).toBe(true);
    h.step(1);
    expect(h.to(2, 'royale_result')).toHaveLength(1);
    expect(h.service.soloResume(a.accountId)).toBeUndefined();
    expect(h.fake.sims).toHaveLength(1);
  });

  it('privately restores the Guest drop-in and its points once, without an invitation', () => {
    const logs: string[] = [];
    const h = harness({ log: (line) => logs.push(line) });
    const host = h.connect(1, 'host');
    const guest = h.connect(2, 'guest', true);
    h.enter(host);
    const sim = h.fake.sims[0]!;
    sim.royale.dropEndsAt = 0;
    h.step(1);
    const pick = { championId: 'dain', sigils: ['zephyr', 'sear'] as [string, string], skin: 0 };
    h.say(guest, royaleEnterMsg('respawn', pick, h.last(host.id, 'match_start')!.soloKey!));
    const start = h.last(guest.id, 'match_start')!;
    expect(start.joinedByLink).toBe(true);
    expect(h.service.soloResume(guest.accountId)).toBeUndefined();
    h.step(1);
    sim.takedown([...sim.policies][0]!, start.selfUnitId);
    h.step(1);
    h.service.disconnect(guest);
    const held = h.service.soloResume(guest.accountId)!;
    expect(held).toEqual({
      ticket: expect.stringMatching(/^[A-Za-z0-9_-]{16}$/),
      championId: 'dain',
      remainingMs: ROYALE_REJOIN_GRACE_MS,
    });
    expect(held.ticket).not.toBe(start.soloKey);
    const presence = h.service.presence();
    h.step(1);
    const stranger = h.connect(3, 'stranger');
    h.say(stranger, royaleEnterMsg('respawn', pick, held.ticket));
    expect(stranger.matchId).toBeNull();
    const back = h.connect(4, 'guest', true, guest.accountId);
    expect(h.service.resumeSolo(back, h.last(host.id, 'match_start')!.soloKey!)).toBe(false);
    const remaining = h.service.soloResume(guest.accountId)!.remainingMs;
    expect(remaining).toBe(ROYALE_REJOIN_GRACE_MS - 50);
    h.advance(remaining - 1);
    expect(h.service.soloResume(guest.accountId)).toEqual({ ...held, remainingMs: 1 });
    expect(h.service.resumeSolo(back, held.ticket)).toBe(true);
    expect(h.service.soloResume(guest.accountId)).toBeUndefined();
    expect(h.service.resumeSolo(back, held.ticket)).toBe(false);
    expect(back.matchId).toBe(host.matchId);
    expect(h.to(back.id, 'match_start')).toHaveLength(1);
    const resumed = h.last(back.id, 'match_start')!;
    expect(resumed.selfUnitId).toBe(start.selfUnitId);
    expect(resumed.royale).toMatchObject({
      v: 'respawn',
      resumed: true,
      resumedPoints: { earned: 20, total: 20 },
    });
    expect(resumed).not.toHaveProperty('dropIn');
    expect(resumed).not.toHaveProperty('joinedByLink');
    expect(sim.policies.has(start.selfUnitId)).toBe(false);
    expect(h.banked.get(guest.accountId)).toBe(20);
    sim.finish(null);
    h.step(1);
    expect(h.replays.size).toBe(1);
    expect(JSON.stringify([presence, h.sent, h.seats, logs, ...h.replays.values()])).not.toContain(
      held.ticket,
    );
    expect(h.fake.sims).toHaveLength(1);
  });

  it('keeps both reservations intact and rejects a replaced ticket for the same unit', () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    const b = h.connect(2, 'bob');
    h.enter(a);
    h.enter(b);
    h.service.disconnect(a);
    h.service.disconnect(b);
    const first = h.service.soloResume(a.accountId)!;
    const other = h.service.soloResume(b.accountId)!;
    const back = h.connect(3, 'alice', false, a.accountId);
    expect(h.service.resumeSolo(back, other.ticket)).toBe(false);
    expect(h.service.soloResume(a.accountId)).toEqual(first);
    expect(h.service.soloResume(b.accountId)).toEqual(other);
    expect(h.service.rejoin(back)).toBe(true);
    h.service.disconnect(back);
    const next = h.service.soloResume(a.accountId)!;
    expect(next.ticket).not.toBe(first.ticket);
    const again = h.connect(4, 'alice', false, a.accountId);
    expect(h.service.resumeSolo(again, first.ticket)).toBe(false);
    expect(again.matchId).toBeNull();
    expect(h.service.soloResume(a.accountId)).toEqual(next);
    expect(h.service.resumeSolo(again, next.ticket)).toBe(true);
    expect(h.last(again.id, 'match_start')!.selfUnitId).toBe(
      h.last(a.id, 'match_start')!.selfUnitId,
    );
    expect(h.service.soloResume(b.accountId)).toEqual(other);
  });

  it('expires before the next sweep without spending the ordinary rejoin at exactly zero', () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    h.enter(a);
    h.service.disconnect(a);
    const { ticket } = h.service.soloResume(a.accountId)!;
    h.advance(ROYALE_REJOIN_GRACE_MS);
    const back = h.connect(2, 'alice', false, a.accountId);
    expect(h.service.soloResume(a.accountId)).toBeUndefined();
    expect(h.service.resumeSolo(back, ticket)).toBe(false);
    expect(h.service.reserved(a.accountId)).toBe(true);
    expect(h.service.rejoin(back)).toBe(true);
    h.service.disconnect(back);
    const next = h.service.soloResume(a.accountId)!;
    h.advance(ROYALE_REJOIN_GRACE_MS + 1);
    expect(h.service.soloResume(a.accountId)).toBeUndefined();
    expect(h.service.resumeSolo(h.connect(3, 'alice', false, a.accountId), next.ticket)).toBe(
      false,
    );
  });

  it('never creates a match when there is no reservation or the match already ended', () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    expect(h.service.resumeSolo(a, 'A'.repeat(16))).toBe(false);
    expect(h.fake.sims).toHaveLength(0);
    h.enter(a);
    h.service.disconnect(a);
    const { ticket } = h.service.soloResume(a.accountId)!;
    h.fake.sims[0]!.finish(null);
    const back = h.connect(2, 'alice', false, a.accountId);
    expect(h.service.soloResume(a.accountId)).toBeUndefined();
    expect(h.service.resumeSolo(back, ticket)).toBe(false);
    expect(back.matchId).toBeNull();
    expect(h.fake.sims).toHaveLength(1);
  });

  it('leaves One life and Crews reservations to the ordinary rejoin', () => {
    for (const rules of [
      { v: 'one_life' },
      { v: 'respawn', c: 3 },
      { v: 'respawn', c: 5 },
    ] as const) {
      const h = harness();
      const a = h.connect(1, 'alice');
      h.say(a, { t: 'royale', ...rules, championId: 'fenn', sigils: ['zephyr', 'sear'] });
      h.service.disconnect(a);
      const back = h.connect(2, 'alice', false, a.accountId);
      expect(h.service.soloResume(a.accountId)).toBeUndefined();
      expect(h.service.resumeSolo(back, 'A'.repeat(16))).toBe(false);
      expect(h.service.rejoin(back)).toBe(true);
      expect(h.last(back.id, 'match_start')!.royale).toMatchObject({ ...rules, resumed: true });
    }
  });
});

describe('leaving and coming back', () => {
  it('a dropped connection leaves the seat to a bot, held for its owner', () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    h.enter(a);
    const self = h.last(1, 'match_start')!.selfUnitId;
    const sim = h.fake.sims[0]!;
    const entry = h.service.matches.get(a.matchId!)!;
    const open = entry.match.openBotSeats;
    h.service.disconnect(a);
    expect(sim.policies.has(self)).toBe(true);
    expect(entry.match.openBotSeats).toBe(open);
    expect(h.seats.at(-1)?.how).toBe('closed');
    // Back on a new socket: hello claims the seat.
    const again = h.connect(3, 'alice');
    (again as { accountId: number }).accountId = 1;
    expect(h.service.rejoin(again)).toBe(true);
    expect(h.last(3, 'match_start')?.selfUnitId).toBe(self);
    expect(h.last(3, 'match_start')?.royale?.resumed).toBe(true);
    expect(sim.policies.has(self)).toBe(false);
  });

  it('a Leave said on a new socket while the link was down holds the champion no longer', () => {
    const logs: string[] = [];
    const h = harness({ log: (l) => logs.push(l) });
    const a = h.connect(1, 'alice');
    h.enter(a);
    const self = h.last(1, 'match_start')!.selfUnitId;
    const sim = h.fake.sims[0]!;
    h.service.disconnect(a);
    // The page left from its pause menu while dialing: one socket says
    // leave alone, with no hello first.
    const bye = h.connect(3, 'alice');
    (bye as { accountId: number }).accountId = 1;
    // A plain leave from another tab (a 5v5 queue, a lobby) holds on.
    const other = h.connect(5, 'alice');
    (other as { accountId: number }).accountId = 1;
    expect(h.say(other, { t: 'leave' })).toBe(false);
    expect(logs.filter((l) => l.endsWith('left while away'))).toHaveLength(0);
    // Not answered as the royale's own: the server's other queues hear it too.
    expect(h.say(bye, { t: 'leave', away: true })).toBe(false);
    expect(logs.filter((l) => l.endsWith('alice left while away'))).toHaveLength(1);
    // The bot plays on, and the next Play enters afresh: no held champion to
    // claim, so no reconnection.
    expect(sim.policies.has(self)).toBe(true);
    const next = h.connect(4, 'alice');
    (next as { accountId: number }).accountId = 1;
    expect(h.service.rejoin(next)).toBe(false);
    h.enter(next);
    expect(h.last(4, 'match_start')).toBeDefined();
    expect(logs.filter((l) => l.includes('reconnected'))).toHaveLength(0);
    // A second leave with nothing held logs nothing more.
    h.say(bye, { t: 'leave', away: true });
    expect(logs.filter((l) => l.endsWith('left while away'))).toHaveLength(1);
  });

  it('a Leave said away before the old socket is seen to close holds nothing at that close', () => {
    const logs: string[] = [];
    const h = harness({ log: (l) => logs.push(l) });
    const a = h.connect(1, 'alice');
    h.enter(a);
    // The link went quiet: the server still thinks the old socket plays.
    const bye = h.connect(3, 'alice');
    (bye as { accountId: number }).accountId = 1;
    expect(h.say(bye, { t: 'leave', away: true })).toBe(false);
    h.service.disconnect(a);
    expect(logs.filter((l) => l.endsWith('alice left while away'))).toHaveLength(1);
    const next = h.connect(4, 'alice');
    (next as { accountId: number }).accountId = 1;
    expect(h.service.rejoin(next)).toBe(false);
    // The mark is spent: a later drop in a new match is held as ever.
    h.enter(next);
    h.service.disconnect(next);
    const back = h.connect(6, 'alice');
    (back as { accountId: number }).accountId = 1;
    expect(h.service.rejoin(back)).toBe(true);
  });

  it('One life: a champion that fell while its person was away hands back its result on return', () => {
    const logs: string[] = [];
    const h = harness({ log: (l) => logs.push(l) });
    const a = h.connect(1, 'alice');
    h.enter(a, 'one_life');
    h.runTo(DROP_S + 1);
    const sim = h.fake.sims[0]!;
    const self = h.last(1, 'match_start')!.selfUnitId;
    const killer = [...sim.units.values()].find((u) => u.kind === 'champion' && u.id !== self)!;
    h.service.disconnect(a);
    // The fall comes while the link is down: nobody is there to hear it.
    sim.takedown(self, killer.id);
    h.step(1);
    expect(h.to(1, 'royale_result')).toHaveLength(0);
    // Back on a new socket (hello): the champion, then its result on the next step.
    const again = h.connect(3, 'alice');
    (again as { accountId: number }).accountId = 1;
    expect(h.service.rejoin(again)).toBe(true);
    expect(logs.filter((l) => l.endsWith('alice reconnected after their fall'))).toHaveLength(1);
    h.step(1);
    expect(h.to(3, 'royale_result')).toHaveLength(1);
    expect(h.last(3, 'royale_result')).toMatchObject({ v: 'one_life' });
    // Its fall comes first in a snapshot, and the result is told once.
    const mine = h.sent.filter((s) => s.to === 3).map((s) => s.msg.t);
    expect(mine.indexOf('snap')).toBeLessThan(mine.indexOf('royale_result'));
    h.step(5);
    expect(h.to(3, 'royale_result')).toHaveLength(1);
    // Play again from the end card enters a new match, as for any fall.
    h.enter(again, 'one_life');
    expect(h.fake.sims).toHaveLength(2);
  });

  it('One life: a result already told holds nothing when the socket closes', () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    h.enter(a, 'one_life');
    h.runTo(DROP_S + 1);
    const sim = h.fake.sims[0]!;
    const self = h.last(1, 'match_start')!.selfUnitId;
    const killer = [...sim.units.values()].find((u) => u.kind === 'champion' && u.id !== self)!;
    sim.takedown(self, killer.id);
    h.step(1);
    expect(h.to(1, 'royale_result')).toHaveLength(1);
    h.service.disconnect(a);
    const again = h.connect(3, 'alice');
    (again as { accountId: number }).accountId = 1;
    expect(h.service.rejoin(again)).toBe(false);
    h.step(5);
    expect(h.to(3, 'royale_result')).toHaveLength(0);
  });

  it('a page dialing back in mid-match (hello, then its enter) keeps the champion it took back', () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    h.enter(a, 'one_life');
    const self = h.last(1, 'match_start')!.selfUnitId;
    const matchId = a.matchId;
    h.service.disconnect(a);
    const again = h.connect(3, 'alice');
    (again as { accountId: number }).accountId = 1;
    expect(h.service.rejoin(again)).toBe(true);
    // The same pick entered again on the new socket: no walk-out, no new place.
    h.enter(again, 'one_life');
    expect(again.matchId).toBe(matchId);
    expect(h.to(3, 'match_start')).toHaveLength(1);
    expect(h.last(3, 'match_start')?.selfUnitId).toBe(self);
    // The enter alone claims it too, when hello found nothing yet.
    h.service.disconnect(again);
    const third = h.connect(4, 'alice');
    (third as { accountId: number }).accountId = 1;
    h.enter(third, 'one_life');
    expect(third.matchId).toBe(matchId);
    expect(h.last(4, 'match_start')?.selfUnitId).toBe(self);
  });

  it('checks a held seat without spending it and lets it expire between ticks', () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    h.enter(a);
    expect(h.service.reserved(a.accountId)).toBe(false);
    h.service.disconnect(a);
    expect(h.service.reserved(a.accountId)).toBe(true);
    expect(h.service.reserved(a.accountId + 1)).toBe(false);
    h.advance(ROYALE_REJOIN_GRACE_MS);
    expect(h.service.reserved(a.accountId)).toBe(true);
    const back = h.connect(2, 'alice', false, a.accountId);
    expect(h.service.rejoin(back)).toBe(true);
    expect(h.service.reserved(a.accountId)).toBe(false);
    h.service.disconnect(back);
    h.advance(ROYALE_REJOIN_GRACE_MS + 1);
    expect(h.service.reserved(a.accountId)).toBe(false);
    expect(h.service.rejoin(h.connect(3, 'alice', false, a.accountId))).toBe(false);
  });

  it('a seat held for nobody after the grace, and a match nobody returns to, go', () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    h.enter(a);
    h.service.disconnect(a);
    h.advance(ROYALE_REJOIN_GRACE_MS + 1);
    h.step(1);
    expect(h.service.matches.size).toBe(0);
    expect(h.service.rejoin(h.connect(1, 'alice'))).toBe(false);
  });

  it('a match whose tick keeps failing closes and lets every person in it go', () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    const b = h.connect(2, 'bob');
    h.enter(a);
    h.enter(b);
    expect(b.matchId).toBe(a.matchId);
    h.fake.sims[0]!.tick = () => {
      throw new Error('broken sim');
    };
    h.step(ROYALE_MAX_FAILURES);
    expect(h.service.matches.size).toBe(1);
    h.step(1);
    expect(h.service.matches.size).toBe(0);
    for (const c of [a, b]) {
      expect(h.last(c.id, 'match_end')).toBeDefined();
      expect(c.matchId).toBeNull();
      expect(h.service.playing(c.accountId)).toBe(false);
    }
    // Free to play again: entering seats them on a new match.
    expect(h.enter(a)).toBe(true);
    expect(a.matchId).not.toBeNull();
    expect(h.fake.sims).toHaveLength(2);
  });

  it('leaving from the menu hands the champion to a bot for good', () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    const b = h.connect(2, 'bob');
    h.enter(a);
    h.enter(b);
    const self = h.last(1, 'match_start')!.selfUnitId;
    const sim = h.fake.sims[0]!;
    h.say(a, { t: 'leave' });
    expect(a.matchId).toBeNull();
    expect(sim.policies.has(self)).toBe(true);
    expect(h.last(2, 'player_left')?.name).toBe('alice');
    expect(h.service.rejoin(a)).toBe(false);
    // Bob still plays; the first person's seat is anyone's to take now.
    const c = h.connect(3, 'carol');
    h.enter(c, 'respawn', 'fenn');
    expect(h.last(3, 'match_start')?.selfUnitId).toBe(self);
  });

  // One account in two matches at once, on two sockets: a seat holds for
  // its owner only while the owner may still claim it. Entering no longer
  // reaches this (a second tab is refused), so the socket takes the account
  // once seated; forget stays the guard.
  const twoMatches = () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    const b = h.connect(5, 'alice');
    h.enter(a, 'respawn');
    h.enter(b, 'one_life');
    (b as { accountId: number }).accountId = 1;
    const first = h.service.matches.get(a.matchId!)!;
    expect(b.matchId).not.toBe(a.matchId);
    return { h, a, b, first };
  };

  it('a second dropped seat frees the first one for a newcomer', () => {
    const { h, a, b, first } = twoMatches();
    const open = first.match.openBotSeats;
    h.service.disconnect(a);
    expect(first.match.openBotSeats).toBe(open);
    h.service.disconnect(b);
    expect(first.match.openBotSeats).toBe(open + 1);
  });

  it('leaving the other match from the menu frees the dropped seat too', () => {
    const { h, a, b, first } = twoMatches();
    const open = first.match.openBotSeats;
    h.service.disconnect(a);
    h.say(b, { t: 'leave' });
    expect(first.match.openBotSeats).toBe(open + 1);
  });
});

describe('the seat changing hands on the wire', () => {
  it('sends the seat identity again with the new name and bot mark', () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    h.enter(a);
    h.runTo(DROP_S + 1);
    const sim = h.fake.sims[0]!;
    const self = h.last(1, 'match_start')!.selfUnitId;
    const other = [...sim.units.values()].find((u) => u.kind === 'champion' && u.id !== self)!;
    other.pos = near(sim.units.get(self)!.pos as never, 3);
    h.step(1);
    const seen = h.last(1, 'snap')!.units.find((u) => u.i === other.id)!;
    expect(seen.b).toBe(1);
    const b = h.connect(2, 'bob');
    h.enter(b, 'respawn', other.championId ?? 'fenn');
    expect(h.last(2, 'match_start')?.selfUnitId).toBe(other.id);
    h.step(1);
    const again = h.last(1, 'snap')!.units.find((u) => u.i === other.id)!;
    expect(again).toMatchObject({ k: 'champion', n: 'bob' });
    expect(again.b).toBeUndefined();
  });
});

describe('a seat changing hands, told to the match', () => {
  // A mirror of the match as a person's tab holds it (src/net/client_world.ts).
  const mirror = (h: ReturnType<typeof harness>, id: number): ClientWorld => {
    const world = new ClientWorld(
      () => undefined,
      starOrchard().map,
      null,
      () => 0,
    );
    for (const s of h.sent) if (s.to === id) world.applyServer(s.msg);
    return world;
  };
  // Steps to a tick off the scoreboard's own cadence, so a scoreboard sent
  // on the next one is the seat change's.
  const offCadence = (h: ReturnType<typeof harness>): void => {
    const sim = h.fake.sims.at(-1)!;
    while (sim.tickCount % ROYALE_SCORE_EVERY_TICKS !== ROYALE_SCORE_EVERY_TICKS / 2) h.step(1);
  };

  it('tells everyone else in the match who dropped in, by name, never the joiner', () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    const c = h.connect(3, 'carol', true);
    h.enter(a);
    h.enter(c);
    h.step(5);
    const b = h.connect(2, 'Wanderer 3433', true);
    h.enter(b);
    const team = h.last(2, 'match_start')!.team;
    for (const id of [1, 3]) {
      expect(h.last(id, 'player_joined')).toEqual({
        t: 'player_joined',
        name: 'Wanderer 3433',
        team,
      });
    }
    // Carol heard of nobody before; the joiner hears of nobody at all.
    expect(h.to(3, 'player_joined')).toHaveLength(1);
    expect(h.to(2, 'player_joined')).toEqual([]);
    // The name shown and the seat's team: no id, no account, no Guest key.
    const told = JSON.stringify(h.last(1, 'player_joined'));
    expect(told).not.toMatch(/-2\b|clientId|owner|accountId|unitId/);
  });

  it('sends the scoreboard at once, the seat named for its person with no bot mark', () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    h.enter(a);
    offCadence(h);
    const b = h.connect(2, 'bob');
    h.enter(b);
    const seatId = h.last(2, 'match_start')!.selfUnitId;
    const before = h.to(1, 'score').length;
    h.step(1);
    expect(h.to(1, 'score').length).toBe(before + 1);
    const row = h.last(1, 'score')!.rows.find((r) => r.unitId === seatId)!;
    expect(row.player).toBe('bob');
    expect(row.b).toBeUndefined();
    // The tab already in reads the seat as a person's: the mark is gone.
    expect(mirror(h, 1).seat(seatId)).toEqual({ name: 'bob', bot: false });
  });

  it('tells the others when the person leaves, and the bot mark comes back', () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    const b = h.connect(2, 'bob');
    h.enter(a);
    h.enter(b);
    h.step(1);
    const seatId = h.last(2, 'match_start')!.selfUnitId;
    expect(mirror(h, 1).seat(seatId)?.bot).toBe(false);
    offCadence(h);
    h.say(b, { t: 'leave' });
    expect(h.last(1, 'player_left')).toEqual({
      t: 'player_left',
      name: 'bob',
      team: h.last(2, 'match_start')!.team,
    });
    h.step(1);
    expect(h.last(1, 'score')!.rows.find((r) => r.unitId === seatId)?.b).toBe(1);
    expect(mirror(h, 1).seat(seatId)).toEqual({ name: 'bob', bot: true });
  });

  it('tells the others of a dropped connection and of its return, never the one returning', () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    const b = h.connect(2, 'bob');
    h.enter(a);
    h.enter(b);
    h.step(1);
    h.service.disconnect(b);
    expect(h.last(1, 'player_left')?.name).toBe('bob');
    const again = h.connect(4, 'bob');
    (again as { accountId: number }).accountId = 2;
    expect(h.service.rejoin(again)).toBe(true);
    expect(h.last(1, 'player_back')).toMatchObject({ t: 'player_back', name: 'bob' });
    expect(h.to(4, 'player_back')).toEqual([]);
    expect(h.to(4, 'player_left')).toEqual([]);
  });

  it('tells nobody once the match is over', () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    const b = h.connect(2, 'bob');
    h.enter(a, 'one_life');
    h.enter(b, 'one_life');
    h.runTo(Number.POSITIVE_INFINITY);
    const entry = [...h.service.matches.values()][0]!;
    expect(entry.match.over).toBe(true);
    expect(entry.match.players.has(2)).toBe(true);
    h.say(b, { t: 'leave' });
    expect(entry.match.players.has(2)).toBe(false);
    expect(h.to(1, 'player_left')).toEqual([]);
  });

  it('tells nobody of a One life seat out for good: no bot plays it on', () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    const b = h.connect(2, 'bob');
    const c = h.connect(3, 'carol');
    h.enter(a, 'one_life');
    h.enter(b, 'one_life');
    h.enter(c, 'one_life');
    h.runTo(DROP_S + 1);
    const sim = h.fake.sims[0]!;
    const bob = h.last(2, 'match_start')!.selfUnitId;
    const carol = h.last(3, 'match_start')!.selfUnitId;
    sim.takedown(bob, h.last(1, 'match_start')!.selfUnitId);
    sim.takedown(carol, h.last(1, 'match_start')!.selfUnitId);
    h.step(1);
    const entry = [...h.service.matches.values()][0]!;
    expect(entry.match.over).toBe(false);
    // Bob, out, plays again: his old match hears nothing of it.
    h.enter(b, 'one_life');
    // Carol, out and told, closes the tab and comes back within the grace:
    // nothing was held for her.
    h.service.disconnect(c);
    const again = h.connect(4, 'carol');
    (again as { accountId: number }).accountId = 3;
    expect(h.service.rejoin(again)).toBe(false);
    expect(h.to(1, 'player_left')).toEqual([]);
    expect(h.to(1, 'player_back')).toEqual([]);
  });
});

describe('the match kept running for the next visitor', () => {
  it('starts none by itself unless the server asks for it', () => {
    const h = harness();
    h.step(5);
    expect(h.service.matches.size).toBe(0);
    expect(h.service.presence()).toEqual({
      playing: 0,
      soloPlaying: 0,
      joinable: false,
      endsInS: null,
    });
  });

  it('presence counts only the humans in the Solo Respawn a newcomer would enter', () => {
    const h = harness();
    h.enter(h.connect(1, 'one'), 'one_life');
    for (const c of [3, 5] as const) {
      h.say(h.connect(c, `crew${c}`), {
        t: 'royale',
        v: 'respawn',
        c,
        championId: 'dain',
        sigils: ['zephyr', 'sear'],
      });
    }
    expect(h.service.presence()).toEqual({
      playing: 3,
      soloPlaying: 0,
      joinable: false,
      endsInS: null,
    });
    const a = h.connect(7, 'alice');
    const b = h.connect(8, 'bob');
    h.enter(a);
    expect(h.service.presence()).toMatchObject({ playing: 4, soloPlaying: 1, joinable: true });
    h.enter(b);
    expect(b.matchId).toBe(a.matchId);
    expect(h.service.presence()).toMatchObject({ playing: 5, soloPlaying: 2 });
    h.service.disconnect(b);
    expect(h.service.presence()).toMatchObject({ playing: 4, soloPlaying: 1 });
  });

  it('presence moves both the count and the clock when an older Solo stops taking people', () => {
    const h = harness({ standing: true });
    h.enter(h.connect(1, 'alice'));
    h.enter(h.connect(2, 'bob'));
    const old = h.fake.sims[0]!;
    old.time = old.royale.endsAt - JOIN_UNTIL_END_S;
    expect(h.service.presence()).toEqual({
      playing: 2,
      soloPlaying: 0,
      joinable: false,
      endsInS: null,
    });
    const c = h.connect(3, 'carol');
    h.enter(c);
    expect(h.service.presence()).toEqual({
      playing: 3,
      soloPlaying: 1,
      joinable: true,
      endsInS: DROP_S + PLAY_S,
    });
    h.say(c, { t: 'leave' });
    expect(h.service.presence()).toMatchObject({ playing: 2, soloPlaying: 0, joinable: true });

    // Give both matches room again. The older, busier Solo is the one
    // the next visitor actually joins.
    old.time = DROP_S + 60;
    old.royale.stage = 'play';
    expect(h.service.presence()).toMatchObject({ soloPlaying: 2, endsInS: PLAY_S - 60 });
    const visitor = h.connect(4, 'visitor');
    h.enter(visitor);
    expect(h.service.matches.get(visitor.matchId!)?.match.sim).toBe(old);
  });

  it('runs a Respawn match with the house bots in every seat, and a visitor drops into it', () => {
    const h = harness({ standing: true });
    h.step(1);
    expect(h.service.matches.size).toBe(1);
    const [entry] = [...h.service.matches.values()];
    expect(entry!.match.variant).toBe('respawn');
    expect(entry!.match.players.size).toBe(0);
    // The landing's line: a match to drop into and its clock; nobody is
    // counted, the house bots never are.
    const p = h.service.presence();
    expect(p.playing).toBe(0);
    expect(p.soloPlaying).toBe(0);
    expect(p.joinable).toBe(true);
    expect(p.endsInS).toBeGreaterThan(PLAY_S - 5);
    h.runTo(DROP_S + 30);
    const a = h.connect(1, 'alice', true);
    h.enter(a);
    expect(h.service.matches.size).toBe(1);
    expect(h.last(1, 'match_start')?.dropIn).toBe(true);
    expect(h.service.presence()).toMatchObject({ playing: 1, soloPlaying: 1 });
  });

  it('plays on when the visitor leaves, and keeps no replay of a match nobody played', () => {
    const h = harness({ standing: true });
    h.step(1);
    const a = h.connect(1, 'alice', true);
    h.enter(a);
    h.say(a, { t: 'leave' });
    h.advance(ROYALE_REJOIN_GRACE_MS + 1000);
    h.step(2);
    expect(h.service.matches.size).toBe(1);
    expect([...h.service.matches.values()][0]!.match.players.size).toBe(0);
    // A match the bots played alone, to its end: no replay, and the next.
    const b = harness({ standing: true });
    b.step(1);
    const first = [...b.service.matches.keys()][0]!;
    b.runTo(DROP_S + PLAY_S + 1);
    b.step(2);
    expect(b.replays.size).toBe(0);
    expect(b.service.matches.has(first)).toBe(false);
    expect(b.service.matches.size).toBe(1);
  });

  it('outlives a Respawn end: the person goes, and the next match takes them with an Arrival', () => {
    const h = harness({ standing: true });
    h.step(1);
    const first = [...h.service.matches.keys()][0]!;
    const a = h.connect(1, 'alice', true);
    h.enter(a, 'respawn', 'torv');
    expect(a.matchId).toBe(first);
    const sim = h.fake.sims[0]!;
    // Played to the end, an order now and then.
    while (sim.royale.stage !== 'over') {
      h.step(1);
      if (sim.tickCount % 400 === 0) h.say(a, { t: 'stop' });
    }
    h.step(1);
    expect(h.last(1, 'royale_result')).toMatchObject({ v: 'respawn' });
    expect(h.last(1, 'match_end')).toBeDefined();
    expect(h.to(1, 'match_start')).toHaveLength(1);
    expect(a.matchId).toBeNull();
    // The match kept for visitors runs on, nobody moved into it.
    expect(h.service.matches.has(first)).toBe(false);
    expect(h.service.matches.size).toBe(1);
    const [standing] = [...h.service.matches.values()];
    expect(standing!.match.players.size).toBe(0);
    expect(h.service.presence().joinable).toBe(true);
    // Play the next match: a drop in, the champion arriving fresh.
    const arrived: number[] = [];
    const next = h.fake.sims[1]!;
    next.beginArrival = (id: number) => {
      arrived.push(id);
    };
    h.enter(a, 'respawn', 'torv');
    const start = h.last(1, 'match_start')!;
    expect(start.dropIn).toBe(true);
    expect(start.royale).not.toHaveProperty('resumed');
    expect(a.matchId).toBe(standing!.match.id);
    expect(arrived).toEqual([start.selfUnitId]);
    expect(next.units.get(start.selfUnitId)?.championId).toBe('torv');
    // And one is always open after it ends in turn.
    while (next.royale.stage !== 'over') h.step(1);
    h.step(1);
    expect(h.service.presence().joinable).toBe(true);
    expect(h.last(1, 'match_end')).toBeDefined();
    expect(h.to(1, 'match_start')).toHaveLength(2);
  });

  it('opens the next one when the running one stops taking people', () => {
    const h = harness({ standing: true });
    h.step(1);
    const first = [...h.service.matches.keys()][0]!;
    h.runTo(DROP_S + PLAY_S - JOIN_UNTIL_END_S + 1);
    h.step(1);
    expect(h.service.matches.size).toBe(2);
    expect(h.service.matches.has(first)).toBe(true);
    expect(h.service.presence().joinable).toBe(true);
  });
});

describe('the champion picked', () => {
  it('is the champion played for every available Guest pick, fresh or dropping in', () => {
    // A playtest (2026-10-03): a Guest who picked Dain, then Elowen, played
    // Torv, the first of the 5v5's starters; and a person dropping into a
    // running match played whatever the bot's seat held.
    for (const c of CHAMPION_LIST) {
      for (const standing of [false, true]) {
        const h = harness({ standing });
        h.step(1);
        const a = h.connect(1, 'alice', true);
        h.say(a, {
          t: 'royale',
          v: 'respawn',
          championId: c.id,
          sigils: ['zephyr', 'sear'],
          skin: 1,
        });
        const start = h.last(1, 'match_start')!;
        const entry = [...h.service.matches.values()].find((e) => e.match.players.has(1))!;
        const u = entry.match.sim.units.get(start.selfUnitId)!;
        const how = standing ? 'dropping in' : 'fresh';
        expect(`${c.id} ${how}: ${u.championId}`).toBe(`${c.id} ${how}: ${c.id}`);
        expect(start.dropIn === true).toBe(standing);
        expect(start.royale).not.toHaveProperty('resumed');
        expect(u.sigils).toEqual(['zephyr', 'sear']);
        expect(u.skin).toBe(clampSkin(c.id, 1));
      }
    }
  });

  it.each(['public', 'link'])('resumes the replacement champion after a %s entry', (via) => {
    const h = harness({ standing: true });
    h.step(1);
    h.runTo(DROP_S + 1);
    const sim = h.fake.sims[0]!;
    const copies = [...sim.units.values()].filter((u) => u.championId === 'dain');
    expect(copies.length).toBeGreaterThan(1);
    const holders = copies.map((_, i) => {
      const c = h.connect(i + 1, `holder ${i}`);
      h.enter(c, 'respawn', 'dain');
      expect(sim.units.get(h.last(c.id, 'match_start')!.selfUnitId)?.championId).toBe('dain');
      return c;
    });
    const host = holders[0]!;
    const key = h.last(host.id, 'match_start')!.soloKey!;
    const pick = { championId: 'dain', sigils: ['zephyr', 'sear'] as [string, string], skin: 0 };
    const player = h.connect(copies.length + 1, 'player');
    h.say(player, royaleEnterMsg('respawn', pick, via === 'link' ? key : undefined));
    const first = h.last(player.id, 'match_start')!;
    expect(player.matchId).toBe(host.matchId);
    expect(first.dropIn).toBe(true);
    expect(first.joinedByLink === true).toBe(via === 'link');
    expect(first.royale).not.toHaveProperty('resumed');
    const actual = sim.units.get(first.selfUnitId)!.championId!;
    expect(actual).not.toBe('dain');

    // The original pick is free again, but the owner has a reservation.
    h.service.disconnect(player);
    h.say(holders.at(-1)!, { t: 'leave' });
    const back = h.connect(player.id + 1, 'player', false, player.accountId);
    const other = CHAMPION_LIST.find((c) => c.id !== actual && c.id !== 'dain')!;
    h.say(back, royaleEnterMsg('respawn', { ...pick, championId: other.id }, key));
    const resumed = h.last(back.id, 'match_start')!;
    expect(back.matchId).toBe(host.matchId);
    expect(resumed.selfUnitId).toBe(first.selfUnitId);
    expect(sim.units.get(resumed.selfUnitId)!.championId).toBe(actual);
    expect(resumed.royale).toMatchObject({ resumed: true });
    expect(resumed.royale).not.toHaveProperty('resumedPoints');
    expect(resumed).not.toHaveProperty('dropIn');
    expect(resumed).not.toHaveProperty('joinedByLink');
    expect(h.fake.sims).toHaveLength(1);
  });
});

describe('Crews (ADR 0034)', () => {
  const enterCrew = (
    h: ReturnType<typeof harness>,
    c: RoyaleClient,
    crew: 3 | 5,
    v: 'respawn' | 'one_life' = 'respawn',
  ) =>
    h.say(c, { t: 'royale', v, championId: 'fenn', sigils: ['zephyr', 'sear'], skin: 1, c: crew });

  it('starts a match of Trios with sixteen crews of three, its size on the start', () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    enterCrew(h, a, 3);
    const start = h.last(1, 'match_start')!;
    expect(start.royale).toEqual({ v: 'respawn', seats: 48, c: 3 });
    expect(start.teams).toBe(16);
    expect(start.team).toBe(0);
    const picks = h.fake.picks[0]!;
    expect(picks).toHaveLength(48);
    expect(picks.map((p) => p.team).slice(0, 7)).toEqual([0, 0, 0, 1, 1, 1, 2]);
    expect(h.fake.sims[0]!.royale.crew).toBe(3);
  });

  it("puts the next person of the same size in the first person's crew, apart from Solo", () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    enterCrew(h, a, 5);
    h.step(10);
    const b = h.connect(2, 'bob');
    enterCrew(h, b, 5);
    const sa = h.last(1, 'match_start')!;
    const sb = h.last(2, 'match_start')!;
    expect(sb.dropIn).toBe(true);
    expect(h.fake.sims).toHaveLength(1);
    expect(sb.team).toBe(sa.team);
    expect(sb.royale?.c).toBe(5);
    // Solo and Trios are other matches.
    const c = h.connect(3, 'carol');
    h.enter(c);
    expect(h.last(3, 'match_start')!.royale).toEqual({ v: 'respawn', seats: ROYALE_SEATS });
    const d = h.connect(4, 'dan');
    enterCrew(h, d, 3);
    expect(h.last(4, 'match_start')!.royale?.c).toBe(3);
    expect(h.fake.sims).toHaveLength(3);
  });

  it('keeps no match of Crews running for visitors: Play now is Solo Respawn', () => {
    const h = harness({ standing: true });
    h.step(1);
    expect(h.fake.sims).toHaveLength(1);
    expect(h.fake.sims[0]!.royale.crew).toBe(1);
    const a = h.connect(1, 'alice');
    enterCrew(h, a, 3);
    expect(h.last(1, 'match_start')!.dropIn).toBeUndefined();
    expect(h.fake.sims).toHaveLength(2);
    expect(h.service.presence().joinable).toBe(true);
  });

  it('pays a takedown once with a crewmate on, twice with a person on another crew', () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    enterCrew(h, a, 3);
    h.step(10);
    const b = h.connect(2, 'bob');
    enterCrew(h, b, 3);
    h.runTo(DROP_S + 1);
    const sim = h.fake.sims[0]!;
    const self = h.last(1, 'match_start')!.selfUnitId;
    const foe = (n: number) =>
      [...sim.units.values()].filter((u) => u.kind === 'champion' && u.team !== 0)[n]!;
    sim.takedown(foe(0).id, self);
    h.step(1);
    expect(h.last(1, 'points')).toMatchObject({ delta: 10, reason: 'kill' });
    // A third person, in another crew: now the takedown doubles.
    const c = h.connect(3, 'carol');
    enterCrew(h, c, 3);
    expect(h.last(3, 'match_start')!.team).toBe(0);
    const d = h.connect(4, 'dan');
    enterCrew(h, d, 3);
    expect(h.last(4, 'match_start')!.team).not.toBe(0);
    sim.takedown(foe(1).id, self);
    h.step(1);
    expect(h.last(1, 'points')).toMatchObject({ delta: 20, reason: 'kill' });
  });

  it("counts a drop-in's time on the end card from its landing", () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    enterCrew(h, a, 3);
    h.runTo(DROP_S + 120);
    const b = h.connect(2, 'bob');
    enterCrew(h, b, 3);
    h.runTo(DROP_S + PLAY_S + 1);
    const result = h.last(2, 'royale_result')!;
    expect(result.crew?.size).toBe(3);
    expect(result.held).toBeGreaterThan(PLAY_S - 125);
    expect(result.held).toBeLessThan(PLAY_S - 115);
  });

  it('reads anything but three or five as Solo', () => {
    const h = harness();
    const a = h.connect(1, 'alice');
    h.say(a, {
      t: 'royale',
      v: 'one_life',
      championId: 'fenn',
      sigils: ['zephyr', 'sear'],
      c: 4 as unknown as 3,
    });
    expect(h.last(1, 'match_start')!.royale).toEqual({ v: 'one_life', seats: ROYALE_SEATS });
  });
});

describe('the earned skin at the door', () => {
  const asked = (skin: number): ClientMsg => ({
    t: 'royale',
    v: 'respawn',
    championId: 'dain',
    sigils: ['zephyr', 'sear'],
    skin,
  });

  it('is refused to a line that has not earned it, and worn by one that has', () => {
    const locked = harness();
    locked.say(locked.connect(1, 'ash'), asked(4));
    expect(locked.fake.picks[0]![0]).toMatchObject({ championId: 'dain', skin: 0 });

    const earned = harness({ wearable: (owner, _champion, skin) => (owner === 1 ? skin : 0) });
    earned.say(earned.connect(1, 'ash'), asked(4));
    expect(earned.fake.picks[0]![0]).toMatchObject({ skin: 4 });

    const host = harness();
    const a = host.connect(1, 'ash');
    host.say(a, {
      t: 'solo_host',
      championId: 'dain',
      sigils: ['zephyr', 'sear'],
      skin: 4,
    } as ClientMsg);
    expect(host.fake.picks[0]?.[0]?.skin ?? 0).toBe(0);
  });
});
