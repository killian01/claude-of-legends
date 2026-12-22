// The quality ladder at work on a renderer (src/render/quality_dial.ts): the
// canvas's ratio and the ground's shadows follow the rung, with no relink
// (the objects stop receiving shadows, the sun keeps casting); every match
// starts at the top, and two in a row whose top drew far too slowly make
// the next leaner; ?quality= holds it; the seat report hears how finely it
// draws.

import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { drawnQuality } from '../src/game/drawn_quality';
import { QUALITY_KEY } from '../src/game/quality_memory';
import {
  DESK_RATIO_FLOOR,
  ladderRungs,
  NEAR_COST,
  QualityDial,
  receiveShadows,
  rungCosts,
} from '../src/render/quality_dial';

let store: Map<string, string>;

beforeEach(() => {
  store = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function ground(): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial());
  mesh.receiveShadow = true;
  return mesh;
}

// The part of a WebGLRenderer the dial touches, drawing 1536x864 CSS px.
function fakeGl(ratio: number) {
  const gl = {
    ratio,
    shadowMap: { enabled: true, autoUpdate: true, needsUpdate: false },
    domElement: { width: Math.round(1536 * ratio), height: Math.round(864 * ratio) },
    getPixelRatio: () => gl.ratio,
    setPixelRatio: (r: number) => {
      gl.ratio = r;
      gl.domElement.width = Math.round(1536 * r);
      gl.domElement.height = Math.round(864 * r);
    },
  };
  return gl;
}

// A dial attached to a fake renderer and a scene with a floor.
function attached(dial: QualityDial) {
  const gl = fakeGl(dial.rung.ratio);
  const floor = ground();
  const scene = new THREE.Scene();
  scene.add(floor);
  const ratios: number[] = [];
  const nears: boolean[] = [];
  const shadowless: boolean[] = [];
  const tops: boolean[] = [];
  dial.attach({
    gl: gl as unknown as THREE.WebGLRenderer,
    scene,
    onRatio: (r) => ratios.push(r),
    onNear: (n) => nears.push(n),
    onShadowless: (off) => shadowless.push(off),
    onTop: (top) => tops.push(top),
  });
  return { gl, floor, ratios, nears, shadowless, tops };
}

// Frames on a 60 Hz screen whose GPU takes `msAtTop` at the ratio 1.25, as
// the pixels go, 15 percent less without shadows; times on the refreshes,
// from `from` until `seconds`; answers the last.
function play(
  dial: QualityDial,
  gl: ReturnType<typeof fakeGl>,
  msAtTop: number,
  seconds: number,
  from = 0,
  settles = true,
): number {
  const p = 1000 / 60;
  let at = from;
  let free = from;
  while (at < seconds * 1000) {
    const work = msAtTop * (gl.ratio / 1.25) ** 2 * (gl.shadowMap.autoUpdate ? 1 : 0.85);
    free = Math.max(free, at) + work;
    at = Math.max(at + p, Math.floor(free / p) * p);
    if (settles) dial.settle();
    dial.frame(at, 2);
  }
  return at;
}

const laptop = (pin: 'full' | 'low' | null = null, mode: 'classic' | 'royale' = 'classic') =>
  new QualityDial({ mode, top: 1.25, phone: false, pin, now: 0 });

const remembered = () => JSON.parse(store.get(QUALITY_KEY)!);
const mem = (lean: number, played: number, slow: number) => ({ lean, played, slow });

describe('a step of the ladder', () => {
  it('never empties the canvas after a picture, only right before the next', () => {
    const dial = laptop();
    const { gl, ratios } = attached(dial);
    let at = 0;
    for (let s = 1; dial.index === 0 && s < 60; s++) at = play(dial, gl, 75, s / 4, at, false);
    expect(dial.index).toBeGreaterThan(0);
    expect([gl.ratio, ratios]).toEqual([1.25, []]);
    dial.settle();
    expect(gl.ratio).toBe(dial.rung.ratio);
    const sized = ratios.length;
    dial.settle();
    expect(ratios).toHaveLength(sized);
  });
});

describe('what is laid over the whole picture', () => {
  it('goes with the first step down and is never asked for twice', () => {
    const dial = laptop();
    const { gl, tops } = attached(dial);
    expect(tops).toEqual([]);
    play(dial, gl, 75, 60);
    expect(dial.index).toBeGreaterThan(1);
    expect(tops).toEqual([false]);
  });

  it('is off from the first picture of a match held low', () => {
    const { tops } = attached(laptop('low'));
    expect(tops).toEqual([false]);
  });

  it('stays on a page that holds its top rung', () => {
    const dial = laptop();
    const { gl, tops } = attached(dial);
    play(dial, gl, 8, 60);
    expect(dial.index).toBe(0);
    expect(tops).toEqual([]);
  });
});

describe('the shadows on the ground', () => {
  it('stop and start again on the objects that received them, and no other', () => {
    const scene = new THREE.Scene();
    const a = ground();
    const b = new THREE.Mesh();
    b.receiveShadow = false;
    scene.add(a, b);
    expect(receiveShadows(scene, false)).toBe(1);
    expect(a.receiveShadow).toBe(false);
    // One added since is caught by the next sweep.
    const c = ground();
    scene.add(c);
    expect(receiveShadows(scene, false)).toBe(1);
    expect(receiveShadows(scene, true)).toBe(2);
    expect([a.receiveShadow, b.receiveShadow, c.receiveShadow]).toEqual([true, false, true]);
  });
});

describe('the dial', () => {
  it('tells the renderer when it reaches the shadowless rungs, where the light bodies are drawn', () => {
    // At the top, nothing to tell.
    expect(attached(laptop()).shadowless).toEqual([]);
    // Held low, from the first frame.
    expect(attached(laptop('low')).shadowless).toEqual([true]);
    // A weak GPU steps down onto them once, and stays.
    const dial = laptop();
    const { gl, shadowless } = attached(dial);
    play(dial, gl, 75, 60);
    expect(gl.shadowMap.autoUpdate).toBe(false);
    expect(shadowless).toEqual([true]);
  });

  it('draws a weak GPU far too slow straight on the floor, without shadows', () => {
    const dial = laptop();
    expect(dial.lean).toEqual({ antialias: true, effectLights: true });
    const { gl, floor, ratios } = attached(dial);
    expect(drawnQuality()).toEqual({
      step: 0,
      lean: 0,
      ratio: 1.25,
      w: 1920,
      h: 1080,
      shadows: true,
    });
    // Not counted while the match settles (10 s), but glanced at: under a
    // third of the target, five of its windows (of 14 frames, 1.05 s each)
    // step down at once.
    let at = play(dial, gl, 75, 5);
    expect(gl.ratio).toBe(1.25);
    at = play(dial, gl, 75, 5.5, at);
    expect(gl.ratio).toBe(0.75);
    play(dial, gl, 75, 120, at);
    // So far under, no rung between holds the line on the costs: straight
    // to the floor's ratio without shadows.
    expect(ratios).toEqual([0.75]);
    expect(gl.shadowMap.autoUpdate).toBe(false);
    expect(gl.shadowMap.enabled).toBe(true);
    expect(floor.receiveShadow).toBe(false);
    expect(drawnQuality()).toMatchObject({ step: 4, ratio: 0.75, w: 1152, h: 648, shadows: false });
    dial.dispose();
    expect(drawnQuality()).toBeNull();
  });

  it('starts every match at the top, a level leaner after two tops far too slow', () => {
    // 40 ms a frame at the top, whatever the lean: under 0.6 of 60 a second,
    // so every second match makes the next leaner, until the leanest.
    const leans: unknown[] = [];
    for (let i = 0; i < 5; i++) {
      const dial = laptop();
      expect(dial.rung).toEqual({ ratio: 1.25, shadows: true });
      leans.push(dial.lean);
      const { gl } = attached(dial);
      play(dial, gl, 40, 150);
      expect(gl.ratio).toBeLessThan(1.25);
      dial.dispose();
    }
    const [full, lights, both] = [
      { antialias: true, effectLights: true },
      { antialias: true, effectLights: false },
      { antialias: false, effectLights: false },
    ];
    expect(leans).toEqual([full, full, lights, lights, both]);
    expect(remembered().modes.classic).toEqual({ lean: 2, played: 1, slow: 1 });
    expect(remembered().hz).toBeCloseTo(60, 0);
    // The other kind of match learned nothing; another ratio starts at its own.
    expect(laptop(null, 'royale').lean).toEqual({ antialias: true, effectLights: true });
    const two = new QualityDial({ mode: 'classic', top: 2, phone: false, pin: null, now: 0 });
    expect(two.rung).toEqual({ ratio: 2, shadows: true });
    expect(two.leanLevel).toBe(2);
  });

  it('writes what the match leaves every thirty seconds along the way', () => {
    let writes = 0;
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        writes++;
        store.set(k, v);
      },
    });
    const dial = laptop();
    const { gl } = attached(dial);
    play(dial, gl, 40, 125);
    expect(writes).toBe(5);
    expect(remembered().modes.classic).toEqual({ lean: 0, played: 0, slow: 1 });
    dial.dispose();
  });

  it('remembers a match far too slow from its first frames, ended after 20 s', () => {
    // 75 ms a frame at the top: the first seconds take the step, the ground
    // is still slow on the floor, and the memory is written then, not 30 s
    // in. Two such matches, each ended without a dispose, lean the third.
    for (let i = 0; i < 2; i++) {
      const dial = laptop();
      const { gl } = attached(dial);
      play(dial, gl, 75, 20);
      expect(remembered().modes.classic).toEqual(i === 0 ? mem(0, 0, 1) : mem(1, 0, 0));
    }
    expect(laptop().lean).toEqual({ antialias: true, effectLights: false });
  });

  it("keeps the other kind of match's memory when it writes its own", () => {
    const royale = { lean: 2, played: 3, slow: 1 };
    store.set(QUALITY_KEY, JSON.stringify({ hz: 60, modes: { royale } }));
    const dial = laptop();
    const { gl } = attached(dial);
    play(dial, gl, 40, 125);
    dial.dispose();
    expect(remembered().modes).toEqual({ royale, classic: { lean: 0, played: 0, slow: 1 } });
  });

  it("stops a phone's rungs at the ratio 1, a desktop's at 0.75", () => {
    const rungs = (phone: boolean, pin: 'low' | null = null) =>
      new QualityDial({ mode: 'classic', top: 1.5, phone, pin, now: 0 });
    expect(rungs(true).rungs.map((r) => r.ratio)).toEqual([1.5, 1.25, 1, 1]);
    expect(rungs(true, 'low').rung).toEqual({ ratio: 1, shadows: false });
    expect(rungs(false).rungs.map((r) => r.ratio)).toEqual([1.5, 1.25, 1, 0.85, 0.75, 0.75]);
  });

  it('hands the ladder the cost its rungs are documented to draw at', () => {
    // A ratio of 1 instead of 1.25 in 0.70 of the time, about 0.9 of it
    // without shadows.
    const costs = rungCosts(laptop().rungs);
    expect(costs[0]).toBe(1);
    expect(costs[1]).toBeCloseTo(0.7, 3);
    expect(costs[4]! / costs[3]!).toBeCloseTo(0.9, 3);
  });

  it('judges nothing for four seconds after the view changed under it', () => {
    const dial = laptop();
    const { gl } = attached(dial);
    let at = play(dial, gl, 10, 40);
    dial.pause(at);
    const judged = dial.ladder.judgedMs;
    const paused = at;
    at = play(dial, gl, 10, paused / 1000 + 3.9, at);
    expect(dial.ladder.judgedMs).toBe(judged);
    play(dial, gl, 10, paused / 1000 + 4.6, at);
    expect(dial.ladder.judgedMs).toBeGreaterThan(judged);
  });

  it('never remembers a refresh that only matched the frames', () => {
    // Every frame two refreshes on a 60 Hz screen, nothing known before: a
    // 30 Hz screen would draw the same, so 30 is not kept as its rate.
    const dial = laptop();
    const { gl } = attached(dial);
    play(dial, gl, 33.4, 60);
    dial.dispose();
    expect(remembered().hz).toBeNull();
  });

  it("takes the page's own refresh over the one remembered", async () => {
    // A battery saver holds every page at 30, the menus too: the 60 an
    // earlier session remembered is not this page's to reach.
    vi.resetModules();
    const painters: ((at: number) => void)[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: (at: number) => void) => painters.push(cb));
    const { watchFrames } = await import('../src/game/frame_rate');
    const fresh = await import('../src/render/quality_dial');
    store.set(QUALITY_KEY, JSON.stringify({ hz: 60, modes: {} }));
    watchFrames();
    for (let i = 1; i <= 60; i++) painters.shift()?.((i * 1000) / 30);
    const dial = new fresh.QualityDial({
      mode: 'classic',
      top: 1.25,
      phone: false,
      pin: null,
      now: 0,
    });
    const { gl } = attached(dial);
    play(dial, gl, 33.4, 120);
    expect(gl.ratio).toBe(1.25);
    dial.dispose();
  });

  it('is held by the address, and remembers nothing then', () => {
    const full = laptop('full');
    const { gl } = attached(full);
    play(full, gl, 75, 120);
    expect(gl.ratio).toBe(1.25);
    full.dispose();
    expect(store.has(QUALITY_KEY)).toBe(false);
    const classic = { lean: 2, played: 0, slow: 0 };
    store.set(QUALITY_KEY, JSON.stringify({ hz: 60, modes: { classic } }));
    expect(laptop('full').lean).toEqual({ antialias: true, effectLights: true });
    const low = laptop('low');
    expect(low.rung).toEqual({ ratio: 0.75, shadows: false });
    expect(low.lean).toEqual({ antialias: false, effectLights: false });
    const lowGl = attached(low).gl;
    expect(lowGl.shadowMap.enabled).toBe(false);
    play(low, lowGl, 5, 120);
    expect([lowGl.ratio, lowGl.shadowMap.autoUpdate]).toEqual([0.75, false]);
  });
});

describe("the player's choice changed in a match on screen", () => {
  it('takes Low at once, its fewer pixels and no shadows, and tells the seat report', () => {
    const dial = laptop();
    const { gl } = attached(dial);
    const at = play(dial, gl, 10, 30);
    expect([gl.ratio, gl.shadowMap.autoUpdate]).toEqual([1.25, true]);
    dial.repin('low', at, 'low');
    expect([gl.ratio, gl.shadowMap.autoUpdate]).toEqual([0.75, false]);
    expect(drawnQuality()).toMatchObject({ step: dial.rungs.length - 1, set: 'low' });
    // What only a new context changes waits for the next match.
    expect(dial.lean).toEqual({ antialias: true, effectLights: true });
  });

  it('goes back to the ladder from Low, and remembers nothing of a match it held', () => {
    const dial = laptop();
    const { gl } = attached(dial);
    let at = play(dial, gl, 10, 30);
    const before = store.get(QUALITY_KEY);
    dial.repin('low', at, 'low');
    dial.repin(null, at, 'auto');
    expect([gl.ratio, gl.shadowMap.autoUpdate]).toEqual([1.25, true]);
    expect(drawnQuality()).not.toHaveProperty('set');
    // The ladder steps it again: a page far too slow still goes down.
    at = play(dial, gl, 75, 150, at);
    expect(gl.ratio).toBeLessThan(1.25);
    dial.dispose();
    // Two minutes far too slow would have been a slow match: nothing of
    // them is written, the match having been held for a while.
    expect(store.get(QUALITY_KEY)).toBe(before);
  });

  it('holds the best picture on High, whatever the frames', () => {
    const dial = laptop();
    const { gl } = attached(dial);
    const at = play(dial, gl, 75, 120);
    expect(gl.ratio).toBeLessThan(1.25);
    dial.repin('full', at, 'high');
    expect([gl.ratio, gl.shadowMap.autoUpdate]).toEqual([1.25, true]);
    play(dial, gl, 75, 240, at);
    expect(gl.ratio).toBe(1.25);
  });

  it('keeps the floor of a match whose context was made low', () => {
    const dial = laptop('low');
    const { gl } = attached(dial);
    expect(gl.shadowMap.enabled).toBe(false);
    dial.repin(null, 0, 'auto');
    dial.repin('full', 0, 'high');
    expect([gl.ratio, gl.shadowMap.autoUpdate]).toEqual([0.75, false]);
  });
});

describe('what the seat report hears of the start', () => {
  it('is a browser drawing in software, and the choice in the settings', () => {
    const soft = new QualityDial({
      mode: 'royale',
      top: 1.25,
      phone: false,
      pin: 'low',
      told: { soft: true, set: 'auto' },
      now: 0,
    });
    attached(soft);
    expect(drawnQuality()).toMatchObject({ soft: true, lean: 2 });
    expect(drawnQuality()).not.toHaveProperty('set');
    soft.dispose();
    const plain = laptop();
    attached(plain);
    expect(drawnQuality()).not.toHaveProperty('soft');
  });
});

describe('the planet floor', () => {
  it('stands one rung under the shadowless floor, on the planet only', () => {
    const plain = ladderRungs(1.25, DESK_RATIO_FLOOR);
    const planet = ladderRungs(1.25, DESK_RATIO_FLOOR, true);
    expect(planet.slice(0, -1)).toEqual(plain);
    expect(planet[planet.length - 1]).toEqual({ ratio: 0.75, shadows: false, near: true });
    const costs = rungCosts(planet);
    expect(costs[costs.length - 1]).toBeCloseTo(costs[costs.length - 2]! * NEAR_COST, 9);
    expect(laptop(null, 'classic').rungs.some((r) => r.near)).toBe(false);
    expect(laptop(null, 'royale').rungs).toEqual(planet);
  });

  it('tells the host when the far props go and come back', () => {
    const low = laptop('low', 'royale');
    expect(attached(low).nears).toEqual([true]);
    expect(attached(laptop('full', 'royale')).nears).toEqual([]);
    // A page far too slow on the planet goes straight to its floor.
    const dial = laptop(null, 'royale');
    const { gl, nears } = attached(dial);
    play(dial, gl, 75, 6);
    expect(dial.rung).toEqual({ ratio: 0.75, shadows: false, near: true });
    expect(nears).toEqual([true]);
    // A classic match never asks.
    const classic = laptop(null, 'classic');
    const c = attached(classic);
    play(classic, c.gl, 75, 6);
    expect(classic.rung).toEqual({ ratio: 0.75, shadows: false });
    expect(c.nears).toEqual([]);
  });
});
