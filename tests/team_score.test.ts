// The top-of-screen team kill totals. The sum is the whole contract: a
// takedown counted for the wrong side, or an assist counted as a kill,
// would show the match as closer or further apart than it is.

import { describe, expect, it } from 'vitest';
import { CHAMPION_LIST } from '../src/sim/content/champions';
import { Sim } from '../src/sim/sim';
import type { ScoreRow } from '../src/sim/types';
import { FIRST_WAVE_AT } from '../src/sim/waves';
import { firstWaveIn, teamKills } from '../src/ui/team_score';

it('counts whole seconds to the first wave and clears at the simulation deadline', () => {
  expect(firstWaveIn(0)).toBe(FIRST_WAVE_AT);
  expect(firstWaveIn(0.9)).toBe(FIRST_WAVE_AT);
  expect(firstWaveIn(FIRST_WAVE_AT - 0.05)).toBe(1);
  expect(firstWaveIn(FIRST_WAVE_AT)).toBe(0);
  expect(firstWaveIn(100)).toBe(0);
});

const row = (team: 0 | 1, kills: number, assists = 0): ScoreRow => ({
  unitId: 1,
  name: 'X',
  championId: 'x',
  player: null,
  team,
  level: 1,
  kills,
  deaths: 0,
  assists,
  cs: 0,
  items: [],
});

describe('the team kill score', () => {
  it('starts at nothing to nothing', () => {
    expect(teamKills([])).toEqual([0, 0]);
  });

  it('sums each side and counts kills only, never assists', () => {
    expect(teamKills([row(0, 3, 9), row(0, 2), row(1, 4), row(1, 0, 5), row(1, 1)])).toEqual([
      5, 5,
    ]);
  });

  it('keeps a slot for every team a row names, the two sides at least', () => {
    expect(teamKills([row(1, 2), { ...row(1, 4), team: 3 }])).toEqual([0, 2, 0, 4]);
  });

  it('matches the scoreboard the sim reports in a real match', () => {
    const sim = new Sim(11);
    const a = sim.addChampion(0, { x: 75, z: 75 }, CHAMPION_LIST[0]!.id);
    const b = sim.addChampion(1, { x: 78, z: 75 }, CHAMPION_LIST[1]!.id);
    b.hp = 1;
    sim.orderAttack(a.id, b.id);
    for (let i = 0; i < 100 && !b.dead; i++) sim.tick();
    expect(b.dead).toBe(true);
    const rows = sim.scoreboard();
    expect(teamKills(rows)).toEqual([1, 0]);
    // And it stays the sum of the rows, whatever the roster size.
    const byHand = rows.reduce<number[]>(
      (acc, r) => {
        acc[r.team] = (acc[r.team] ?? 0) + r.kills;
        return acc;
      },
      [0, 0],
    );
    expect(teamKills(rows)).toEqual(byHand);
  });
});
