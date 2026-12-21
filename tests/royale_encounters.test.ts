import { describe, expect, it } from 'vitest';
import { RoyaleMatch, type RoyaleMatchOptions, type RoyalePlayer } from '../server/royale_match';
import type { RoyalePerson } from '../server/royale_seats';
import type { RoyaleSimEvent } from '../server/royale_sim';
import { buildSeatReport } from '../server/seat_report';
import type { RoyaleVariant } from '../src/net/royale_wire';
import { BURR_S } from '../src/sim/royale/burr';
import { TICK_RATE } from '../src/sim/types';
import { fakeFactory } from './royale_fake';

function person(clientId: number): RoyalePerson {
  return {
    clientId,
    owner: -clientId,
    name: `Guest ${clientId}`,
    guest: true,
    pick: { championId: 'fenn', sigils: ['zephyr', 'sear'], skin: 0 },
  };
}

function hit(sourceId: number, targetId: number, amount = 30): RoyaleSimEvent {
  return { type: 'damage', sourceId, targetId, amount, dtype: 'physical' };
}

function game(
  people = 3,
  variant: RoyaleVariant = 'respawn',
  crew: 1 | 3 | 5 = 1,
  options: RoyaleMatchOptions = {},
) {
  const fake = fakeFactory();
  const starters = [person(1), person(2), person(3)].slice(0, people);
  const match = new RoyaleMatch(7, 42, variant, starters, fake.factory, 3, crew, options);
  const sim = fake.sims[0]!;
  sim.royale.stage = 'play';
  const tick = (afterTicks: number, ...events: RoyaleSimEvent[]) => {
    sim.tickCount += afterTicks - 1;
    sim.pending.push(...events);
    match.tick();
  };
  const samples = {
    mobile: false,
    country: null,
    browser: 'other',
    system: 'other',
    pings: [],
    gaps: [],
    fps: [],
    quality: null,
  } as const;
  const report = (p: RoyalePlayer) =>
    buildSeatReport({
      at: 1000,
      how: 'closed',
      queue: match.bout ? 'thornfray' : 'royale',
      variant,
      crew: crew === 1 ? undefined : crew,
      guest: p.guest,
      dropIn: p.dropIn,
      stats: p.stats,
      tickCount: sim.tickCount,
      unit: null,
      ...samples,
    });
  return {
    match,
    sim,
    tick,
    report,
    a: match.players.get(1)!,
    b: match.players.get(2)!,
    c: match.players.get(3)!,
  };
}

describe('the five seconds after the first actual Solo return', () => {
  function down() {
    const g = game();
    const { a, b, sim, tick, report } = g;
    expect(report(a).firstReturn).toBeNull();
    sim.takedown(a.unitId, b.unitId);
    sim.royale.burrs.set(a.unitId, { carrierId: b.unitId, until: BURR_S });
    tick(1);
    return g;
  }

  it('distinguishes a live return from a time rounded to five seconds and strips all identifiers', () => {
    const { match, sim, a, b, tick, report } = down();
    match.handleCommand(1, { t: 'move', x: 1, z: 2 });
    match.pickDrop(1, 0, Number.NaN, 0);
    expect(report(a).firstReturn?.picked).toBe(false);
    sim.pickDrop = (id, p) => {
      sim.royale.respawnPicks.set(id, p);
    };
    match.pickDrop(1, 0, 80, 0);
    tick(5 * TICK_RATE, hit(a.unitId, b.unitId));
    const old = report(a);
    expect(old.firstReturn).toEqual({
      picked: true,
      window: 'waiting',
      order: false,
      hit: false,
      rival: false,
      cache: false,
    });
    sim.units.get(a.unitId)!.dead = false;
    tick(1, hit(a.unitId, b.unitId));
    match.handleCommand(1, { t: 'stop' });
    match.handleCommand(1, { t: 'graft', pick: 0 });
    match.handleCommand(1, { t: 'move', x: 0, z: Number.NaN });
    tick(1, hit(a.unitId, a.unitId), hit(a.unitId, b.unitId, 0), hit(b.unitId, a.unitId));
    expect(report(a).firstReturn).toEqual({ ...old.firstReturn, window: 'short' });
    match.handleCommand(1, { t: 'move', x: 1, z: 3 });
    tick(5 * TICK_RATE - 1, hit(a.unitId, b.unitId), {
      type: 'royale_cache',
      unitId: a.unitId,
      cacheId: 1,
    });
    expect(report(a).firstReturn).toEqual({
      picked: true,
      window: 'full',
      order: true,
      hit: true,
      rival: true,
      cache: true,
    });
    expect(old.firstReturn?.window).toBe('waiting');
  });

  it('stops at a second fall on the boundary and never joins across connections', () => {
    const { match, sim, a, b, c, tick, report } = down();
    sim.units.get(a.unitId)!.dead = false;
    tick(100);
    sim.takedown(a.unitId, c.unitId);
    tick(100, hit(a.unitId, c.unitId));
    sim.units.get(a.unitId)!.dead = false;
    tick(100, hit(a.unitId, b.unitId));
    match.handleCommand(1, { t: 'attack_move', x: 5, z: 4 });
    expect(report(a).firstReturn).toEqual({
      picked: false,
      window: 'fell',
      order: false,
      hit: true,
      rival: false,
      cache: false,
    });
    match.leave(1, true);
    const back = match.rejoin({ ...person(1), clientId: 7 }, a.unitId)!;
    expect(report(back).firstReturn).toBeNull();
  });

  it('ignores a replacement, recognizes a settled mark and freezes a full window', () => {
    for (const settled of [false, true]) {
      const { sim, a, b, tick, report } = down();
      sim.units.get(a.unitId)!.dead = false;
      tick(100);
      sim.royale.burrs.delete(a.unitId);
      const payout: RoyaleSimEvent = {
        type: 'contact',
        unitId: a.unitId,
        targetId: b.unitId,
        cue: 'revenge',
      };
      tick(2, hit(a.unitId, b.unitId), ...(settled ? [payout] : []));
      expect(report(a).firstReturn?.rival).toBe(settled);
      tick(98);
      tick(1, { type: 'royale_cache', unitId: a.unitId, cacheId: 1 });
      expect(report(a).firstReturn?.cache).toBe(false);
    }
  });
});

describe('human encounters in Solo Respawn seat reports', () => {
  it('times overlap and damage from each connection, excluding bots, self hits and zero damage', () => {
    const { match, tick, report, a } = game(1);
    tick(TICK_RATE, hit(match.unitIds[1]!, a.unitId));
    expect(report(a)).toMatchObject({
      firstHurtS: 1,
      firstPeerS: null,
      firstHumanContactS: null,
      firstHumanExchangeS: null,
    });
    const b = match.takeBotSeat(person(2))!;
    const bot = match.unitIds.find((id) => id !== a.unitId && id !== b.unitId)!;
    tick(
      TICK_RATE,
      hit(a.unitId, bot),
      hit(bot, b.unitId),
      hit(a.unitId, a.unitId),
      hit(a.unitId, b.unitId, 0),
    );
    expect(report(a)).toMatchObject({ firstPeerS: 1, firstHumanContactS: null });
    expect(report(b)).toMatchObject({ firstPeerS: 0, firstHumanContactS: null });
    tick(TICK_RATE, hit(a.unitId, b.unitId));
    expect(report(a).firstHumanContactS).toBe(3);
    expect(report(b).firstHumanContactS).toBe(2);
    tick(TICK_RATE, hit(b.unitId, a.unitId));
    expect(report(a).firstHumanExchangeS).toBe(4);
    expect(report(b)).toEqual({
      ...report({ ...b, stats: { ...b.stats, human: undefined } }),
      firstReturn: null,
      firstGraftS: null,
      firstPeerS: 0,
      firstHumanContactS: 2,
      firstHumanExchangeS: 3,
    });
  });

  it('requires the same pair, includes exactly five seconds and keeps each first exchange', () => {
    const { tick, report, a, b, c } = game();
    tick(TICK_RATE, hit(a.unitId, b.unitId));
    tick(TICK_RATE, hit(b.unitId, c.unitId), hit(c.unitId, a.unitId));
    for (const p of [a, b, c]) expect(report(p).firstHumanExchangeS).toBeNull();
    tick(4 * TICK_RATE, hit(b.unitId, a.unitId));
    expect(report(a).firstHumanExchangeS).toBe(6);
    expect(report(b).firstHumanExchangeS).toBe(6);
    expect(report(c).firstHumanExchangeS).toBeNull();
    tick(TICK_RATE, hit(a.unitId, c.unitId));
    expect(report(a).firstHumanExchangeS).toBe(6);
    expect(report(c).firstHumanExchangeS).toBe(7);
  });

  it('uses distinct ticks before rounding, even when both seats hit again on the same tick', () => {
    const { tick, report, a, b } = game();
    const ab = hit(a.unitId, b.unitId);
    const ba = hit(b.unitId, a.unitId);
    tick(TICK_RATE, ab, ba);
    expect(report(a).firstHumanExchangeS).toBeNull();
    tick(5 * TICK_RATE + 1, ab);
    expect(report(b).firstHumanExchangeS).toBeNull();
    tick(1, ab, ab, ba);
    expect(report(a).firstHumanExchangeS).toBe(6.1);
  });

  it('times only the first accepted Graft on the current connection', () => {
    const { match, tick, report, a } = game();
    const send = () => match.handleCommand(a.clientId, { t: 'graft', pick: 0 });
    send(); // Fake sim refuses.
    expect(report(a)).toMatchObject({ firstGraftS: null, kinds: { graft: 1 } });
    tick(TICK_RATE);
    match.sim.pickGraft = () => true;
    send();
    tick(TICK_RATE);
    send();
    expect(report(a)).toMatchObject({ firstGraftS: 1, kinds: { graft: 3 } });
    match.leave(a.clientId, true);
    tick(TICK_RATE);
    const back = match.rejoin({ ...person(1), clientId: 7 }, a.unitId)!;
    expect(report(back).firstGraftS).toBeNull();
    match.handleCommand(7, { t: 'graft', pick: 1 });
    expect(report(back).firstGraftS).toBe(0);
  });

  it('forgets both directions on disconnect and replacement, preserving unrelated pairs', () => {
    const { match, tick, report, a, b, c } = game();
    const ab = hit(a.unitId, b.unitId);
    const ba = hit(b.unitId, a.unitId);
    tick(TICK_RATE, ab, hit(a.unitId, c.unitId));
    match.leave(b.clientId, true);
    tick(TICK_RATE, ba);
    const back = match.rejoin({ ...person(2), clientId: 7 }, b.unitId)!;
    expect(report(back)).toMatchObject({ firstPeerS: 0, firstHumanContactS: null });
    tick(TICK_RATE, ba);
    expect(report(a).firstHumanExchangeS).toBeNull();
    expect(report(back).firstHumanExchangeS).toBeNull();
    match.leave(back.clientId, false);
    const next = match.takeBotSeat(person(8))!;
    expect(next.unitId).toBe(b.unitId);
    tick(TICK_RATE, ab, hit(c.unitId, a.unitId));
    expect(report(next)).toMatchObject({ firstHumanContactS: 1, firstHumanExchangeS: null });
    expect(report(c).firstHumanExchangeS).toBe(4);
    tick(TICK_RATE, ba);
    expect(report(next).firstHumanExchangeS).toBe(2);
    expect(report(b).firstHumanExchangeS).toBeNull();
  });

  it('omits all three fields in One life, Crews and Thornfray bouts', () => {
    const bout = game(3, 'respawn', 1, {
      bout: {
        matchSeed: 42,
        index: 1,
        kind: 'fall',
        region: 'open',
        prize: null,
        pendingPrize: [],
        grafts: [],
        guestsOnly: true,
      },
    });
    for (const { report, a } of [game(3, 'one_life'), game(3, 'respawn', 3), bout]) {
      expect(a.stats.human).toBeUndefined();
      expect(report(a)).not.toHaveProperty('firstPeerS');
      expect(report(a)).not.toHaveProperty('firstReturn');
      expect(report(a)).not.toHaveProperty('firstGraftS');
      expect(report(a)).not.toHaveProperty('firstHumanContactS');
      expect(report(a)).not.toHaveProperty('firstHumanExchangeS');
    }
  });
});
