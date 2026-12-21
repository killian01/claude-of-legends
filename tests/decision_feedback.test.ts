import { describe, expect, it } from 'vitest';
import { royaleFactory } from '../server/royale_build';
import { RoyaleMatch } from '../server/royale_match';
import type { RoyalePerson } from '../server/royale_seats';
import { bufferCast, bufferedStep, castWait } from '../src/game/cast_window';
import { ClientWorld } from '../src/net/client_world';
import { parseClientMsg } from '../src/net/protocol';
import { basis, offset } from '../src/sim/geo';
import { DROP_S } from '../src/sim/royale/types';
import type { Sim } from '../src/sim/sim';
import { DT } from '../src/sim/types';
import type { Snap } from './royale_contract_fixture';
import { loadPlanet } from './royale_planet';

function player(id: number, championId = 'dain'): RoyalePerson {
  return {
    clientId: id,
    owner: id,
    guest: false,
    name: `player ${id}`,
    pick: { championId, sigils: ['riftstep', 'mend'], skin: 0 },
  };
}

// Two human seats on the real planet. Round-trip both directions so the
// mirror never sees a cooldown by reference before the next snapshot.
function duel(predict = true, champion = 'dain', first: 'Q' | 'R' = 'Q', at = DROP_S) {
  const match = new RoyaleMatch(
    1,
    6,
    'respawn',
    [player(1, champion), player(2)],
    royaleFactory(loadPlanet),
    2,
  );
  const sim = match.sim as unknown as Sim;
  while (sim.time < at + DT) match.tick();
  const self = sim.units.get(match.players.get(1)!.unitId)!;
  const foe = sim.units.get(match.players.get(2)!.unitId)!;
  if (first === 'R') {
    self.level = 6;
    self.abilityRanks.R = 1;
  }
  sim.orderStop(self.id);
  sim.orderStop(foe.id);
  foe.pos = offset(self.pos, basis(self.pos).east, 6);
  const planet = loadPlanet();
  const now = () => sim.time * 1000;
  const client = new ClientWorld(
    (msg) => match.handleCommand(1, parseClientMsg(JSON.stringify(msg))!),
    sim.map,
    predict ? { ground: planet.ground(), pads: planet.layout.pads } : null,
    now,
  );
  client.applyServer({
    t: 'match_start',
    selfUnitId: self.id,
    team: self.team,
    teams: 2,
    royale: { v: 'respawn', seats: 2 },
  });
  const tick = (steps = 1) => {
    const events = Array.from({ length: steps }, () => [...match.tick()]).flat();
    const snap = JSON.parse(JSON.stringify(match.snapshotFor(1, events))) as Snap;
    expect(client.applyServer(snap)).toBe(true);
    const mine = snap.events.flatMap((e) => (e.e === 'cast' && e.unitId === self.id ? [e.k] : []));
    return { mine, ack: snap.self!.ack };
  };
  tick();
  const me = () => client.units.get(self.id)!;
  const send = (key: 'Q' | 'W' | 'E' | 'R') =>
    client.castAbility(
      self.id,
      key,
      key === 'Q' || key === 'R' ? client.units.get(foe.id)!.pos : me().pos,
    );
  const waitE = () =>
    castWait(me(), me().champion!.abilities.E, 'E', client.time, false, client.selfDashEnd);
  const start = client.time;
  expect(send(first)).toBe(true);
  expect(tick().mine).toEqual([first]);
  return { match, self, foe, client, me, tick, send, waitE, start, now };
}

describe('Dain weaving W and E into Blazing Jab in Solo Respawn', () => {
  it('acknowledges an early third order without spending mana or confirming a cast', () => {
    const { match, self, tick, send, me } = duel();
    expect(send('W')).toBe(true);
    expect(tick()).toEqual({ mine: ['W'], ack: 2 });
    const mana = self.mana;
    // An unbuffered client sends E at +100 ms with both tokens spent.
    match.handleCommand(1, { t: 'cast', key: 'E', ...me().pos, n: 3 });
    expect(self.mana).toBe(mana);
    expect(tick()).toEqual({ mine: [], ack: 3 });
    expect(me().cooldowns.E).toBeUndefined();
    expect(self.passiveStacks).toBe(0);
    tick(6);
    expect(self.cooldowns.E).toBeUndefined();
    expect(match.players.get(1)!.stats.orders).toBe(3);
  });

  it('keeps E immediate if W was acknowledged but refused, even when the foe cast W', () => {
    const { match, self, foe, tick, send, client, waitE } = duel();
    // Enough for E but no longer enough for W on the server.
    self.mana = 35;
    match.handleCommand(2, { t: 'cast', key: 'W', ...foe.pos });
    expect(send('W')).toBe(true);
    expect(tick()).toEqual({ mine: [], ack: 2 });
    expect(foe.cooldowns.W).toBeGreaterThan(client.time);
    expect(waitE().ready).toBe(client.time);
    expect(send('E')).toBe(true);
    expect(tick().mine).toEqual(['E']);
    expect(self.passiveStacks).toBe(1);
  });

  it.each([
    [true, DROP_S],
    [false, DROP_S],
    [true, 40],
  ] as const)(
    'queues E through two confirmed casts, prediction=%s, starting at %s s',
    (predict, at) => {
      const { self, tick, send, me, client, start, waitE, now } = duel(predict, 'dain', 'Q', at);
      expect(send('W')).toBe(true);
      expect(waitE().ready).toBe(client.time);
      expect(tick()).toEqual({ mine: ['W'], ack: predict ? 2 : 0 });
      const pending = bufferCast('E', me().pos, client.time, waitE().ready, now());
      if (pending?.kind !== 'buffer')
        throw new Error('E would be sent while the server still refuses it');
      expect(pending.ready - start).toBeCloseTo(0.25, 6);
      for (let i = 0; i < 3; i++) {
        expect(bufferedStep(pending, client.time, now(), waitE().ready)).toBe('wait');
        tick();
      }
      // The server adds DT each tick. Its fifth step can still leave
      // slightly less than a full token despite the rounded wire time.
      if (bufferedStep(pending, client.time, now(), waitE().ready) === 'wait') tick();
      expect(bufferedStep(pending, client.time, now(), waitE().ready)).toBe('fire');
      const mana = self.mana;
      expect(client.castAbility(self.id, 'E', pending.aim)).toBe(true);
      expect(mana - self.mana).toBeCloseTo(30);
      expect(tick().mine).toEqual(['E']);
      expect(me().cooldowns.E).toBeGreaterThan(client.time);
      expect(self.passiveStacks).toBe(1);
    },
  );
});

describe('confirmed spending on the mirror', () => {
  it.each(['ashvyn', 'korrath'])(
    'counts %s Q when paid, once, and includes a sigil',
    (champion) => {
      const { self, tick, me, client, start, waitE } = duel(true, champion);
      expect(self.pendingSpell?.key).toBe('Q');
      expect(client.castSigil(self.id, 1, me().pos)).toBe(true);
      expect(tick().mine).toEqual([undefined]);
      expect(waitE().ready - start).toBeCloseTo(0.25, 6);
      for (let i = 0; i < 6; i++) expect(tick().mine).toEqual([]);
      expect(self.pendingSpell).toBeNull();
      expect(waitE().ready).toBe(client.time);
    },
  );

  it('counts Fenn’s confirmed return even though it costs no mana', () => {
    const { self, tick, send, me, client, waitE } = duel(true, 'fenn', 'R');
    for (let i = 0; i < 20; i++) tick();
    expect(me().recastArmed?.key).toBe('R');
    const mana = self.mana;
    const start = client.time;
    expect(send('R')).toBe(true);
    expect(self.mana).toBe(mana);
    expect(tick().mine).toEqual(['R']);
    expect(send('W')).toBe(true);
    expect(tick().mine).toEqual(['W']);
    expect(waitE().ready - start).toBeCloseTo(0.25, 6);
  });

  it('does not date a batch of older casts as fresh at delivery', () => {
    const { tick, send, client, waitE } = duel();
    expect(send('W')).toBe(true);
    expect(tick(2).mine).toEqual(['W']);
    expect(waitE().ready).toBe(client.time);
  });

  it('clears the previous life on death and respawn', () => {
    const { self, tick, send, me, client, waitE } = duel();
    expect(send('W')).toBe(true);
    tick();
    expect(waitE().ready).toBeGreaterThan(client.time);
    self.dead = true;
    self.respawnAt = client.time + 5;
    tick();
    expect(me().dead).toBe(true);
    expect(waitE().ready).toBe(client.time);
    self.dead = false;
    tick();
    expect(me().dead).toBe(false);
    expect(waitE().ready).toBe(client.time);
  });
});
