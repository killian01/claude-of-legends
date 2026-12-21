// The landing's presence line (src/ui/landing_presence.ts, ADR 0025): what
// it says when people are on, and that it says nothing when nobody is.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { JOIN_UNTIL_END_S } from '../src/sim/royale/types';
import {
  compactPresence,
  fetchPresence,
  mountPresence,
  PRESENCE_ROUTE,
  presenceAfter,
  presenceLine,
  thornfrayLine,
} from '../src/ui/landing_presence';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('the presence line', () => {
  it('keeps the preview timer tied to a joinable battle royale', () => {
    const off = { playing: 0, queued: 0, joinable: false };
    const royale = { playing: 0, soloPlaying: 0, joinable: true, endsInS: 192 };
    expect(compactPresence({ ...off, royale })).toBe('Solo Respawn · Bots only · 3:12');
    expect(compactPresence({ ...off, royale: { ...royale, joinable: false } })).toBeNull();
    expect(compactPresence({ ...off, queued: 2 })).toBe('5v5 · Join queue');
    expect(compactPresence(off)).toBeNull();
  });

  it('says so when a match someone can join has people in it', () => {
    expect(presenceLine({ playing: 1, queued: 0, joinable: true })).toMatch(/Someone.*Jump in/);
    expect(presenceLine({ playing: 3, queued: 0, joinable: true })).toMatch(/^3 people/);
  });

  it('falls back to the queue, and says nothing when nobody is on', () => {
    expect(presenceLine({ playing: 2, queued: 1, joinable: false })).toMatch(/waiting/);
    expect(presenceLine({ playing: 0, queued: 2, joinable: false })).toMatch(
      /^2 people are waiting/,
    );
    expect(presenceLine({ playing: 2, queued: 0, joinable: false })).toBeNull();
    expect(presenceLine({ playing: 0, queued: 0, joinable: false })).toBeNull();
  });

  it('counts the humans in the chosen Solo alone and distinguishes bots from unknown seats', () => {
    const none = { playing: 0, queued: 0, joinable: false };
    const royale = { playing: 67, joinable: true, endsInS: 372 };
    const on = { ...none, royale: { ...royale, soloPlaying: 0 } };
    expect(presenceLine(on)).toBe('Solo Respawn is running with bots only, 6:12 left.');
    expect(compactPresence({ ...none, royale })).toBe('Solo Respawn · 6:12 left');
    expect(presenceLine({ ...none, royale })).toBe('Solo Respawn is running, 6:12 left.');
    const someone = { ...none, royale: { ...royale, soloPlaying: 1 } };
    expect(compactPresence(someone)).toBe('Solo Respawn · 1 human + bots');
    expect(presenceLine(someone)).toBe('1 person is playing Solo Respawn with bots.');
    const two = { ...none, royale: { ...royale, soloPlaying: 2 } };
    expect(compactPresence(two)).toBe('Solo Respawn · 2 humans + bots');
    expect(presenceLine(two)).toBe('2 people are playing Solo Respawn with bots.');
    expect(compactPresence({ ...on, queued: 1 })).toBe('5v5 · Join queue');
    expect(compactPresence({ ...two, queued: 1 })).toBe('Solo Respawn · 2 humans + bots');
    expect(
      compactPresence({ ...none, royale: { ...royale, soloPlaying: 49 } })!.length,
    ).toBeLessThanOrEqual(32);
    expect(presenceLine({ ...two, royale: { ...two.royale, joinable: false } })).toBeNull();
    expect(presenceLine(presenceAfter(on, 12_400))).toMatch(/, 6:00 left/);
    // The button stops advertising this match even between polls.
    expect(compactPresence(presenceAfter(two, (372 - JOIN_UNTIL_END_S) * 1000))).toBeNull();
    expect(presenceLine(presenceAfter(on, 400_000))).toBeNull();
  });

  it('routes the button to the match described, including a change between polls', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('window', { setInterval, clearInterval });
    vi.stubGlobal('document', { hidden: false });
    const state = {
      playing: 1,
      queued: 0,
      joinable: true,
      royale: { playing: 7, soloPlaying: 1, joinable: true, endsInS: JOIN_UNTIL_END_S + 2 },
    };
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify(state)));
    const words = { textContent: '' };
    const button = {
      tagName: 'BUTTON',
      isConnected: true,
      hidden: true,
      dataset: { mode: '' },
      querySelector: () => words,
    };
    try {
      mountPresence(button as unknown as HTMLElement, null, compactPresence);
      await vi.advanceTimersByTimeAsync(0);
      expect(button.hidden).toBe(false);
      expect(words.textContent).toBe('Solo Respawn · 1 human + bots');
      expect(button.dataset.mode).toBe('respawn');
      await vi.advanceTimersByTimeAsync(2000);
      expect(words.textContent).toBe('5v5 · Join now');
      expect(button.dataset.mode).toBe('classic');
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it('never infers Solo players from global activity or an invalid local count', async () => {
    for (const n of [undefined, -1, 0.1, '1', null, 3]) {
      const state = {
        playing: 0,
        queued: 0,
        joinable: false,
        royale: { playing: 2, soloPlaying: n, joinable: true, endsInS: 300 },
      };
      const read = await fetchPresence(async () => new Response(JSON.stringify(state)));
      expect(read?.royale?.soloPlaying).toBeUndefined();
      expect(compactPresence(read!)).toBe('Solo Respawn · 5:00 left');
    }
  });

  it('reads the route, and answers null for anything it cannot trust', async () => {
    let asked = '';
    const ok = (async (input: RequestInfo | URL) => {
      asked = String(input);
      return new Response(JSON.stringify({ playing: 2, queued: 0, joinable: true }));
    }) as typeof fetch;
    expect(await fetchPresence(ok)).toEqual({ playing: 2, queued: 0, joinable: true });
    const royale = (async () =>
      new Response(
        JSON.stringify({
          playing: 0,
          queued: 0,
          joinable: false,
          royale: { playing: 0, joinable: true, endsInS: 300 },
        }),
      )) as typeof fetch;
    expect((await fetchPresence(royale))?.royale).toEqual({
      playing: 0,
      joinable: true,
      endsInS: 300,
    });
    expect(asked).toBe(PRESENCE_ROUTE);
    const bad = (async () => new Response(JSON.stringify({ playing: 'x' }))) as typeof fetch;
    expect(await fetchPresence(bad)).toBeNull();
    const gone = (async () => {
      throw new Error('down');
    }) as typeof fetch;
    expect(await fetchPresence(gone)).toBeNull();
  });

  it("says the Thornfray's gathering, then the people in one, on its own way in", () => {
    const none = { playing: 0, queued: 0, joinable: false };
    // No block from an older server, or nobody in either: nothing said.
    expect(thornfrayLine(none)).toBeNull();
    expect(thornfrayLine({ ...none, thornfray: { playing: 0, gathering: 0 } })).toBeNull();
    // A gathering to join comes first: the way in joins it.
    expect(thornfrayLine({ ...none, thornfray: { playing: 5, gathering: 2 } })).toBe(
      'Gathering now: 2 of 8. Join in.',
    );
    expect(thornfrayLine({ ...none, thornfray: { playing: 0, gathering: 1 } })).toBe(
      'Gathering now: 1 of 8. Join in.',
    );
    expect(thornfrayLine({ ...none, thornfray: { playing: 1, gathering: 0 } })).toBe(
      'Someone is playing one now.',
    );
    expect(thornfrayLine({ ...none, thornfray: { playing: 3, gathering: 0 } })).toBe(
      '3 people are playing one now.',
    );
    // One line in a phone's column held upright, as scripts/e2e_landing.mjs
    // measures it: 32 characters at most.
    for (const t of [
      { playing: 0, gathering: 8 },
      { playing: 48, gathering: 0 },
    ]) {
      expect((thornfrayLine({ ...none, thornfray: t }) ?? '').length).toBeLessThanOrEqual(32);
    }
    // The line over the gold button never counts it: that button plays
    // Respawn, never a Thornfray.
    expect(presenceLine({ ...none, thornfray: { playing: 3, gathering: 2 } })).toBeNull();
  });

  it("reads the Thornfray's block, and leaves out one it cannot trust", async () => {
    const answer = (thornfray: unknown) =>
      (async () =>
        new Response(
          JSON.stringify({ playing: 0, queued: 0, joinable: false, thornfray }),
        )) as typeof fetch;
    expect((await fetchPresence(answer({ playing: 4, gathering: 1 })))?.thornfray).toEqual({
      playing: 4,
      gathering: 1,
    });
    for (const bad of [null, 'x', { playing: 2 }, { playing: -1, gathering: 0 }]) {
      const read = await fetchPresence(answer(bad));
      expect(read).not.toBeNull();
      expect(read?.thornfray).toBeUndefined();
    }
  });

  it('is really gone when nobody is on, not an empty box', () => {
    // The landing styles the line with display: flex, which beats the
    // browser's own [hidden]; the page must hide it again explicitly.
    const landing = readFileSync(path.join(ROOT, 'src/ui/landing.ts'), 'utf8');
    expect(landing).toContain('.pg.land .pg-presence[hidden] { display: none; }');
  });
});
