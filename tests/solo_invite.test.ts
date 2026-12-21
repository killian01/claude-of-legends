import { describe, expect, it, vi } from 'vitest';
import { soloInviteUrl, watchSoloInvite } from '../src/game/solo_invite';

function home(path = '/?theme=day') {
  const events = new EventTarget();
  const location = new URL(path, 'https://game.test');
  const state = { loc: 0 };
  const replaceState = vi.fn((_state: unknown, _title: string, path: string) => {
    location.href = new URL(path, location).href;
  });
  const win = Object.assign(events, {
    location,
    history: { state, replaceState },
  }) as unknown as Window;
  const pick = vi.fn();
  const stop = watchSoloInvite(pick, win);
  const change = (hash: string) => {
    location.hash = hash;
    events.dispatchEvent(new Event('hashchange'));
  };
  return { change, stop, location, replaceState, state, pick };
}
const key = 'abcdEFGHijkl0123';
const hash = new URL(soloInviteUrl(key, 'https://game.test')).hash;

describe('a friend link already present when returning home', () => {
  it('lets home finish mounting before consuming the fragment once', async () => {
    const { change, location, pick, replaceState, state } = home(`/?theme=day${hash}`);
    expect(pick).not.toHaveBeenCalled();
    expect(location.hash).toBe(hash);
    await Promise.resolve();
    expect(location.href).toBe('https://game.test/?theme=day');
    expect(replaceState).toHaveBeenCalledWith(state, '', '/?theme=day');
    expect(pick).toHaveBeenCalledWith(key);
    change(hash);
    expect(pick).toHaveBeenCalledOnce();
    expect(replaceState).toHaveBeenCalledOnce();
  });

  it('cancels the queued check when home closes immediately', async () => {
    const { change, stop, pick, replaceState } = home(`/${hash}`);
    stop();
    change(hash);
    await Promise.resolve();
    expect(pick).not.toHaveBeenCalled();
    expect(replaceState).not.toHaveBeenCalled();
  });

  it('leaves a newer section alone and still accepts a later invite', async () => {
    const { change, location, pick, replaceState } = home(`/${hash}`);
    location.hash = '#ladder';
    await Promise.resolve();
    expect(pick).not.toHaveBeenCalled();
    expect(replaceState).not.toHaveBeenCalled();
    change(hash);
    expect(pick).toHaveBeenCalledWith(key);
  });

  it('only uses the newer link if hashchange beats the queued check', async () => {
    const { change, pick, replaceState } = home(`/${hash}`);
    const newer = 'abcdef01234567_-';
    change(`#solo=${newer}`);
    change(hash);
    await Promise.resolve();
    expect(pick).toHaveBeenCalledWith(newer);
    expect(pick).toHaveBeenCalledOnce();
    expect(replaceState).toHaveBeenCalledOnce();
  });

  it.each(['/?join=ABCDEF', '/?confirmed=0', '/?discord=failed', '/reset?token=example'])(
    'keeps %s in control even on a subsequent hashchange',
    async (path) => {
      const { change, pick, replaceState } = home(path + hash);
      await Promise.resolve();
      change(hash);
      expect(pick).not.toHaveBeenCalled();
      expect(replaceState).not.toHaveBeenCalled();
    },
  );
});

describe('a friend link pasted on an open home screen', () => {
  it('only consumes one current valid invite, preserving history state and query', () => {
    const { change, location, replaceState, state, pick } = home();
    for (const fragment of ['#ladder', '#solo=bad', `${hash}&next=elsewhere`, '']) change(fragment);
    expect(pick).not.toHaveBeenCalled();
    expect(replaceState).not.toHaveBeenCalled();
    change(hash);
    expect(location.href).toBe('https://game.test/?theme=day');
    expect(replaceState).toHaveBeenCalledWith(state, '', '/?theme=day');
    expect(pick).toHaveBeenCalledWith(key);
    change(hash);
    expect(pick).toHaveBeenCalledOnce();
  });

  it('stops listening as soon as the player leaves home', () => {
    const { change, stop, pick, replaceState } = home();
    stop();
    change(hash);
    expect(pick).not.toHaveBeenCalled();
    expect(replaceState).not.toHaveBeenCalled();
  });
});
