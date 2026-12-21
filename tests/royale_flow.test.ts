// After a battle royale (src/game/royale_flow.ts): Play again and the other
// rule set go straight into a match with the same pick; the rest leaves.

import { describe, expect, it } from 'vitest';
import { nextStep } from '../src/game/flow';
import { RoyaleRun, royaleNext } from '../src/game/royale_flow';
import { type RoyaleEntry, royaleEnterMsg } from '../src/net/royale_client';
import { seatNotice } from '../src/ui/champion_goal';

describe('after a battle royale', () => {
  const requested: RoyaleEntry = { championId: 'ashvyn', sigils: ['riftstep', 'mend'], skin: 1 };
  const actual: RoyaleEntry = { championId: 'dain', sigils: ['sear', 'zephyr'], skin: 0 };
  const respawn = { v: 'respawn', seats: 50 } as const;

  it('replays the resumed champion, mode, sigils and skin while leaving the menu choice alone', () => {
    const menu = { ...requested, crew: 3 as const };
    const run = new RoyaleRun('one_life', menu);
    run.takeSeat({ ...respawn, resumed: true }, actual);
    expect(seatNotice(menu.championId, actual.championId, 'Dain, Emberfist', run.variant)).toBe(
      'Welcome back. Your Respawn match resumed as Dain.',
    );
    expect(royaleNext('again', run.variant)).toEqual({ to: 'match', variant: 'respawn' });
    expect(royaleNext('other', run.variant)).toEqual({ to: 'match', variant: 'one_life' });
    expect(royaleEnterMsg(run.variant, run.pick)).toEqual({ t: 'royale', v: 'respawn', ...actual });
    expect(menu).toEqual({ ...requested, crew: 3 });
  });

  it('keeps the replay attempt but never hands a score to a substitute', () => {
    const run = new RoyaleRun('respawn', requested);
    run.previousScore = 7;
    run.replayAt = 42;
    run.takeSeat(respawn, actual);
    expect(run.previousScore).toBeNull();
    expect(run.replayAt).toBe(42);
    expect(run.pick).toEqual(actual);
    run.previousScore = 0;
    run.takeSeat(respawn, actual);
    expect(run.previousScore).toBe(0);
    run.previousScore = 4;
    run.takeSeat(respawn, { ...actual, skin: 1 });
    expect(run.previousScore).toBe(4);
    expect(run.pick.skin).toBe(1);
    run.takeSeat({ ...respawn, resumed: true }, actual);
    expect(run.previousScore).toBeNull();
    expect(run.replayAt).toBeNull();
  });

  it('replays a held crew with the old server fallback and never keeps its Solo goal', () => {
    const run = new RoyaleRun('respawn', requested);
    run.previousScore = 3;
    run.replayAt = 70;
    run.takeSeat({ v: 'one_life', seats: 50, c: 5 }, { ...actual, sigils: [] });
    expect(run.previousScore).toBeNull();
    expect(run.replayAt).toBeNull();
    expect(royaleEnterMsg(run.variant, run.pick)).toEqual({
      t: 'royale',
      v: 'one_life',
      c: 5,
      ...actual,
      sigils: requested.sigils,
    });
  });

  it("plays the same rule set again: Respawn's Play the next match enters anew", () => {
    expect(royaleNext('again', 'respawn')).toEqual({ to: 'match', variant: 'respawn' });
    expect(royaleNext('again', 'one_life')).toEqual({ to: 'match', variant: 'one_life' });
  });

  it('tries the other rule set', () => {
    expect(royaleNext('other', 'respawn')).toEqual({ to: 'match', variant: 'one_life' });
    expect(royaleNext('other', 'one_life')).toEqual({ to: 'match', variant: 'respawn' });
  });

  it('leaves for home on the menu', () => {
    expect(royaleNext('menu', 'respawn')).toEqual({ to: 'home' });
    expect(royaleNext('menu', 'one_life')).toEqual({ to: 'home' });
  });

  it('is home for the outer loop once its own loop is over', () => {
    for (const action of ['menu', 'again', 'other'] as const) {
      expect(nextStep(action, 'royale')).toBe('home');
    }
    // Outside a battle royale there is no other rule set to try.
    expect(nextStep('other', 'queue')).toBe('home');
    expect(nextStep('other', 'practice')).toBe('home');
  });
});
