// Free For All's round (docs/design/thornfray.md), on the real Wanderseed
// through buildBoutSim: each seat on its own, one for every takedown to its
// last hit, a fall costing five seconds, decided at ten takedowns or once
// four minutes have run, on a yard whose edge never moves; eight house bots
// fighting it out; and a replay that plays the round it recorded.

import { describe, expect, it } from 'vitest';
import { loadRoyaleReplay, royaleReplayPlayable } from '../src/net/replay';
import { FREE_FOR_ALL } from '../src/sim/content/bouts/free_for_all';
import { FIRST_COUNTDOWN_S } from '../src/sim/content/bouts/match';
import type { Vec3 } from '../src/sim/geo';
import { boutResult } from '../src/sim/royale/bouts/end';
import { insideCap } from '../src/sim/royale/dusk';
import type { Sim } from '../src/sim/sim';
import { DT } from '../src/sim/types';
import { loadPlanet } from './royale_planet';
import {
  boutReplay,
  buildBout,
  firstRound,
  idle,
  land,
  playOut,
  strikeDown,
  toDecision,
} from './thornfray_fixture';

const summary = (sim: Sim) => ({
  ...boutResult(sim.royaleMode!, sim),
  checksum: sim.checksum(),
  ticks: sim.tickCount,
});

describe('a round of Free For All', () => {
  it('counts one a takedown, brings the fallen back, and ends at ten', () => {
    const { sim, unitIds } = buildBout(firstRound(FREE_FOR_ALL, 1));
    idle(sim, unitIds);
    land(sim);
    const b = sim.royale!.bout!;
    const [taker, victim] = [unitIds[4]!, unitIds[1]!];
    for (let n = 1; n <= 10; n++) {
      expect(b.ranking).toBeNull();
      // Idle champions still answer whoever stands beside them.
      for (const u of sim.units.values()) if (!u.dead) u.hp = u.maxHp;
      strikeDown(sim, victim, taker);
      sim.tick();
      expect(b.counts[4]).toBe(n);
      expect(b.falls[1]).toBe(n);
      if (n < 10) while (sim.units.get(victim)!.dead) sim.tick();
    }
    expect(b.ranking?.[0]).toBe(4);
    // A fall nobody dealt counts for nobody.
    expect(FREE_FOR_ALL.scoreTo).toBe(10);
  });

  it('is decided by its clock when nobody reaches it', () => {
    const { sim, unitIds } = buildBout(firstRound(FREE_FOR_ALL, 2));
    idle(sim, unitIds);
    land(sim);
    strikeDown(sim, unitIds[6]!);
    sim.tick();
    expect(sim.royale!.bout!.counts).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    // The seats stand apart and nothing makes them move.
    for (const id of unitIds) sim.units.get(id)!.holding = true;
    expect(toDecision(sim)).toBeCloseTo(FREE_FOR_ALL.playS + DT, 6);
    // Everyone level: the seat that fell comes last.
    expect(sim.royale!.bout!.ranking?.at(-1)).toBe(6);
  });

  for (const seed of [1, 2, 3]) {
    it(`is fought from the landing by eight house bots on seed ${seed}`, () => {
      const { sim } = buildBout(firstRound(FREE_FOR_ALL, seed));
      land(sim);
      const yard = sim.royaleMode!.schedule.caps[0]!;
      const b = sim.royale!.bout!;
      let firstFall = 0;
      let outside = 0;
      let standing = 0;
      while (!b.ranking) {
        const events = sim.tick();
        if (!firstFall && events.some((e) => e.type === 'death')) firstFall = sim.time;
        expect(sim.royale!.dusk.now).toEqual(yard);
        for (const u of sim.units.values()) {
          if (u.dead) continue;
          standing++;
          if (!insideCap(yard, u.pos as Vec3)) outside++;
        }
      }
      expect(firstFall - FIRST_COUNTDOWN_S).toBeLessThan(40);
      // The bots keep to the yard.
      expect(outside / standing).toBeLessThan(0.02);
      const best = Math.max(...b.counts);
      expect(best).toBeGreaterThanOrEqual(6);
      expect(best).toBeLessThanOrEqual(10);
      expect(b.counts).toEqual(b.takedowns);
      expect(b.takedowns.reduce((a, n) => a + n, 0)).toBeGreaterThan(20);
    });
  }

  it('replays the round it recorded, from the registry', () => {
    const args = firstRound(FREE_FOR_ALL, 3);
    const record = boutReplay(args);
    expect(royaleReplayPlayable(record)).toBe(true);
    const live = buildBout(args);
    const again = loadRoyaleReplay(loadPlanet(), record)!;
    const checks = playOut(live.sim, 300).checks;
    expect(playOut(again.sim, 300).checks).toEqual(checks);
    expect(live.sim.royale!.stage).toBe('over');
    expect(summary(again.sim)).toEqual(summary(live.sim));
  });
});
