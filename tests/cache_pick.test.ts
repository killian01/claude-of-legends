// A walk ordered onto or beside a standing cache goes to its middle, where
// standing opens it, and so does a steered walk (stick or arrow keys) that
// comes to rest beside one, a halt (the stop key) and an attack-move beside
// one; an order elsewhere is left as it was.

import { describe, expect, it } from 'vitest';
import { CACHE_PICK_M, cacheGoal, HALT_INSIDE_M, haltGoal, walkGoal } from '../src/game/cache_pick';
import type { SnapCache } from '../src/net/royale_wire';
import { CACHE_REACH_M } from '../src/sim/royale/types';

const R = 100;
// A cache on the planet's top, and one a little round from it.
const top: SnapCache = [7, 0, R, 0, 0];
const near: SnapCache = [8, 4, Math.sqrt(R * R - 16), 0, 1];

describe('cacheGoal', () => {
  it('sends a click just past the reach to the cache middle', () => {
    const p = { x: 0, y: R, z: CACHE_REACH_M + 0.8 };
    expect(cacheGoal(p, [top])).toEqual({ x: 0, y: R, z: 0 });
  });

  it('leaves a click far from every cache alone', () => {
    expect(cacheGoal({ x: 0, y: R, z: CACHE_PICK_M[0] + 0.5 }, [top])).toBeNull();
    expect(cacheGoal({ x: 0, y: R, z: 1 }, [])).toBeNull();
    expect(cacheGoal({ x: 0, y: R, z: 1 }, null)).toBeNull();
  });

  it('picks the nearest of two caches in catch', () => {
    const p = { x: 2.5, y: R, z: 0 };
    expect(cacheGoal(p, [top, near])).toEqual({ x: 4, y: near[2], z: 0 });
    expect(cacheGoal({ x: 1, y: R, z: 0 }, [near, top])).toEqual({ x: 0, y: R, z: 0 });
  });

  it('catches from farther round a bigger chest', () => {
    const p = { x: 0, y: R, z: 3.2 };
    expect(cacheGoal(p, [top])).toBeNull();
    expect(cacheGoal(p, [[9, 0, R, 0, 1]])).toEqual({ x: 0, y: R, z: 0 });
  });

  it('takes a steered walk resting beside a cache on into its reach', () => {
    // The stick rested or the arrow keys let go 2.4 m off: outside the
    // reach, where standing opens nothing, and inside the catch.
    const rest = { x: 2.4 * Math.SQRT1_2, y: R, z: 2.4 * Math.SQRT1_2 };
    expect(Math.hypot(rest.x, rest.z)).toBeGreaterThan(CACHE_REACH_M);
    expect(cacheGoal(rest, [top])).toEqual({ x: 0, y: R, z: 0 });
    // Passing farther off, the rest stays where it is.
    expect(cacheGoal({ x: 0, y: R, z: 4 }, [top])).toBeNull();
  });

  it('ends inside the reach the bots walk to', () => {
    expect(CACHE_PICK_M[0]).toBeGreaterThan(CACHE_REACH_M);
  });
});

describe('walkGoal and haltGoal', () => {
  it('takes an attack-move beside a cache to its middle, and one elsewhere where it was aimed', () => {
    const p = { x: 0, y: R, z: CACHE_REACH_M + 1 };
    expect(walkGoal(p, [top])).toEqual({ x: 0, y: R, z: 0 });
    const far = { x: 0, y: R, z: 8 };
    expect(walkGoal(far, [top])).toBe(far);
    expect(walkGoal(far, null)).toBe(far);
  });

  it('turns a halt beside a cache into a walk into its reach, and a halt elsewhere into a stop', () => {
    // The stop key pressed 2.5 m off: outside the reach, where standing
    // opens nothing.
    const at = { x: 2.5, y: R, z: 0 };
    expect(Math.hypot(at.x, at.z)).toBeGreaterThan(CACHE_REACH_M);
    expect(haltGoal(at, [top])).toEqual({ x: 0, y: R, z: 0 });
    expect(haltGoal({ x: 0, y: R, z: 5 }, [top])).toBeNull();
    expect(haltGoal(at, undefined)).toBeNull();
  });

  it('keeps a halt already inside the reach where it is, so an opening under way holds', () => {
    expect(haltGoal({ x: 1, y: R, z: 0 }, [top])).toBeNull();
    // Just inside the reach's edge, the walk still goes: the mirror may
    // draw the champion a little off where the sim has it.
    const edge = { x: CACHE_REACH_M - HALT_INSIDE_M / 2, y: R, z: 0 };
    expect(haltGoal(edge, [top])).toEqual({ x: 0, y: R, z: 0 });
    // A Seedfall cache reaches farther.
    expect(haltGoal({ x: 1.8, y: R, z: 0 }, [[9, 0, R, 0, 2]])).toBeNull();
  });
});
