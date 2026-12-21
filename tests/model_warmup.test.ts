// The champion models and spell effects warm into the browser's cache from
// the landing and the home, one file at a time after the map (src/game/
// model_warmup.ts), and stand down once the models' own loader begins.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { warmModelFiles } from '../src/game/model_warmup';
import { CHAMPION_VISUALS } from '../src/render/champions/manifest';
import { championWarmFiles, EFFECT_FILES } from '../src/render/champions/warm_files';

function deferred(): { promise: Promise<void>; resolve: () => void; reject: () => void } {
  let resolve = (): void => {};
  let reject = (): void => {};
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = () => rej(new Error('offline'));
  });
  return { promise, resolve, reject };
}

const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

describe('warming the model files', () => {
  it('asks for one file at a time, the next only once the last has ended', async () => {
    const asked: string[] = [];
    const waits = new Map<string, ReturnType<typeof deferred>>();
    const done = warmModelFiles(['/a.glb', '/b.glb', '/c.glb'], {
      fetchOne: (url) => {
        asked.push(url);
        const d = deferred();
        waits.set(url, d);
        return d.promise;
      },
      taken: () => false,
    });
    await tick();
    expect(asked).toEqual(['/a.glb']);
    waits.get('/a.glb')?.resolve();
    await tick();
    expect(asked).toEqual(['/a.glb', '/b.glb']);
    waits.get('/b.glb')?.reject();
    await tick();
    expect(asked).toEqual(['/a.glb', '/b.glb', '/c.glb']);
    waits.get('/c.glb')?.resolve();
    expect(await done).toBe(2);
  });

  it('stands down once the models own loader has begun', async () => {
    const asked: string[] = [];
    let started = false;
    const fetched = await warmModelFiles(['/a.glb', '/b.glb', '/c.glb'], {
      fetchOne: async (url) => {
        asked.push(url);
        if (url === '/a.glb') started = true;
      },
      taken: () => started,
    });
    expect(asked).toEqual(['/a.glb']);
    expect(fetched).toBe(1);
  });

  it('asks for nothing when the loader began before it', async () => {
    const asked: string[] = [];
    await warmModelFiles(['/a.glb'], {
      fetchOne: async (url) => {
        asked.push(url);
      },
      taken: () => true,
    });
    expect(asked).toEqual([]);
  });
});

describe('the files warmed', () => {
  const files = championWarmFiles();

  it('holds every champion model and model prop a match waits for', () => {
    for (const def of Object.values(CHAMPION_VISUALS)) {
      expect(files).toContain(def.url);
      for (const prop of def.props ?? []) if (prop.url) expect(files).toContain(prop.url);
    }
  });

  it('holds every spell effect the vfx modules load, and only those', () => {
    const loaded = new Set<string>();
    for (const name of readdirSync('src/render/vfx')) {
      if (!name.endsWith('.ts')) continue;
      const src = readFileSync(`src/render/vfx/${name}`, 'utf8');
      if (!src.includes('/models/effects/')) continue;
      for (const m of src.matchAll(/load\('([\w-]+\.glb)'/g)) loaded.add(m[1] as string);
    }
    expect(loaded.size).toBeGreaterThan(0);
    expect([...EFFECT_FILES].sort()).toEqual([...loaded].sort());
  });

  it('names files that ship, each once', () => {
    expect(new Set(files).size).toBe(files.length);
    for (const url of files) expect(existsSync(`public${url}`), url).toBe(true);
  });

  it('starts from the map warm-up, once the grounds are in, in a queue of one', () => {
    const main = readFileSync('src/main.ts', 'utf8');
    // The planet, then the Star Orchard, then the models: the lightest
    // ground first, and never a model beside a ground still coming.
    expect(main).toMatch(
      /start: \(\) => \{\s*void prefetchPlanet\(\)\s*\.then\(\(\) => prefetchStarOrchard\(\)\)\s*\.then\(\(\) =>\s*warmModelFiles\(championWarmFiles\(\)/,
    );
    expect(main).toMatch(/taken: championAssetsStarted/);
  });
});
