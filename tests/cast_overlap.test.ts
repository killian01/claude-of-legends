import { describe, expect, it } from 'vitest';
import { Match } from '../server/match';
import { buildSnapshot } from '../server/snapshot';
import { bufferCast, castWait } from '../src/game/cast_window';
import { ClientWorld } from '../src/net/client_world';
import type { ClientMsg } from '../src/net/protocol';
import { castSlot } from '../src/sim/combat/cast_lock';
import { ORCHARD_MARGIN } from '../src/sim/content/orchard_courts';
import { Sim } from '../src/sim/sim';

function connect(champion: string, predict = true) {
  const match = new Match(1, [
    { clientId: 1, name: 'player', team: 0, championId: champion, sigils: ['riftstep', 'mend'] },
    { clientId: 2, name: 'other', team: 1, championId: 'sylra', sigils: ['riftstep', 'mend'] },
  ]);
  const sim = match.sim;
  const p = match.players.get(1)!;
  const u = sim.units.get(p.unitId)!;
  // Open terrain northwest of the top bend (also used in self_predict).
  u.pos = { x: 20 + ORCHARD_MARGIN, z: 128 + ORCHARD_MARGIN };
  u.abilityRanks = { Q: 1, W: 1, E: 1, R: 1 };
  u.level = 6;
  u.holding = true;
  const target = sim.units.get(match.players.get(2)!.unitId)!;
  target.holding = true;
  target.pos = { x: u.pos.x - 2.5, z: u.pos.z + 2.5 };
  const known = new Set<number>();
  const sent: ClientMsg[] = [];
  let now = 0;
  const client = new ClientWorld(
    (msg) => sent.push(msg),
    sim.map,
    predict ? sim.nav : null,
    () => now,
  );
  const start = () => client.applyServer({ t: 'match_start', team: 0, selfUnitId: u.id });
  const snap = () =>
    client.applyServer(JSON.parse(JSON.stringify(buildSnapshot(sim, 0, u.id, known, [], p))));
  const advance = (n: number) => {
    for (let i = 0; i < n; i++) sim.tick();
    now += 50 * n;
  };
  start();
  snap();
  return { match, sim, u, target, client, p, sent, snap, start, advance };
}

describe('paid casts across the snapshot gap', () => {
  for (const predict of [false, true]) {
    it(`keeps Shield Slam until it lands with prediction ${predict}`, () => {
      const { match, u, target, client, sent, snap, advance } = connect('korrath', predict);
      expect(client.castAbility(u.id, 'Q', target.pos)).toBe(true);
      expect(client.castAbility(u.id, 'R', target.pos)).toBe(false);
      expect(client.castAbility(u.id, 'E', target.pos)).toBe(true);
      expect(sent).toHaveLength(2);
      match.handleCommand(1, sent[0]!);
      advance(1);
      expect(u.pendingSpell?.key).toBe('Q');
      snap();
      expect(client.castAbility(u.id, 'R', target.pos)).toBe(false);
      advance(8);
      snap();
      expect(u.pendingSpell).toBeNull();
      expect(client.castAbility(u.id, 'R', target.pos)).toBe(true);
    });
  }

  it('acknowledges but does not charge or record a conflicting order from an older client', () => {
    const { match, u, target, p, advance } = connect('korrath');
    const order = { t: 'cast', key: 'Q', ...target.pos, n: 1 } as const;
    const leap = { t: 'cast', key: 'R', ...target.pos } as const;
    expect(match.sim.flightRefused(u.id, 'R', leap)).toBe(false);
    match.handleCommand(1, order);
    advance(1);
    const mana = u.mana;
    match.handleCommand(1, { ...leap, n: 2 });
    expect(p.ack).toBe(2);
    expect(u.mana).toBe(mana);
    expect(u.cooldowns.R ?? 0).toBe(0);
    expect(u.pendingSpell?.key).toBe('Q');
    expect(match.replayEvents).toHaveLength(1);
    advance(8);
    match.handleCommand(1, { ...leap, n: 3 });
    expect(u.pendingSpell?.key).toBe('R');
    expect(match.replayEvents).toHaveLength(2);
  });

  it('releases the local lock on a rejected cast, on timeout and on a new match', () => {
    const { client, match, u, target, sent, snap, start, advance } = connect('korrath');
    const cast = () => client.castAbility(u.id, 'Q', target.pos);
    expect(cast()).toBe(true);
    u.mana = 0;
    match.handleCommand(1, sent[0]!);
    snap();
    expect(cast()).toBe(true);
    expect(cast()).toBe(false);
    advance(11);
    expect(cast()).toBe(true);
    start();
    expect(cast()).toBe(true);
  });

  it('allows the jab only after Cinder Guard lands and mirrors the last 150 ms', () => {
    const { sim, u, client, sent, snap, advance, match } = connect('dain');
    const ally = sim.addChampion(0, { x: u.pos.x - 4.3, z: u.pos.z + 4.3 }, 'korrath');
    ally.holding = true;
    const aim = { ...ally.pos };
    expect(client.castAbility(u.id, 'W', aim)).toBe(true);
    expect(client.castAbility(u.id, 'Q', aim)).toBe(false);
    match.handleCommand(1, sent[0]!);
    advance(2);
    snap();
    expect(u.activeDash?.vfx).toBe('dain_W');
    const mana = u.mana;
    match.handleCommand(1, { t: 'cast', key: 'Q', ...aim });
    expect(u.mana).toBe(mana);
    expect(client.castAbility(u.id, 'Q', aim)).toBe(false);
    while (u.activeDash && u.activeDash.remaining / u.activeDash.speed > 0.15) advance(1);
    snap();
    const mirror = client.units.get(u.id)!;
    const q = u.champion!.abilities.Q;
    const wait = castWait(mirror, q, 'Q', client.time, false, client.selfDashEnd);
    expect(wait.reason).toBe('Dashing');
    expect(wait.ready).toBeCloseTo(castWait(u, q, 'Q', sim.time, false).ready, 2);
    expect(bufferCast('Q', aim, client.time, wait.ready, 0)?.kind).toBe('buffer');
    advance(4);
    snap();
    expect(u.statuses.some((s) => s.kind === 'shield')).toBe(true);
    expect(client.castAbility(u.id, 'Q', aim)).toBe(true);
  });

  it('keeps an intentional return blink available', () => {
    const sim = new Sim(3);
    const u = sim.addChampion(0, { x: 75, z: 75 }, 'fenn');
    const key = (['Q', 'W', 'E', 'R'] as const).find((k) => u.champion!.abilities[k].recast)!;
    expect(key).toBeDefined();
    u.recastArmed = { key, origin: u.pos, until: 1 };
    expect(castSlot(u, key, 0)).toBeNull();
  });
});
