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
    expect(m.columns).toEqual(['Takedowns', 'Falls']);
    expect(m.groups[0]!.seats[0]).toMatchObject({ self: true, bot: false, cells: [9, 0] });
    expect(m.hero).toEqual({ championId: 'dain', seat: 0, won: true });
    const lost = frayEndModel(result({ won: false, seat: 1 }));
    expect(lost).toMatchObject({ text: 'Defeat', line: '212 to 300' });
    expect(lost.groups[0]!.seats.map((s) => s.name)).toContain('Wren');
    // Its own champion, whichever side won.
    expect(lost.hero).toEqual({ championId: 'dain', seat: 1, won: false });
  });

  it('names the winner and the place where each plays alone', () => {
    const alone = { g: 'hunt' as const, ss: undefined, table: rows('hunt') };
    const m = frayEndModel(result({ ...alone, won: false, place: 3, seat: 2 }));
    expect(m).toMatchObject({ text: 'Wanderer 1479 wins', line: '3rd of 8' });
    expect(m.groups).toHaveLength(1);
    expect(m.groups[0]!.seats[2]!.self).toBe(true);
    // Its points are not its takedowns: both are shown, or what each point
    // came from when the page saw them all.
    expect(m.columns).toEqual(['Points', 'Takedowns']);
    expect(m.groups[0]!.seats[0]!.cells).toEqual([20, 9]);
    const tally = NAMES.map((_, i) => ({ catches: 8 - i, felled: 1 }));
    const told = frayEndModel(result({ ...alone, won: false, place: 3, seat: 2 }), tally);
    expect(told.columns).toEqual(['Points', 'Catches', 'Giants felled']);
    expect(told.groups[0]!.seats[1]!.cells).toEqual([19, 7, 1]);
    // Another won alone: that one's champion is the picture.
    expect(m.hero).toEqual({ championId: 'dain', seat: 0, won: true });
  });

  it('counts the points over the rounds where there are several', () => {
    const table = rows('last_standing');
    const m = frayEndModel(result({ g: 'last_standing', ss: undefined, table }));
    expect(m.text).toBe('Victory');
    expect(m.columns).toEqual(['Points', 'Takedowns', 'Falls']);
    expect(m.groups[0]!.seats.map((s) => s.cells[0])).toEqual([20, 19, 18, 17, 16, 15, 14, 13]);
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
