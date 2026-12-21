// The per-tick repaints on a page that draws slower than the world ticks
// (src/game/once_per_frame.ts): once a picture, not once a tick.

import { describe, expect, it } from 'vitest';
import { OncePerFrame } from '../src/game/once_per_frame';

function counted(): { share: OncePerFrame; runs: () => number } {
  let n = 0;
  const share = new OncePerFrame(() => {
    n++;
  });
  return { share, runs: () => n };
}

describe('work wanted once a tick', () => {
  it('runs at each tick, at once, on a page that draws faster than the world ticks', () => {
    const { share, runs } = counted();
    for (let tick = 0; tick < 20; tick++) {
      share.tick();
      expect(runs()).toBe(tick + 1);
      share.frame();
      share.frame();
      share.frame();
    }
    expect(runs()).toBe(20);
  });

  it('runs once a picture on a page that takes five ticks to draw one', () => {
    const { share, runs } = counted();
    // The first picture finds the page slow: the first tick ran at once,
    // the four after it are covered by one run.
    for (let i = 0; i < 5; i++) share.tick();
    expect(runs()).toBe(1);
    share.frame();
    expect(runs()).toBe(2);
    // From then on every tick waits for its picture.
    for (let picture = 0; picture < 10; picture++) {
      for (let i = 0; i < 5; i++) share.tick();
      expect(runs()).toBe(2 + picture);
      share.frame();
      expect(runs()).toBe(3 + picture);
    }
  });

  it('shows the last tick before a picture, never an older one', () => {
    let world = 0;
    let shown = -1;
    const share = new OncePerFrame(() => {
      shown = world;
    });
    for (let picture = 0; picture < 4; picture++) {
      for (let i = 0; i < 3; i++) {
        world++;
        share.tick();
      }
      share.frame();
      expect(shown).toBe(world);
    }
  });

  it('goes back to running at once when the page keeps up again', () => {
    const { share, runs } = counted();
    for (let i = 0; i < 3; i++) share.tick();
    share.frame();
    share.tick();
    share.frame();
    const before = runs();
    share.tick();
    expect(runs()).toBe(before + 1);
  });

  it('repaints nothing while no picture is drawn, then once', () => {
    const { share, runs } = counted();
    for (let i = 0; i < 200; i++) share.tick();
    expect(runs()).toBe(1);
    share.frame();
    expect(runs()).toBe(2);
    share.frame();
    expect(runs()).toBe(2);
  });
});
