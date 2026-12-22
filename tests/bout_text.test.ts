// What the HUD says over a Thornfray's round (src/ui/bout_text.ts).

import { describe, expect, it } from 'vitest';
import { boutOutLine, boutTopLine, boutWinLine, gatherLine } from '../src/ui/bout_text';

const start = { g: 'team_takedowns', b: 0, n: 1, s: 1 } as const;
const round = { v: 'respawn', st: 'play', end: 246, alive: 8, tf: { cs: [2, 7], pl: 1 } } as const;

describe('the top line', () => {
  it('names the game over the countdown, with the round of a game of several', () => {
    expect(boutTopLine(start, { ...round, st: 'drop' } as never, 0)).toBe('Team Takedowns');
    const third = { ...start, g: 'last_standing', b: 2, n: 3 } as const;
    expect(boutTopLine(third, { ...round, st: 'drop' } as never, 0)).toBe(
      'Last One Standing · Round 3 of 3',
    );
  });

  it('counts the clock and the seat own count, or those left in One life', () => {
    expect(boutTopLine(start, round as never, 126)).toBe('Team Takedowns · 2:00 · 7');
    expect(boutTopLine(start, round as never, 126, true)).toBe('2:00 · 7');
    const one = { ...round, v: 'one_life', alive: 5 };
    expect(boutTopLine({ ...start, g: 'last_standing' }, one as never, 126, true)).toBe(
      '2:00 · 5 left',
    );
  });

  it('says the game own line under it', () => {
    expect(boutWinLine(start, round)).toBe('First team to 30');
    expect(boutWinLine(start, { st: 'drop' })).toBeNull();
  });
});

describe('the other words', () => {
  it('place a champion out of a round, and count a gathering', () => {
    expect(boutOutLine(6)).toBe('6th of 8');
    expect(boutOutLine(undefined)).toBe('Out of the round');
    expect(gatherLine(2, 8, 4.2)).toBe('2 of 8 people · starts in 5 s');
  });
});
