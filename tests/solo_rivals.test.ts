import { describe, expect, it, vi } from 'vitest';
import type { SnapRoyale } from '../src/net/royale_wire';
import { humanRivals, SoloRivals } from '../src/ui/solo_rivals';

const play = { st: 'play', v: 'respawn', people: 2 } as const;

describe('Solo human arrival', () => {
  it('lasts six visible seconds on the first shared snapshot and restores the score', () => {
    const view = new SoloRivals();
    const sound = vi.fn();
    expect(view.step(play, 90, true, sound)).toBeNull();
    expect(sound).not.toHaveBeenCalled();
    expect(view.step(play, 101, false, sound)).toBe('1 human rival here');
    expect(view.step(play, 103, false, sound)).toBe('1 human rival here');
    expect(view.step(play, 103, true, sound)).toBeNull();
    expect(view.step(play, 120, false, sound)).toBe('1 human rival here');
    expect(view.step(play, 123.99, false, sound)).toBe('1 human rival here');
    expect(view.step(play, 124, false, sound)).toBeNull();
    expect(view.step(play, 200, false, sound)).toBeNull();
    expect(sound).toHaveBeenCalledOnce();
  });

  it('cancels a covered arrival when the guest has already left', () => {
    const view = new SoloRivals();
    const sound = vi.fn();
    const alone = { ...play, people: 1 };
    expect(view.step(alone, 1, false, sound)).toBeNull();
    expect(view.step(play, 2, true, sound)).toBeNull();
    expect(view.step(alone, 3, true, sound)).toBeNull();
    expect(view.step(alone, 4, false, sound)).toBeNull();
    expect(sound).not.toHaveBeenCalled();
    expect(view.step(play, 6, false, sound)).toBe('Human rival joined!');
    expect(sound).toHaveBeenCalledOnce();
    expect(view.step(alone, 6.05, false, sound)).toBeNull();
  });

  it('updates numbers immediately without playing sounds on every redial or departure', () => {
    const view = new SoloRivals();
    const sound = vi.fn();
    const show = (people: number, time: number) =>
      view.step({ ...play, people }, time, false, sound);
    expect(show(1, 0)).toBeNull();
    expect(show(2, 1)).toBe('Human rival joined!');
    expect(show(3, 2)).toBe('2 human rivals here');
    expect(show(2, 3)).toBe('1 human rival here');
    expect(show(1, 4)).toBeNull();
    expect(show(2, 5)).toBe('Human rival joined!');
    expect(show(1, 6)).toBeNull();
    expect(sound).toHaveBeenCalledOnce();
    expect(show(2, 21)).toBe('Human rival joined!');
    expect(sound).toHaveBeenCalledTimes(2);
  });

  it('ignores bots, incompatible games, and missing population', () => {
    for (const patch of [
      { st: 'drop' },
      { st: 'over' },
      { v: 'one_life' },
      { tf: {} },
      { cw: {} },
      { people: undefined },
      { people: 1 },
      { people: 0 },
      { people: 2.5 },
    ]) {
      const r = { ...play, ...patch } as SnapRoyale;
      expect(humanRivals(r)).toBe(0);
      const sound = vi.fn();
      expect(new SoloRivals().step(r, 7, false, sound)).toBeNull();
      expect(sound).not.toHaveBeenCalled();
    }
  });
});
