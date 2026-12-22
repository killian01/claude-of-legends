// What a game fights over, named and colored by the viewer's side
// (src/ui/fray_goals.ts).

import { describe, expect, it } from 'vitest';
import { frayGoals, sideTone } from '../src/ui/fray_goals';
import { SELF, snapOf } from './fray_fixture';

describe("a game's goals on the screen", () => {
  it('letters the points in their order and colors them by side', () => {
    const goals = frayGoals('points', snapOf('points'), SELF, 0);
    expect(goals.map((g) => [g.word, g.tone])).toEqual([
      ['A', 'theirs'],
      ['B', 'none'],
      ['C', 'mine'],
    ]);
    const other = frayGoals('points', snapOf('points'), SELF, 1);
    expect(other.map((g) => g.tone)).toEqual(['mine', 'none', 'theirs']);
  });

  it('says who takes a point and how far, and when both sides stand in it', () => {
    const [a, b, c] = frayGoals('points', snapOf('points'), SELF, 0);
    expect(a?.taking).toBeNull();
    expect(b?.taking).toEqual({ tone: 'mine', share: 0.6 });
    expect(b?.contested).toBe(false);
    expect(c?.taking).toEqual({ tone: 'theirs', share: 0.3 });
    expect(c?.contested).toBe(true);
  });

  it('names the giant, red to the seven and blue to itself', () => {
    const snap = snapOf('hunt');
    expect(frayGoals('hunt', snap, SELF, 0)).toMatchObject([
      { word: 'HUNTER', tone: 'theirs', unitId: SELF + 3 },
    ]);
    expect(frayGoals('hunt', snap, SELF + 3, 1)[0]?.tone).toBe('mine');
    // Named before it hunts: the word over it already, the warning running.
    const named = { g: [['target', 4, 79, 2, 2, SELF + 3]], hu: { s: 3, at: 9 } } as never;
    const coming = (time: number) =>
      frayGoals('hunt', snapOf('hunt', named), SELF, 0, time)[0]?.coming;
    expect([6, 7.5, 9].map(coming)).toEqual([0, 0.5, 1]);
    expect(frayGoals('hunt', snap, SELF, 0, 60)[0]?.coming).toBeNull();
    // The hunter alone is told where its nearest prey is.
    const prey = frayGoals('hunt', snapOf('hunt', { pr: [1, 79, 5] }), SELF + 3, 1)[1];
    expect(prey).toMatchObject({ word: 'PREY', tone: 'theirs', at: { x: 1, y: 79, z: 5 } });
    // Between two giants nobody carries the word.
    expect(
      frayGoals('hunt', snapOf('hunt', { g: [['carrier', 4, 79, 2, 2, null]] }), SELF, 0),
    ).toEqual([]);
  });

  it('leaves the points white with no claim told', () => {
    expect(frayGoals('points', null, SELF, 0)).toEqual([]);
    const bare = frayGoals('points', snapOf('points', { gp: [] }), SELF, 0);
    expect(bare.map((x) => x.tone)).toEqual(['none', 'none', 'none']);
    expect(sideTone(1, null)).toBe('none');
  });
});
