import { describe, expect, it } from 'vitest';
import { onlineLineup, practiceLineup } from '../src/game/match_lineup';
import type { ScoreRow } from '../src/sim/types';

describe('the lineups behind the loading screen', () => {
  const pick = { championId: 'ashvyn', lane: 'bot' } as const;
  it('uses the actual house draw and keeps the chosen lane', () => {
    const { lineup, allies, rivals } = practiceLineup(42, pick, 'normal');
    expect(lineup.allies[0]).toEqual({ ...pick, self: true });
    expect(lineup.allies.slice(1).map((a) => a.championId)).toEqual(
      allies.map((a) => a.championId),
    );
    expect(lineup.rivals).toEqual(rivals);
    for (const team of [lineup.allies, lineup.rivals]) {
      expect(team.map((s) => s.lane).sort()).toEqual(['bot', 'bot', 'jungle', 'mid', 'top']);
    }
    expect(practiceLineup(42, pick, 'gentle').rivals.map((r) => r.championId)).toEqual(
      rivals.map((r) => r.championId),
    );
  });
  it('keeps the range empty and omits the lane', () => {
    expect(practiceLineup(33, pick, 'range').lineup).toEqual({
      allies: [{ championId: pick.championId, self: true }],
      rivals: [],
    });
  });
  it('uses the viewer team and only identifies the local lane online', () => {
    const row: ScoreRow = {
      name: 'Ashvyn',
      championId: 'ashvyn',
      unitId: 3,
      team: 1,
      items: [],
      player: null,
      kills: 0,
      deaths: 0,
      assists: 0,
      level: 1,
      cs: 0,
    };
    const { allies, rivals } = onlineLineup(
      [{ ...row, unitId: 1, team: 0 }, { ...row, unitId: 2 }, row],
      3,
      1,
      null,
    );
    expect(allies.map((a) => a.lane)).toEqual([undefined, 'jungle']);
    expect(rivals).toHaveLength(1);
    expect(rivals[0]).not.toHaveProperty('lane');
  });
});
