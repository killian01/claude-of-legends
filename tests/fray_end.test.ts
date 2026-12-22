// A Thornfray's end screen (src/ui/fray_end.ts), and what comes after it
// (src/game/thornfray_flow.ts).

import { describe, expect, it } from 'vitest';
import { roundArrival, thornfrayNext } from '../src/game/thornfray_flow';
import type { FrayEndRow, FrayResult } from '../src/net/fray_wire';
import { END_WAYS, frayEndModel } from '../src/ui/fray_end';
import { NAMES, sideOf } from './fray_fixture';

const rows = (id: 'points' | 'hunt' | 'last_standing'): FrayEndRow[] =>
  NAMES.map((name, i) => [i, name, 'dain', i === 0 ? 0 : 1, sideOf(id, i), 20 - i, 9 - i, i]);
const result = (over: Partial<FrayResult> = {}): FrayResult => ({
  t: 'thornfray_result',
  g: 'points',
  won: true,
  place: 1,
  of: 8,
  seat: 0,
  ss: [300, 212],
  points: 75,
  table: rows('points'),
  replays: [],
  ...over,
});

describe('the end screen', () => {
  it("puts the viewer's side first, each side with its score and its four", () => {
    const m = frayEndModel(result());
    expect(m).toMatchObject({ title: 'Hold the Points', text: 'Victory', line: '300 to 212' });
    expect(m.groups.map((g) => [g.tone, g.score, g.seats.length])).toEqual([
      ['mine', 300, 4],
      ['theirs', 212, 4],
    ]);
    expect(m.groups[0]!.seats[0]).toMatchObject({ self: true, bot: false, takedowns: 9, falls: 0 });
    const lost = frayEndModel(result({ won: false, seat: 1 }));
    expect(lost).toMatchObject({ text: 'Defeat', line: '212 to 300' });
    expect(lost.groups[0]!.seats.map((s) => s.name)).toContain('Wren');
    expect(m.groups[0]!.seats[0]!.points).toBeNull();
  });

  it('names the winner and the place where each plays alone', () => {
    const alone = { g: 'hunt' as const, ss: undefined, table: rows('hunt') };
    const m = frayEndModel(result({ ...alone, won: false, place: 3, seat: 2 }));
    expect(m).toMatchObject({ text: 'Wanderer 1479 wins', line: '3rd of 8' });
    expect(m.groups).toHaveLength(1);
    expect(m.groups[0]!.seats[2]!.self).toBe(true);
    // Its points are not its takedowns: both are shown.
    expect(m.groups[0]!.seats[0]).toMatchObject({ points: 20, takedowns: 9 });
  });

  it('counts the points over the rounds where there are several', () => {
    const table = rows('last_standing');
    const m = frayEndModel(result({ g: 'last_standing', ss: undefined, table }));
    expect(m.text).toBe('Victory');
    expect(m.groups[0]!.seats.map((s) => s.points)).toEqual([20, 19, 18, 17, 16, 15, 14, 13]);
  });

  it('leads to the same game, to the choice of games, or home', () => {
    expect(END_WAYS).toEqual({ again: 'Play again', other: 'Another game', menu: 'Home' });
    expect(thornfrayNext('again')).toBe('again');
    expect(thornfrayNext('other')).toBe('choice');
    expect(thornfrayNext('menu')).toBe('home');
  });
});

describe('the rounds on one screen', () => {
  it('opens on the first, starts the layer over at the next, follows a new unit afresh', () => {
    expect(roundArrival(null, 3)).toBe('open');
    expect(roundArrival(3, 3)).toBe('switch');
    expect(roundArrival(3, 4)).toBe('rebuild');
  });
});
