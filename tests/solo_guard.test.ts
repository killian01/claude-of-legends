import { describe, expect, it } from 'vitest';
import { missingAlly } from '../src/game/cast_window';
import { ClientWorld } from '../src/net/client_world';
import { personalCombat } from '../src/net/combat_notes';
import { emberTimes } from '../src/net/ember';
import { buildRoyaleSim } from '../src/net/replay';
import { absorbWithShields } from '../src/sim/combat/status';
import { DAIN, SOLO_DAIN } from '../src/sim/content/champions/dain';
import { Sim, type SimEvent } from '../src/sim/sim';
import { DuelFeedback } from '../src/ui/duel_feedback';
import { landed, picks } from './royale_contract_fixture';
import { loadPlanet } from './royale_planet';

describe('Cinder Guard on landing', () => {
  for (const variant of ['respawn', 'one_life'] as const) {
    it(`blocks a timed hit in place in ${variant} Solo`, () => {
      const { sim, unitIds } = landed(variant);
      const u = sim.units.get(unitIds[0]!)!;
      expect(u.champion).toBe(SOLO_DAIN);
      expect(u.abilityRanks.W).toBe(1);
      const aim = sim.units.get(unitIds[1]!)!.pos;
      const at = { ...u.pos };
      const mana = u.mana;
      expect(missingAlly(sim, u, u.champion!.abilities.W, aim)).toBe(false);
      expect(sim.castAbility(u.id, 'W', aim)).toBe(true);
      expect(u.mana).toBe(mana - 45);
      expect(u.cooldowns.W).toBeCloseTo(sim.time + 9);
      expect(sim.castAbility(u.id, 'W', aim)).toBe(false);
      expect(u.activeDash).toBeNull();
      expect(u.pos).toEqual(at);
      expect(u.statuses.find((s) => s.kind === 'shield')).toMatchObject({
        remaining: 50,
        until: sim.time + 1,
        burst: undefined,
      });
      expect(absorbWithShields(u, 30, sim.time)).toBe(0);
      for (let i = 0; i < 21; i++) sim.tick();
      expect(absorbWithShields(u, 30, sim.time)).toBe(30);
      expect(u.statuses.some((s) => s.kind === 'shield')).toBe(false);
    });
  }

  it('confirms only the part absorbed by Guard, even between two snapshots', () => {
    const { sim, unitIds } = landed();
    const u = sim.units.get(unitIds[0]!)!;
    const events: SimEvent[] = [];
    u.statuses.push({ kind: 'shield', until: sim.time + 4, remaining: 30 });
    expect(emberTimes(u, sim.time)).toBeUndefined();
    expect(sim.castAbility(u.id, 'W', u.pos)).toBe(true);
    expect(emberTimes(u, sim.time)).toEqual([sim.time + 1, 0]);
    expect(absorbWithShields(u, 30, sim.time, events)).toBe(0);
    expect(events).toHaveLength(0);
    expect(absorbWithShields(u, 10, sim.time, events)).toBe(0);
    expect(absorbWithShields(u, 45, sim.time, events)).toBe(5);
    expect(emberTimes(u, sim.time)).toBeUndefined();
    const mine = personalCombat(events, u.id, () => false);
    expect(mine).toEqual([{ e: 'contact', targetId: u.id, cue: 'guard' }]);
    expect(personalCombat(events, unitIds[1]!, () => true)).toEqual([]);
    expect(new DuelFeedback().step(sim.time, false, mine, null)?.text).toBe('W · Damage blocked');
  });

  it('uses the crew kit even when the Solo match is still running in the same process', () => {
    const solo = landed();
    for (const crew of [3, 5] as const) {
      const { sim, unitIds } = buildRoyaleSim(loadPlanet(), 4, picks(crew * 2), 'respawn', {
        crew,
      });
      expect(sim.units.get(unitIds[0]!)!.champion).toBe(DAIN);
      expect(sim.championDef('dain')!.abilities.W.spec.kind).toBe('dash');
    }
    const lane = new Sim(1);
    expect(lane.championDef('dain')).toBe(DAIN);
    expect(solo.sim.championDef('dain')).toBe(SOLO_DAIN);
  });

  it('resets the client kit at each match start, including a return to 5v5', () => {
    const sim = new Sim(1);
    const client = new ClientWorld(() => {}, sim.map);
    const start = { t: 'match_start', selfUnitId: 1, team: 0 } as const;
    const royale = { v: 'respawn', seats: 50 } as const;
    client.applyServer({ ...start, royale });
    expect(client.championDef('dain')).toBe(SOLO_DAIN);
    client.applyServer({ ...start, royale: { ...royale, c: 5 } });
    expect(client.championDef('dain')).toBe(DAIN);
    client.applyServer({ ...start, royale });
    client.applyServer(start);
    expect(client.championDef('dain')).toBe(DAIN);
  });
});
