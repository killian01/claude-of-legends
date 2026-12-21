import { describe, expect, it, vi } from 'vitest';
import { REPLAY_WINDOW_MS, SoloSession, soloSession } from '../src/net/solo_session';

class Tab extends EventTarget {
  visibilityState: DocumentVisibilityState = 'visible';
  show() {
    this.visibilityState = 'visible';
    this.dispatchEvent(new Event('visibilitychange'));
  }
}

function flow() {
  const tab = new Tab();
  const track = vi.fn();
  let time = 0;
  const start = (clickedAt: number | null = null, covered = false) => {
    const session = new SoloSession(
      clickedAt,
      tab,
      { umami: { track } },
      () => time,
      clickedAt === null ? 'pick' : 'again',
    );
    if (!covered) session.reveal();
    return session;
  };
  return {
    tab,
    track,
    start,
    advance: (ms: number) => {
      time += ms;
    },
  };
}

describe('one Solo Respawn attempt per presentation', () => {
  it('distinguishes a visible match, a card, a click and the next actual frame', async () => {
    const { start, track, advance } = flow();
    const first = start();
    first.watch(Promise.resolve());
    await Promise.resolve();
    first.card();
    first.card();
    const clicked = first.finish(true);
    expect(first.finish(true)).toBeNull();
    const second = start(clicked);
    expect(track.mock.calls).toEqual([
      ['solo_shown', { replay: false, entry: 'pick' }],
      ['solo_card'],
      ['solo_again'],
    ]);
    advance(REPLAY_WINDOW_MS);
    second.watch(Promise.resolve());
    second.watch(Promise.resolve());
    await Promise.resolve();
    expect(track.mock.calls.at(-1)).toEqual(['solo_shown', { replay: true, entry: 'again' }]);
    expect(track).toHaveBeenCalledTimes(4);
    second.finish(false);
  });

  it('does not confirm a click on timeout, a refused match or a late frame after leaving', async () => {
    const { start, track } = flow();
    start(0).finish(false);
    const failed = start(0);
    failed.watch(Promise.reject(new Error('draw failed')));
    failed.watch(Promise.resolve());
    expect(failed.finish(true)).toBeNull();
    await Promise.resolve();
    expect(track).not.toHaveBeenCalled();
  });

  it('counts nothing on cancellation behind the joining cover, even after an early result', async () => {
    const { start, tab, track } = flow();
    const blocked = start(null, true);
    blocked.watch(Promise.resolve());
    await Promise.resolve();
    blocked.card();
    tab.show();
    expect(blocked.finish(false)).toBeNull();
    blocked.reveal();
    expect(track).not.toHaveBeenCalled();
    const result = start(null, true);
    result.card();
    expect(track).not.toHaveBeenCalled();
    result.reveal();
    result.watch(Promise.resolve());
    await Promise.resolve();
    expect(track.mock.calls).toEqual([['solo_card']]);
    result.finish(false);
  });

  it('counts a delayed first picture after the joining timeout only when drawn', async () => {
    const { start, track } = flow();
    const waiting = start(null, true);
    waiting.watch(Promise.resolve());
    waiting.reveal();
    expect(track).not.toHaveBeenCalled();
    await Promise.resolve();
    expect(track.mock.calls).toEqual([['solo_shown', { replay: false, entry: 'pick' }]]);
    waiting.finish(false);
  });

  it('uses the held seat on hello, even when it differs from the requested pick', async () => {
    expect(soloSession(undefined, 0, 'pick')).toBeNull();
    expect(soloSession({ v: 'one_life', seats: 50 }, 0, 'pick')).toBeNull();
    expect(soloSession({ v: 'respawn', c: 3, seats: 48 }, 0, 'pick')).toBeNull();
    expect(soloSession({ v: 'respawn', c: 5, seats: 50 }, 0, 'pick')).toBeNull();
    const tab = new Tab();
    const track = vi.fn();
    vi.stubGlobal('document', tab);
    vi.stubGlobal('window', { umami: { track } });
    try {
      for (const resumed of [true, undefined] as const) {
        const solo = soloSession(
          { v: 'respawn', seats: 50, resumed },
          performance.now(),
          resumed ? 'again' : 'other',
        )!;
        expect(solo).toBeInstanceOf(SoloSession);
        solo.watch(Promise.resolve());
        await Promise.resolve();
        solo.reveal();
        solo.finish(false);
      }
      expect(track.mock.calls).toEqual([
        ['solo_shown', { replay: false, entry: 'resume' }],
        ['solo_shown', { replay: false, entry: 'other' }],
      ]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('waits for visibility and excludes elapsed replays and hidden matches that ended', async () => {
    const { start, track, tab, advance } = flow();
    tab.visibilityState = 'hidden';
    const match = start(0);
    match.watch(Promise.resolve());
    await Promise.resolve();
    expect(track).not.toHaveBeenCalled();
    advance(REPLAY_WINDOW_MS + 1);
    tab.show();
    tab.show();
    match.finish(false);
    expect(track.mock.calls).toEqual([['solo_shown', { replay: false, entry: 'again' }]]);
    tab.visibilityState = 'hidden';
    const ended = start();
    ended.watch(Promise.resolve());
    await Promise.resolve();
    ended.card();
    tab.show();
    ended.finish(false);
    expect(track.mock.calls).toEqual([
      ['solo_shown', { replay: false, entry: 'again' }],
      ['solo_card'],
    ]);
  });

  it('does not depend on a working counter', () => {
    for (const win of [
      {},
      {
        umami: {
          track: () => {
            throw new Error('offline');
          },
        },
      },
    ]) {
      const session = new SoloSession(null, new Tab(), win, () => 1, 'pick');
      session.reveal();
      session.card();
      expect(session.finish(true)).toBe(1);
    }
  });
});
