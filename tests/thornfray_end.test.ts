// A Thornfray's end screen, decided (src/ui/thornfray_end.ts).

import { describe, expect, it } from 'vitest';
import type { FrayResult } from '../src/net/fray_wire';
import { thornfrayEnd } from '../src/ui/thornfray_end';

const RESULT: FrayResult = {
  t: 'thornfray_result',
  g: 'last_standing',
  won: false,
  place: 2,
  of: 8,
  seat: 1,
  points: 45,
  table: [
    [0, 'Fogtinder', 'vesk', 1, null, 10, 10, 1],
    [1, 'Wren', 'torv', 0, null, 8, 8, 2],
  ],
  replays: [41],
};

describe('the end screen', () => {
  it('says who won, the points banked, and each seat takedowns and falls', () => {
    const m = thornfrayEnd(RESULT);
    expect(m).toMatchObject({ kicker: 'Last One Standing', title: 'Defeat', won: false });
    expect(m.lines).toEqual(['Fogtinder wins', '+45 ladder points this match']);
    expect(m.rows[1]).toEqual({
      place: 2,
      name: 'Wren',
      championId: 'torv',
      count: 8,
      takedowns: 8,
      falls: 2,
      bot: false,
      self: true,
    });
  });

  it('says a victory', () => {
    const m = thornfrayEnd({ ...RESULT, won: true, place: 1, points: 0 });
    expect(m).toMatchObject({ title: 'Victory', won: true, lines: [] });
  });
});
