import { afterEach, describe, expect, it } from 'vitest';
import { takeWear, wearNext, wornNext } from '../src/game/wear_next';
import { countTakedowns } from '../src/net/earned_skins';
import type { Progress } from '../src/net/progress';
import { earnedSkinIndex } from '../src/sim/content/skins';
import { earnedState, skinReward, skinToPlay, takedownWords } from '../src/ui/earned_pick';

const earned = earnedSkinIndex('dain');
const fresh = (): Progress => ({ champions: {} }) as unknown as Progress;

describe('what a pick says about the earned skin', () => {
  it('is locked with its count until earned', () => {
    const state = earnedState(null, 'dain')!;
    expect(state).toMatchObject({ index: earned, name: 'Blue Ember', locked: true });
    expect(takedownWords(state)).toBe('0 / 50 takedowns');
    expect(takedownWords({ takedowns: 9, goal: 200, per: 3 })).toBe('9 / 200 (3 for 1)');
  });

  it('plays the last wearable skin while a locked one is on show', () => {
    expect(skinToPlay(null, 'dain', earned, 2)).toBe(2);
    expect(skinToPlay(null, 'dain', 1, 2)).toBe(1);
    const progress = fresh();
    countTakedowns(progress, 'dain', 50, 1000);
    expect(skinToPlay(progress, 'dain', earned, 0)).toBe(earned);
  });
});

describe('what the end of a match says', () => {
  it('fills from the count before the match to the count after it', () => {
    const progress = fresh();
    countTakedowns(progress, 'dain', 5, 1000);
    expect(skinReward(progress, 'dain', 2000)).toMatchObject({
      from: 0,
      to: 5,
      goal: 50,
      unlocked: false,
    });
  });

  it('marks the match that earned it, and says nothing after', () => {
    const progress = fresh();
    countTakedowns(progress, 'dain', 45, 1000);
    countTakedowns(progress, 'dain', 9, 500_000);
    expect(skinReward(progress, 'dain', 501_000)).toMatchObject({
      from: 45,
      to: 50,
      goal: 50,
      unlocked: true,
      stamp: 500_000,
    });
    countTakedowns(progress, 'dain', 3, 900_000);
    expect(skinReward(progress, 'dain', 901_000)).toBeNull();
  });
});

describe('Play it now', () => {
  afterEach(() => {
    takeWear();
  });

  it('puts the skin on the next pick of that champion, once', () => {
    wearNext('dain', earned);
    expect(wornNext({ championId: 'sylra', skin: 0 }).skin).toBe(0);
    expect(wornNext({ championId: 'dain', skin: 0 }).skin).toBe(earned);
    expect(wornNext({ championId: 'dain', skin: 0 }).skin).toBe(0);
  });

  it('is handed to champion select whole', () => {
    wearNext('dain', earned);
    expect(takeWear()).toEqual({ championId: 'dain', skin: earned });
    expect(takeWear()).toBeNull();
  });
});
