// What the client adds to the audience counter (src/net/stats.ts): the
// opt-out, what an address is reduced to before it leaves, and the events.

import { describe, expect, it, vi } from 'vitest';
import {
  applyChoice,
  BEFORE_SEND_NAME,
  beforeSend,
  DISABLED_KEY,
  driven,
  forgetOldLine,
  installStats,
  MATCH_ENDS,
  type MatchState,
  matchEndEvent,
  matchEndOnce,
  matchEndReporter,
  OLD_VISIT_KEY,
  openVisit,
  optedOut,
  type ReporterWindow,
  STATS_STEPS,
  type StatsStore,
  type StatsWindow,
  scrubUrl,
  sendNothing,
  statsChoice,
  trackAgain,
  trackStep,
  WAIT_TRIES,
} from '../src/net/stats';

function memory(seed: Record<string, string> = {}): StatsStore & { data: Map<string, string> } {
  const data = new Map(Object.entries(seed));
  return {
    data,
    read: (k) => data.get(k) ?? null,
    write: (k, v) => {
      data.set(k, v);
    },
    remove: (k) => {
      data.delete(k);
    },
  };
}

describe('the opt-out', () => {
  it('is read off the query and nothing else', () => {
    expect(statsChoice('?stats=off')).toBe('off');
    expect(statsChoice('?a=1&stats=on')).toBe('on');
    expect(statsChoice('?stats=maybe')).toBeNull();
    expect(statsChoice('')).toBeNull();
    expect(statsChoice('?pulse=off')).toBeNull();
  });

  it("writes the tracker's own key, and removes it on the way back", () => {
    const store = memory();
    applyChoice(store, 'off');
    expect(store.read(DISABLED_KEY)).toBe('1');
    applyChoice(store, null);
    expect(store.read(DISABLED_KEY)).toBe('1');
    applyChoice(store, 'on');
    expect(store.read(DISABLED_KEY)).toBeNull();
  });

  it('survives a store that throws', () => {
    const broken: StatsStore = {
      read: () => {
        throw new Error('denied');
      },
      write: () => {
        throw new Error('denied');
      },
      remove: () => {
        throw new Error('denied');
      },
    };
    expect(() => applyChoice(broken, 'off')).not.toThrow();
    expect(() => forgetOldLine(broken)).not.toThrow();
  });
});

describe("the previous counter's line", () => {
  it('is removed on sight', () => {
    const store = memory({ [OLD_VISIT_KEY]: '2026-09-07 stayed played' });
    forgetOldLine(store);
    expect(store.read(OLD_VISIT_KEY)).toBeNull();
    expect(store.read(DISABLED_KEY)).toBeNull();
  });

  it('carries an opt-out across', () => {
    const store = memory({ [OLD_VISIT_KEY]: 'off' });
    forgetOldLine(store);
    expect(store.read(OLD_VISIT_KEY)).toBeNull();
    expect(store.read(DISABLED_KEY)).toBe('1');
  });

  it('writes nothing for a browser that never had one', () => {
    const store = memory();
    forgetOldLine(store);
    expect(store.data.size).toBe(0);
  });
});

describe('what an address is reduced to', () => {
  it('keeps the path and the section, drops the query', () => {
    expect(scrubUrl('https://claudeoflegends.com/?join=ABCD#ladder')).toBe(
      'https://claudeoflegends.com/#ladder',
    );
    expect(scrubUrl('https://claudeoflegends.com/?confirmed=1')).toBe(
      'https://claudeoflegends.com/',
    );
    expect(scrubUrl('https://claudeoflegends.com/?discord=created')).toBe(
      'https://claudeoflegends.com/',
    );
  });

  it("keeps an announcement's words and nothing beside them", () => {
    expect(
      scrubUrl('https://claudeoflegends.com/?utm_source=reddit&join=ABCD&utm_medium=post'),
    ).toBe('https://claudeoflegends.com/?utm_source=reddit&utm_medium=post');
  });

  it('treats a path like an address and leaves nonsense alone', () => {
    expect(scrubUrl('/?join=ABCD#news')).toBe('/#news');
    expect(scrubUrl('/#news')).toBe('/#news');
    expect(scrubUrl('/#solo=abcdEFGHijklmnop')).toBe('/');
    expect(scrubUrl('https://game.example/?utm_source=ref#solo=abcdEFGHijklmnop')).toBe(
      'https://game.example/?utm_source=ref',
    );
    expect(scrubUrl('')).toBe('');
    expect(scrubUrl('not an address')).toBe('not an address');
  });

  it('is applied to the address and the referrer before every send', () => {
    const out = beforeSend('event', {
      url: 'https://claudeoflegends.com/?join=ABCD',
      referrer: 'https://www.reddit.com/r/gamedev/comments/abc/x/?share_id=1',
      name: 'played',
      data: { k: 1 },
    });
    expect(out.url).toBe('https://claudeoflegends.com/');
    expect(out.referrer).toBe('https://www.reddit.com/r/gamedev/comments/abc/x/');
    expect(out.name).toBe('played');
    expect(out.data).toEqual({ k: 1 });
  });

  it('leaves a record with no address alone', () => {
    expect(beforeSend('identify', { id: 'x' })).toEqual({ id: 'x' });
  });

  it('names the site a link came from when the app sent no referrer but its utm_source', () => {
    const out = beforeSend('event', {
      url: 'https://claudeoflegends.com/?utm_source=chatgpt.com',
      referrer: '',
    });
    expect(out.url).toBe('https://claudeoflegends.com/?utm_source=chatgpt.com');
    expect(out.referrer).toBe('https://chatgpt.com/');
  });

  it('keeps a real referrer, and a utm_source that is not a site, as they are', () => {
    const real = beforeSend('event', {
      url: 'https://claudeoflegends.com/?utm_source=chatgpt.com',
      referrer: 'https://www.google.com/',
    });
    expect(real.referrer).toBe('https://www.google.com/');
    const word = beforeSend('event', {
      url: 'https://claudeoflegends.com/?utm_source=discord',
      referrer: '',
    });
    expect(word.referrer).toBe('');
  });
});

describe('the events', () => {
  it('name what the privacy page names', () => {
    expect([...STATS_STEPS]).toEqual(['stayed', 'played', 'form', 'account']);
  });

  it('reach the tracker when there is one, and nobody otherwise', () => {
    const track = vi.fn();
    trackStep('played', { umami: { track } });
    expect(track).toHaveBeenCalledWith('played');
    expect(() => trackStep('played', {})).not.toThrow();
    expect(() =>
      trackStep('played', {
        umami: {
          track: () => {
            throw new Error('down');
          },
        },
      }),
    ).not.toThrow();
  });
});

describe('how a match ended', () => {
  it('is finished with a winner and left without one, in minutes, by mode', () => {
    expect(matchEndEvent(1, 25 * 60 + 20, 'practice')).toEqual({
      name: 'finished',
      data: { minutes: 25, mode: 'practice' },
    });
    expect(matchEndEvent(null, 95, 'online')).toEqual({
      name: 'left',
      data: { minutes: 2, mode: 'online' },
    });
    expect(matchEndEvent(null, 0, 'practice').data.minutes).toBe(0);
    expect(matchEndEvent(null, Number.NaN, 'practice').data.minutes).toBe(0);
    expect([...MATCH_ENDS]).toEqual(['finished', 'left']);
  });

  it("carries a battle royale's seconds held and whether it dropped in", () => {
    // The match's clock is not the time held: a drop-in joins minutes in.
    expect(matchEndEvent(null, 8 * 60, 'royale', 'respawn', { held: 41.6, dropIn: true })).toEqual({
      name: 'left',
      data: { minutes: 8, mode: 'royale', variant: 'respawn', held: 42, dropIn: true },
    });
    expect(matchEndEvent(1, 610, 'royale', 'respawn', { held: 600, dropIn: false }).data).toEqual({
      minutes: 10,
      mode: 'royale',
      variant: 'respawn',
      held: 600,
      dropIn: false,
    });
    expect(matchEndEvent(null, 60, 'royale', 'one_life', { held: Number.NaN }).data.held).toBe(0);
    // A Thornfray is its own mode, six bouts counted as one match.
    expect(matchEndEvent(0, 12 * 60, 'thornfray', undefined, { held: 700 }).data).toEqual({
      minutes: 12,
      mode: 'thornfray',
      held: 700,
    });
    // A match that says neither carries neither.
    expect(matchEndEvent(null, 60, 'online').data).toEqual({ minutes: 1, mode: 'online' });
  });

  it('names a battle royale apart from a 5v5, with its rule set', () => {
    expect(matchEndEvent(null, 5 * 60, 'royale', 'respawn')).toEqual({
      name: 'left',
      data: { minutes: 5, mode: 'royale', variant: 'respawn' },
    });
    expect(matchEndEvent(1, 9 * 60, 'royale', 'one_life').data).toEqual({
      minutes: 9,
      mode: 'royale',
      variant: 'one_life',
    });
  });

  // A window with a tracker and the page's lifecycle events, both fakes.
  function fakeWindow(): ReporterWindow & { track: ReturnType<typeof vi.fn>; fire(): void } {
    const track = vi.fn();
    const listeners = new Map<string, () => void>();
    return {
      umami: { track },
      track,
      addEventListener: (type, listener) => {
        listeners.set(type, listener);
      },
      removeEventListener: (type) => {
        listeners.delete(type);
      },
      fire: () => listeners.get('pagehide')?.(),
    };
  }

  it('is said once, when the winner shows, and never again on the way out', () => {
    const win = fakeWindow();
    const state: MatchState = { winner: null, seconds: 0 };
    const ends = matchEndReporter('practice', () => state, win);
    state.winner = 1;
    state.seconds = 20 * 60;
    ends.report();
    // The exit, minutes later: the same match, already told.
    state.seconds = 23 * 60;
    ends.report();
    ends.dispose();
    win.fire();
    expect(win.track).toHaveBeenCalledTimes(1);
    expect(win.track).toHaveBeenCalledWith('finished', { minutes: 20, mode: 'practice' });
  });

  it('is left when the page goes away mid-match, with the clock as it stood', () => {
    const win = fakeWindow();
    const state: MatchState = { winner: null, seconds: 4 * 60 + 40 };
    matchEndReporter('online', () => state, win);
    win.fire();
    win.fire();
    expect(win.track).toHaveBeenCalledTimes(1);
    expect(win.track).toHaveBeenCalledWith('left', { minutes: 5, mode: 'online' });
  });

  it('tells a battle royale and its rule set on the way out', () => {
    const win = fakeWindow();
    const state: MatchState = { winner: null, seconds: 6 * 60 };
    matchEndReporter({ mode: 'royale', variant: 'one_life' }, () => state, win);
    win.fire();
    expect(win.track).toHaveBeenCalledWith('left', {
      minutes: 6,
      mode: 'royale',
      variant: 'one_life',
    });
  });

  it('tells the seconds held and the drop-in on the way out', () => {
    const win = fakeWindow();
    const state: MatchState = { winner: null, seconds: 300, held: 39.2, dropIn: true };
    matchEndReporter({ mode: 'royale', variant: 'respawn' }, () => state, win);
    win.fire();
    expect(win.track).toHaveBeenCalledWith('left', {
      minutes: 5,
      mode: 'royale',
      variant: 'respawn',
      held: 39,
      dropIn: true,
    });
  });

  it('stops listening once disposed, and still reports on the way out', () => {
    const win = fakeWindow();
    const state: MatchState = { winner: null, seconds: 90 };
    const ends = matchEndReporter('practice', () => state, win);
    ends.report();
    ends.dispose();
    win.fire();
    expect(win.track).toHaveBeenCalledTimes(1);
    expect(win.track).toHaveBeenCalledWith('left', { minutes: 2, mode: 'practice' });
  });

  it('hands anything else a match says once the same state, once', () => {
    const win = fakeWindow();
    const state: MatchState = { winner: null, seconds: 30 };
    const send = vi.fn();
    const once = matchEndOnce(() => state, send, win);
    state.winner = 1;
    state.seconds = 600;
    win.fire();
    once.report();
    once.dispose();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith({ winner: 1, seconds: 600 });
  });

  it('asks nothing of a window with no tracker and no events', () => {
    const state: MatchState = { winner: 0, seconds: 600 };
    const ends = matchEndReporter('practice', () => state, {});
    expect(() => {
      ends.report();
      ends.dispose();
    }).not.toThrow();
  });
});

describe('a match played again', () => {
  it("is 'again', with the mode and the rule set", () => {
    const track = vi.fn();
    trackAgain({ mode: 'royale', variant: 'one_life' }, { umami: { track } });
    expect(track).toHaveBeenCalledWith('again', { mode: 'royale', variant: 'one_life' });
    trackAgain({ mode: 'online' }, { umami: { track } });
    expect(track).toHaveBeenLastCalledWith('again', { mode: 'online' });
  });

  it('stays silent with a tracker that throws, or none', () => {
    const broken = {
      umami: {
        track: () => {
          throw new Error('down');
        },
      },
    };
    expect(() => trackAgain({ mode: 'royale', variant: 'respawn' }, broken)).not.toThrow();
    expect(() => trackAgain({ mode: 'royale', variant: 'respawn' }, {})).not.toThrow();
  });
});

describe('the install', () => {
  it('drops the old line, applies the choice, and hangs the hook on the window', () => {
    const store = memory({ [OLD_VISIT_KEY]: '2026-09-07' });
    const win: StatsWindow = {};
    installStats(win, '?stats=off', store);
    expect(store.read(OLD_VISIT_KEY)).toBeNull();
    expect(store.read(DISABLED_KEY)).toBe('1');
    expect(win[BEFORE_SEND_NAME]).toBe(beforeSend);
  });
});

describe('opening a visit', () => {
  function fakeDoc(id: string | null): Document {
    return {
      readyState: 'complete',
      querySelector: () => (id === null ? null : { getAttribute: () => id }),
      addEventListener: () => undefined,
    } as unknown as Document;
  }

  it('names the browser before the page view, in that order', () => {
    const calls: string[] = [];
    const win: StatsWindow = {
      umami: {
        track: () => calls.push('track'),
        identify: (id: string) => calls.push(`identify ${id}`),
      },
    };
    installStats(win, '', memory(), fakeDoc('f'.repeat(32)));
    expect(calls).toEqual([`identify ${'f'.repeat(32)}`, 'track']);
  });

  it('still sends the view when the page carries no id', () => {
    const calls: string[] = [];
    const win: StatsWindow = { umami: { track: () => calls.push('track') } };
    installStats(win, '', memory(), fakeDoc(null));
    expect(calls).toEqual(['track']);
  });

  it('says nothing at all for a browser that asked out', () => {
    const calls: string[] = [];
    const win: StatsWindow = {
      umami: { track: () => calls.push('track'), identify: () => calls.push('identify') },
    };
    installStats(win, '?stats=off', memory(), fakeDoc('f'.repeat(32)));
    expect(calls).toEqual([]);
    expect(optedOut(memory({ [DISABLED_KEY]: '1' }))).toBe(true);
  });

  it('waits for the tracker, which is deferred and has not run yet', () => {
    // Both scripts are deferred, so the document is parsed and the
    // tracker is still absent: waiting on the document sends nothing.
    const calls: string[] = [];
    const waiting: (() => void)[] = [];
    const win: StatsWindow = {};
    openVisit(win, 'c'.repeat(32), (fn) => waiting.push(fn));
    expect(calls).toEqual([]);
    expect(waiting).toHaveLength(1);
    // The tracker's script runs.
    win.umami = {
      track: () => calls.push('track'),
      identify: (id: string) => calls.push(`identify ${id}`),
    };
    waiting.shift()?.();
    expect(calls).toEqual([`identify ${'c'.repeat(32)}`, 'track']);
  });

  it('stops asking for a tracker that never comes', () => {
    let scheduled = 0;
    const run: (() => void)[] = [];
    openVisit({}, null, (fn) => {
      scheduled++;
      run.push(fn);
    });
    // Every retry it was handed, run to the end.
    while (run.length > 0) run.shift()?.();
    expect(scheduled).toBe(WAIT_TRIES);
  });

  it('minds a page with no tracker on it', () => {
    expect(() => installStats({}, '', memory(), fakeDoc('a'.repeat(32)))).not.toThrow();
  });

  it('says nothing at all for a browser a program drives', () => {
    const calls: string[] = [];
    const win: StatsWindow = {
      umami: { track: () => calls.push('track'), identify: () => calls.push('identify') },
    };
    installStats(win, '', memory(), fakeDoc('f'.repeat(32)), { webdriver: true });
    expect(calls).toEqual([]);
    // Whatever the tracker sends on its own goes through the hook, and the
    // hook hands back nothing.
    expect(win[BEFORE_SEND_NAME]).toBe(sendNothing);
    expect(win[BEFORE_SEND_NAME]?.('event', { url: '/' })).toBeNull();
  });
});

describe('a browser driven by a program', () => {
  const MAC =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko)';
  const brands = (version: string, ...more: string[]) => ({
    brands: [
      { brand: 'Chromium', version },
      { brand: 'Not/A)Brand', version: '8' },
      ...more.map((brand) => ({ brand, version })),
    ],
  });

  it('carries the flag', () => {
    expect(driven({ webdriver: true, userAgent: `${MAC} Chrome/158.0.0.0 Safari/537.36` })).toBe(
      true,
    );
  });

  it('names a version its engine is not', () => {
    expect(
      driven({
        webdriver: false,
        userAgent: `${MAC} Chrome/130.0.0.0 Safari/537.36`,
        userAgentData: brands('159'),
      }),
    ).toBe(true);
  });

  it('names Safari on an engine that is Chromium', () => {
    expect(
      driven({
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 15_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.0 Mobile/15E148 Safari/604.1',
        userAgentData: brands('159'),
      }),
    ).toBe(true);
  });

  it('is not a browser that names itself as its engine does', () => {
    const chrome = `${MAC} Chrome/158.0.0.0 Safari/537.36`;
    expect(driven({ userAgent: chrome, userAgentData: brands('158', 'Google Chrome') })).toBe(
      false,
    );
    // Another browser on the same engine: its own name beside the engine's.
    expect(
      driven({
        webdriver: false,
        userAgent: `${chrome} Edg/158.0.0.0`,
        userAgentData: brands('158', 'Microsoft Edge'),
      }),
    ).toBe(false);
    // An engine's version read by its first number only.
    expect(
      driven({
        userAgent: `${MAC} Chrome/15.0.0.0 Safari/537.36`,
        userAgentData: brands('158', 'Google Chrome'),
      }),
    ).toBe(true);
  });

  it('is not a browser that says nothing of its engine', () => {
    // Safari and Firefox carry no such list, on a phone or a desktop.
    expect(
      driven({
        webdriver: false,
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
      }),
    ).toBe(false);
    expect(
      driven({
        userAgent: 'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0',
      }),
    ).toBe(false);
    expect(driven({})).toBe(false);
    // An app's own name over the engine's, with no claim to be another browser.
    expect(driven({ userAgent: 'SomeApp/3.2 (Android 15)', userAgentData: brands('158') })).toBe(
      false,
    );
  });
});
