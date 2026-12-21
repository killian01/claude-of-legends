// What a match's picture starts on, settled before its context is made
// (src/game/quality_start.ts): the address over the player's setting, and
// who gets the ground's light model.

import { describe, expect, it } from 'vitest';
import { clampGraphics, startPin, startsLight } from '../src/game/quality_start';

describe('the rung a match is held on from its first frame', () => {
  it('is the ladder when nobody said otherwise', () => {
    expect(startPin({ asked: null, setting: 'auto' })).toBeNull();
  });

  it("is the player's word: the floor on Low, the top on High", () => {
    expect(startPin({ asked: null, setting: 'low' })).toBe('low');
    expect(startPin({ asked: null, setting: 'high' })).toBe('full');
  });

  it("is the address's over the setting", () => {
    expect(startPin({ asked: 'full', setting: 'low' })).toBe('full');
    expect(startPin({ asked: 'low', setting: 'high' })).toBe('low');
  });
});

describe("the ground's light model", () => {
  it('goes to a player who chose Low, and is left to the device otherwise', () => {
    expect(startsLight('low')).toBe(true);
    expect(startsLight('auto')).toBe(false);
    expect(startsLight('high')).toBe(false);
  });
});

describe('a choice read back from storage', () => {
  it('is one of the three, Auto for anything else', () => {
    expect(clampGraphics('low')).toBe('low');
    expect(clampGraphics('high')).toBe('high');
    expect(clampGraphics('auto')).toBe('auto');
    expect(clampGraphics('ultra')).toBe('auto');
    expect(clampGraphics(undefined)).toBe('auto');
    expect(clampGraphics(2)).toBe('auto');
  });
});
