// The Opening march (CONTEXT.md; src/sim/opening_march.ts): in a 5v5's
// first minute champions and lane minions walk faster until their first
// blow, for both teams and for people and bots alike, on every host.

import { describe, expect, it } from 'vitest';
import { starOrchard } from '../server/star_orchard';
import { buildMatchSim, orchardSim, type ReplayPick } from '../src/net/replay';
import { effectiveMoveSpeed } from '../src/sim/combat/status';
import { DEFAULT_BOT_ID } from '../src/sim/content/bots';
import { MARCH_S, MARCH_SPEED } from '../src/sim/opening_march';
import { Sim } from '../src/sim/sim';
import type { Unit } from '../src/sim/unit';

const orchard = starOrchard();

// A person in mid on each team; `bot` puts a brain on the second.
function duel(bot = false): { sim: Sim; a: Unit; b: Unit } {
  const pick = (team: 0 | 1): ReplayPick => ({
    name: `p${team}`,
    team,
    championId: 'fenn',
    sigils: ['riftstep', 'mend'],
    lanes: ['mid'],
    ...(bot && team === 1 ? { bot: DEFAULT_BOT_ID } : {}),
  });
  const { sim, unitIds } = buildMatchSim(orchard, 3, [pick(0), pick(1)]);
  return { sim, a: sim.units.get(unitIds[0]!)!, b: sim.units.get(unitIds[1]!)! };
}

const until = (sim: Sim, time: number) => {
  while (sim.time < time) sim.tick();
};
const pace = (sim: Sim, u: Unit) => effectiveMoveSpeed(u, sim.time) / u.moveSpeed;

describe('the opening march', () => {
  it('walks a person and a bot faster alike', () => {
    const { sim, a, b } = duel(true);
    expect(pace(sim, a)).toBeCloseTo(1 + MARCH_SPEED);
    expect(pace(sim, b)).toBe(pace(sim, a));
  });

  it('reaches the first tower of mid in about twenty seconds', () => {
    const { sim, a } = duel();
    const tower = orchard.map.towers.find((t) => t.team === 0 && t.lane === 'mid' && t.tier === 1)!;
    sim.orderMove(a.id, tower.x, tower.z);
    const near = () => Math.hypot(a.pos.x - tower.x, a.pos.z - tower.z) < 6;
    while (!near() && sim.time < 40) sim.tick();
    expect(near()).toBe(true);
    expect(sim.time).toBeLessThan(23);
  });

  it('brings the first waves of mid together before 33 s', () => {
    const { sim } = duel();
    const met = () => [...sim.units.values()].some((u) => u.kind === 'minion' && u.hp < u.maxHp);
    while (!met() && sim.time < 60) sim.tick();
    expect(sim.time).toBeLessThan(33);
  });

  it('ends for good at the first blow, for the one who strikes and the one struck', () => {
    const { sim, a, b } = duel();
    a.pos = { x: 114, z: 116 };
    b.pos = { x: 115, z: 117 };
    sim.orderAttack(a.id, b.id);
    while (b.hp === b.maxHp && sim.time < 5) sim.tick();
    expect(pace(sim, a)).toBe(1);
    expect(pace(sim, b)).toBe(1);
    sim.orderStop(a.id);
    a.pos = { x: 20, z: 30 };
    until(sim, 20);
    expect(pace(sim, a)).toBe(1);
  });

  it('is over for everyone after the first minute, and a late wave never has it', () => {
    const { sim, a, b } = duel();
    until(sim, MARCH_S - 0.5);
    expect(pace(sim, a)).toBeCloseTo(1 + MARCH_SPEED);
    until(sim, MARCH_S + 25);
    for (const u of [a, b, ...[...sim.units.values()].filter((m) => m.kind === 'minion')]) {
      expect(pace(sim, u), `${u.kind} ${u.id}`).toBe(1);
    }
  });

  it('is the 5v5 alone: neither the Range nor a bare sim has it', () => {
    const range = orchardSim(orchard, 3, { team: 0 });
    const bare = new Sim(3);
    for (const sim of [range, bare]) expect(pace(sim, sim.addChampion(0))).toBe(1);
  });
});
