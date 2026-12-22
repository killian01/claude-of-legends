// The Hunt's round (docs/design/thornfray.md), on the real Wanderseed through
// buildBoutSim: eight house bots pass the role around, a hunter catches some
// of them before it falls, whoever wins has earned it on both sides of the
// hunt; and a replay that plays the round it recorded. The role's own rules
// are tests/thornfray_hunter.test.ts, the bots' tests/
// thornfray_hunter_bots.test.ts.

import { describe, expect, it } from 'vitest';
import { loadRoyaleReplay, royaleReplayPlayable } from '../src/net/replay';
import { HUNT } from '../src/sim/content/bouts/hunt';
import { OVERTIME_S } from '../src/sim/content/bouts/match';
import { boutResult } from '../src/sim/royale/bouts/end';
import { hunterTurn } from '../src/sim/royale/bouts/hunter';
import type { Sim } from '../src/sim/sim';
import { loadPlanet } from './royale_planet';
import { boutReplay, buildBout, firstRound, land, playOut } from './thornfray_fixture';

// The first round of match `seed` to its decision: who hunted, turn by
// turn, and how many each hunt caught.
function played(seed: number) {
  const { sim, unitIds } = buildBout(firstRound(HUNT, seed));
  land(sim);
  const b = sim.royale!.bout!;
  const landAt = sim.royale!.dropEndsAt;
  const turns: { seat: number; at: number }[] = [];
  let caught = 0;
  while (!b.ranking) {
    const before = hunterTurn(b);
    for (const e of sim.tick()) {
      if (e.type !== 'death' || !before?.hunting) continue;
      if (e.killerId === unitIds[before.seat]) caught++;
    }
    // One against all the others, at every moment.
    const giants = unitIds.filter((id) => sim.units.get(id)!.team === 1);
    const now = hunterTurn(b);
    expect(giants).toEqual(now?.hunting ? [unitIds[now.seat]] : []);
    if (now?.hunting && now.at !== turns.at(-1)?.at) turns.push({ seat: now.seat, at: now.at });
  }
  return { b, turns, caught, lengthS: sim.time - landAt };
}

describe('a round of The Hunt', () => {
  it('passes the role around, each hunter catching some before it falls', () => {
    let hunters = 0;
    let caught = 0;
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const r = played(seed);
      expect(r.turns.length).toBeGreaterThanOrEqual(1);
      expect(r.turns.length).toBeLessThanOrEqual(10);
      r.turns.forEach((t, i) => {
        expect(t.seat).not.toBe(r.turns[i - 1]?.seat);
      });
      expect(Math.max(...r.b.counts)).toBeGreaterThanOrEqual(7);
      expect(r.lengthS).toBeGreaterThan(90);
      expect(r.lengthS).toBeLessThanOrEqual(HUNT.playS + OVERTIME_S + 0.1);
      hunters += r.turns.length;
      caught += r.caught;
    }
    // Two catches for three hunters on these seeds, from none to sixteen in a
    // round: read over all of them.
    expect(caught / hunters).toBeGreaterThan(0.4);
  }, 60_000);

  it('plays back to the same checksums, the role passing along', () => {
    const args = firstRound(HUNT, 6);
    const live = buildBout(args);
    const record = boutReplay(args);
    expect(royaleReplayPlayable(record)).toBe(true);
    const again = loadRoyaleReplay(loadPlanet(), record)!;
    const passed = (sim: Sim) => boutResult(sim.royaleMode!, sim);
    const [a, b] = [playOut(live.sim, 300), playOut(again.sim, 300)];
    expect(b).toEqual(a);
    expect(a.checks.length).toBeGreaterThan(8);
    expect(passed(again.sim)).toEqual(passed(live.sim));
    expect(live.sim.royale!.bout!.goals).toEqual(again.sim.royale!.bout!.goals);
  }, 60_000);

  it('goes on alike from a checkpoint taken while a champion hunts', () => {
    const { sim } = buildBout(firstRound(HUNT, 2));
    land(sim);
    const b = () => sim.royale!.bout!;
    while (b().takedowns.reduce((a, n) => a + n, 0) < 4 || !hunterTurn(b())?.hunting) sim.tick();
    const kept = sim.snapshot();
    const hunter = hunterTurn(b())!.seat;
    // On until another hunts, a checksum a second.
    const first: number[] = [];
    while (hunterTurn(b())?.seat === hunter || !hunterTurn(b())?.hunting) {
      for (let i = 0; i < 20; i++) sim.tick();
      first.push(sim.checksum());
    }
    sim.restore(kept);
    expect(hunterTurn(b())!.seat).toBe(hunter);
    const again = first.map(() => {
      for (let i = 0; i < 20; i++) sim.tick();
      return sim.checksum();
    });
    expect(again).toEqual(first);
  }, 60_000);
});
