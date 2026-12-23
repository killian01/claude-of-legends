// Where the shared tooltip stands (src/ui/tooltips.ts): over its anchor, else
// under it, and in either case wholly on the screen, a phone's short one too.

import { describe, expect, it } from 'vitest';
import { placeTip } from '../src/ui/tooltips';

const view = { width: 844, height: 390 };
const anchor = (left: number, top: number) => ({ left, top, width: 100, bottom: top + 120 });

describe('where a tooltip stands', () => {
  it('stands over its anchor, centred on it', () => {
    expect(placeTip(anchor(300, 250), { width: 200, height: 100 }, view)).toEqual({
      x: 250,
      y: 142,
    });
  });

  it('stands under an anchor with no room over it', () => {
    expect(placeTip(anchor(300, 40), { width: 200, height: 100 }, view).y).toBe(168);
  });

  it('never runs off the screen when it fits neither way', () => {
    expect(placeTip(anchor(300, 200), { width: 440, height: 330 }, view).y).toBe(52);
  });

  it('keeps its top in sight when it is taller than the screen', () => {
    expect(placeTip(anchor(300, 200), { width: 440, height: 500 }, view).y).toBe(8);
  });

  it('keeps inside the screen on both sides', () => {
    expect(placeTip(anchor(0, 250), { width: 300, height: 100 }, view).x).toBe(8);
    expect(placeTip(anchor(800, 250), { width: 300, height: 100 }, view).x).toBe(536);
  });
});
