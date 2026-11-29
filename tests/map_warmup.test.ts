// The Star Orchard's model warms up from the landing and the home (src/game/
// map_warmup.ts): once per page, after a short wait, never on a line that
// asks to save data.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { makeWarmup, readLineHints, WARMUP_DELAY_MS, warmsUp } from '../src/game/map_warmup';

describe('what the browser says about the line', () => {
  it('reads nothing known when the browser has no connection info', () => {
    expect(readLineHints(undefined)).toEqual({ saveData: false, effectiveType: null });
    expect(readLineHints({})).toEqual({ saveData: false, effectiveType: null });
  });

  it('reads save data and the line type', () => {
    expect(readLineHints({ connection: { saveData: true, effectiveType: '4g' } })).toEqual({
      saveData: true,
      effectiveType: '4g',
    });
    expect(readLineHints({ connection: { saveData: 'yes', effectiveType: 3 } })).toEqual({
      saveData: false,
      effectiveType: null,
    });
  });
});

describe('when the model is fetched before a match is chosen', () => {
  it('warms up on an ordinary line, or one the browser says nothing about', () => {
    expect(warmsUp({ saveData: false, effectiveType: null })).toBe(true);
    expect(warmsUp({ saveData: false, effectiveType: '4g' })).toBe(true);
    expect(warmsUp({ saveData: false, effectiveType: '3g' })).toBe(true);
  });

  it('waits for the play path on a line that saves data or is 2G', () => {
    expect(warmsUp({ saveData: true, effectiveType: '4g' })).toBe(false);
    expect(warmsUp({ saveData: false, effectiveType: '2g' })).toBe(false);
    expect(warmsUp({ saveData: false, effectiveType: 'slow-2g' })).toBe(false);
  });
});

describe('the warm-up', () => {
  const rig = () => {
    const timers: { fn: () => void; ms: number }[] = [];
    let started = 0;
    const warm = makeWarmup({
      setTimer: (fn, ms) => timers.push({ fn, ms }),
      start: () => {
        started += 1;
      },
    });
    return { warm, timers, started: () => started };
  };
  const open = { saveData: false, effectiveType: null };

  it('starts the download only once the screen has shown for a while', () => {
    const r = rig();
    expect(r.warm(open)).toBe(true);
    expect(r.started()).toBe(0);
    expect(r.timers).toHaveLength(1);
    expect(r.timers[0]?.ms).toBe(WARMUP_DELAY_MS);
    r.timers[0]?.fn();
    expect(r.started()).toBe(1);
  });

  it('is asked once per page however many screens show', () => {
    const r = rig();
    r.warm(open);
    expect(r.warm(open)).toBe(false);
    expect(r.timers).toHaveLength(1);
  });

  it('sets nothing on a line that saves data, and a later screen may still ask', () => {
    const r = rig();
    expect(r.warm({ saveData: true, effectiveType: null })).toBe(false);
    expect(r.timers).toHaveLength(0);
    expect(r.warm(open)).toBe(true);
  });

  it('waits a moment, not the length of a queue', () => {
    expect(WARMUP_DELAY_MS).toBeGreaterThan(0);
    expect(WARMUP_DELAY_MS).toBeLessThanOrEqual(5000);
  });
});

describe('the screens that warm it', () => {
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  const ask = 'warmMap(readLineHints(navigator));';

  it('asks just before the landing and the home show', () => {
    for (const screen of ['await showLanding(', 'await showHome(']) {
      const at = main.indexOf(screen);
      expect(at).toBeGreaterThan(0);
      const before = main.lastIndexOf(ask, at);
      expect(before).toBeGreaterThan(0);
      // The ask is the last thing before the screen, not some branch away.
      expect(at - before).toBeLessThan(200);
    }
  });
});
