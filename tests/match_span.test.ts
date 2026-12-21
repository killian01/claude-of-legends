// What the page tells of its frames with each answer to the server's
// probe is a match's alone (src/game/match_span.ts): nothing from a menu,
// nothing from the stretch a match came on screen in.

import { describe, expect, it } from 'vitest';
import { MatchSpan } from '../src/game/match_span';

describe('the stretch between two answers', () => {
  it("is a match's once a match was drawn at both", () => {
    const span = new MatchSpan();
    // A queue, a champion select: menus.
    expect(span.whole(false)).toBe(false);
    expect(span.whole(false)).toBe(false);
    // The match comes on screen: this stretch began in the select.
    expect(span.whole(true)).toBe(false);
    expect(span.whole(true)).toBe(true);
    expect(span.whole(true)).toBe(true);
  });

  it('starts over with the next match', () => {
    const span = new MatchSpan();
    span.whole(true);
    expect(span.whole(true)).toBe(true);
    // Back to the menu, then another match.
    expect(span.whole(false)).toBe(false);
    expect(span.whole(true)).toBe(false);
    expect(span.whole(true)).toBe(true);
  });
});
