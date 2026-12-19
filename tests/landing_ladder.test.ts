import { describe, expect, it } from 'vitest';
import {
  CLIMB_CALL,
  JOIN_CALL,
  joinCall,
  ladderLead,
  pointsText,
  rankGoal,
  rowPoints,
} from '../src/ui/landing_ladder';

describe('the ladder on the landing', () => {
  it('writes points as a number people read, the word once over the rows', () => {
    expect(pointsText(1)).toBe('1 point');
    expect(pointsText(0)).toBe('0 points');
    expect(pointsText(1240)).toBe('1,240 points');
    expect(rowPoints(1240)).toBe('1,240');
    expect(ladderLead({ total: 37 })).toMatch(/points/);
  });

  it('speaks to a fresh server rather than counting to zero', () => {
    expect(ladderLead({ total: 0 })).toBe(
      'Nobody is on it yet. The first name here could be yours.',
    );
  });

  // The hero says that one match puts a name here, with no account; the
  // ladder says it no second time (the maintainer, 2026-10-02).
  it('counts everyone on it, and repeats nothing the hero says', () => {
    expect(ladderLead({ total: 1 })).toBe('1 player, ranked by the points their matches earned.');
    expect(ladderLead({ total: 37 })).toMatch(/^37 players, ranked/);
    expect(ladderLead({ total: 37 })).not.toMatch(/account|guest/i);
  });

  const player = { name: 'Starling', guest: true, named: true, points: 240, rank: 501 };
  const above = { name: 'Dawn', rank: 500, points: 240, gap: 1 };

  it('uses the server tie-break gap even outside the first 500 rows', () => {
    expect(rankGoal(player, above)).toBe('1 point to #500');
    expect(rankGoal(player, { ...above, points: 1440, gap: 1201 })).toBe('1,201 points to #500');
  });

  it('does not guess the next goal for missing or inconsistent data', () => {
    expect(rankGoal(player)).toBe('240 points');
    expect(rankGoal(player, { ...above, rank: 499 })).toBe('240 points');
    expect(rankGoal({ ...player, rank: 1 })).toBe('You lead the ladder');
    expect(rankGoal({ ...player, rank: null })).toBe('Earn points in public matches.');
    expect(rankGoal(null)).toBe('Earn points in public matches.');
  });

  it('asks a line not on it yet to take its place, and one on it to climb', () => {
    expect(JOIN_CALL).toBe('Take your place');
    expect(CLIMB_CALL).toBe('Play to climb');
    expect(joinCall(null)).toBe(JOIN_CALL);
    expect(
      joinCall({ rank: null, points: 0, name: 'Wanderer 0042', guest: true, named: false }),
    ).toBe(JOIN_CALL);
    expect(joinCall({ rank: 12, points: 340, name: 'Starling', guest: true, named: true })).toBe(
      CLIMB_CALL,
    );
  });
});
