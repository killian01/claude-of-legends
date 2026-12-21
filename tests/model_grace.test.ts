// The 5v5's way to its first frame (src/game/model_grace.ts): the select
// starts the champion models once the Star Orchard's model has settled, and
// the loading card waits on the models for a short grace at most.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  CHAMPION_GRACE_MS,
  modelsAfterMap,
  ROYALE_GRACE_MS,
  withinGrace,
} from '../src/game/model_grace';

// A made-up clock: timers fire when the test moves time on.
function fakeTimer() {
  let now = 0;
  let next = 1;
  const timers = new Map<number, { at: number; fn: () => void }>();
  return {
    timer: {
      set: (fn: () => void, ms: number) => {
        const id = next++;
        timers.set(id, { at: now + ms, fn });
        return id;
      },
      clear: (h: unknown) => {
        timers.delete(h as number);
      },
    },
    advance(ms: number) {
      now += ms;
      for (const [id, t] of [...timers]) {
        if (t.at <= now) {
          timers.delete(id);
          t.fn();
        }
      }
    },
    pending: () => timers.size,
  };
}

const flush = () => new Promise<void>((r) => setTimeout(r, 0));

function deferred() {
  let resolve!: () => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('modelsAfterMap', () => {
  it('holds the models back while the map is still coming', async () => {
    const map = deferred();
    let started = 0;
    const done = modelsAfterMap(
      () => map.promise,
      () => started++,
    );
    await flush();
    expect(started).toBe(0);
    map.resolve();
    await done;
    expect(started).toBe(1);
  });

  it('starts them when the map failed, as when it came', async () => {
    let started = 0;
    await modelsAfterMap(
      () => Promise.reject(new Error('offline')),
      () => started++,
    );
    expect(started).toBe(1);
  });

  it('starts them when asking for the map throws at once', async () => {
    let started = 0;
    await modelsAfterMap(
      () => {
        throw new Error('no fetch');
      },
      () => started++,
    );
    expect(started).toBe(1);
  });
});

describe('withinGrace', () => {
  it('is a few seconds, not minutes', () => {
    expect(CHAMPION_GRACE_MS).toBeGreaterThanOrEqual(5000);
    expect(CHAMPION_GRACE_MS).toBeLessThanOrEqual(20_000);
  });

  it('resolves true when the models land in time, and drops its timer', async () => {
    const clock = fakeTimer();
    const models = deferred();
    const waited = withinGrace(models.promise, CHAMPION_GRACE_MS, clock.timer);
    clock.advance(CHAMPION_GRACE_MS - 1);
    models.resolve();
    expect(await waited).toBe(true);
    expect(clock.pending()).toBe(0);
  });

  it('resolves false when the grace runs out with models still coming', async () => {
    const clock = fakeTimer();
    const models = deferred();
    let result: boolean | null = null;
    void withinGrace(models.promise, CHAMPION_GRACE_MS, clock.timer).then((r) => {
      result = r;
    });
    clock.advance(CHAMPION_GRACE_MS - 1);
    await flush();
    expect(result).toBeNull();
    clock.advance(1);
    await flush();
    expect(result).toBe(false);
    // A late landing changes nothing.
    models.resolve();
    await flush();
    expect(result).toBe(false);
  });

  it('counts a failed wait as done', async () => {
    const clock = fakeTimer();
    expect(await withinGrace(Promise.reject(new Error('x')), CHAMPION_GRACE_MS, clock.timer)).toBe(
      true,
    );
  });
});

// The two places the order is kept: the select (src/ui/menu.ts) starts the
// models after the map, and the 5v5's loading card (src/main.ts
// loadOrchard) waits on them within the grace.
describe('wiring', () => {
  const src = (rel: string): string =>
    readFileSync(fileURLToPath(new URL(`../src/${rel}`, import.meta.url)), 'utf8');

  it('the select starts the models after the map', () => {
    const menu = src('ui/menu.ts');
    const select = menu.slice(menu.indexOf('export function showSelect('));
    const body = select.slice(0, select.indexOf('\n}\n'));
    expect(body).toContain('modelsAfterMap(prefetchStarOrchard, () => preloadChampionAssets())');
    expect(body.replace('() => preloadChampionAssets()', '')).not.toMatch(
      /preloadChampionAssets\(/,
    );
  });

  it("the Star Orchard's loading card waits on the models within the grace", () => {
    const main = src('main.ts');
    const start = main.indexOf('async function loadOrchard(');
    const body = main.slice(start, main.indexOf('\n}\n', start));
    expect(body).toMatch(/withinGrace\(\s*whenChampionModelsReady\(/);
    expect(body).toContain('CHAMPION_GRACE_MS');
    expect(body.match(/whenChampionModelsReady\(/g)).toHaveLength(1);
  });

  // The battle royale's card (src/main.ts loadRoyaleGround): the player's
  // own champion to the end, the rest of the roster within its own grace.
  it("the planet's loading card waits on the own champion, and on the rest within its grace", () => {
    const main = src('main.ts');
    const start = main.indexOf('async function loadRoyaleGround(');
    const body = main.slice(start, main.indexOf('\n}\n', start));
    expect(body).toContain('whenChampionReady(ownChampionId)');
    expect(body).toMatch(/withinGrace\(\s*whenChampionModelsReady\(/);
    expect(body).toContain('ROYALE_GRACE_MS');
    expect(body.match(/whenChampionModelsReady\(/g)).toHaveLength(1);
    expect(ROYALE_GRACE_MS).toBeGreaterThan(0);
    expect(ROYALE_GRACE_MS).toBeLessThan(CHAMPION_GRACE_MS);
    // Every host of a battle royale says whose champion it is.
    expect(main.match(/await loadRoyaleGround\(pick\.championId\)/g)).toHaveLength(2);
    expect(main).not.toMatch(/loadRoyaleGround\(\)/);
  });

  it('the quick pick downloads the planet, the ground its match is drawn on', () => {
    const main = src('main.ts');
    const start = main.indexOf('async function pickForRoyale(');
    const body = main.slice(start, main.indexOf('\n}\n', start));
    expect(body).toContain('void prefetchPlanet();');
    expect(body).not.toContain('prefetchStarOrchard');
  });
});
