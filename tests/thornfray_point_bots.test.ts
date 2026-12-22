// A house bot over the points (src/sim/royale/bot/point_calls.ts), on
// observations built by hand: a side shares itself out over the points, each
// bot working out the same share, never four on one; its own point under
// attack first, one held in peace asked of nobody; a bot stands in the point
// it takes and leaves it once it is taken; it steps into a point falling
// beside it before it fights; and with no point to go to it joins a fight or
// waits at the yard's heart.

import { describe, expect, it } from 'vitest';
import { POINT_BOTS, POINT_MOST } from '../src/sim/content/bots/bout_skills';
import { POINTS } from '../src/sim/content/bouts/points';
import { dist, type Vec3 } from '../src/sim/geo';
import type { Observation, ObsGoal, ObsUnit } from '../src/sim/policy';
import { shareOut } from '../src/sim/royale/bot/point_calls';
import { along } from '../src/sim/royale/layout';
import { R } from './royale_fixture';
import {
  boutOf,
  east,
  enemy,
  here,
  normal,
  north,
  obs,
  play,
  point,
  royale,
  sense,
  south,
  sure,
  west,
  yard,
} from './thornfray_obs';

const at = (dir: Vec3, m: number): Vec3 => along(here, dir, m, R);
const A = at(west, 20);
const B = at(north, 20);
const C = at(east, 20);
type Held = 0 | 1 | null;
const goal = (p: Vec3, side: Held, taking: Held = null): ObsGoal => ({
  shape: 'circle',
  x: p.x,
  y: p.y,
  z: p.z,
  radius: 5.5,
  holder: null,
  side,
  taking,
  share: taking === null ? 0 : 0.5,
});
const ally = (id: number, p: Vec3, hpFrac = 1): ObsUnit => enemy(id, p, { friendly: true, hpFrac });

// The bot (unit 1) on side 0 at the yard's heart unless told, its allies 11,
// 12 and 13.
function scene(goals: ObsGoal[], units: ObsUnit[], self = {}, me: Vec3 = here): Observation {
  const r = royale(POINTS, true, {
    dusk: yard(here, { next: null }),
    anchor: 1,
    bout: { ...boutOf(POINTS), side: 0, scores: { own: 0, other: 0 }, scoreTo: 400, goals },
  });
  return obs(units, r, self, me);
}
const decided = (o: Observation) => play(o, sure(normal), POINT_BOTS);
const shares = (o: Observation) =>
  new Map([...shareOut(sense(o, normal, POINT_BOTS))].map(([id, p]) => [id, p.at]));

describe('a side over the points', () => {
  const mates = [ally(11, at(west, 8)), ally(12, at(east, 8)), ally(13, at(south, 8))];

  it('sends the nearest one to each, none to one it holds in peace', () => {
    const free = scene([goal(A, null), goal(B, null), goal(C, null)], mates);
    const s = shares(free);
    expect(dist(s.get(11)!, A)).toBeLessThan(0.01);
    expect(dist(s.get(12)!, C)).toBeLessThan(0.01);
    expect(dist(s.get(1)!, B)).toBeLessThan(0.01);
    expect(s.has(13)).toBe(false);
    // Two held in peace: the third alone.
    const held = shares(scene([goal(A, 0), goal(B, 1), goal(C, 0)], mates));
    expect(held.size).toBe(1);
    expect(dist(held.get(1)!, B)).toBeLessThan(0.01);
    expect(shares(scene([goal(A, 0), goal(B, 0), goal(C, 0)], mates)).size).toBe(0);
  });

  it('sends more where the enemy stands, its own under attack first, never all four', () => {
    const foes = [2, 3, 4, 5].map((id, i) => enemy(id, along(A, north, i, R)));
    const s = shares(scene([goal(A, 0, 1), goal(B, 1), goal(C, 1)], [...mates, ...foes]));
    const on = (p: Vec3) => [...s.values()].filter((v) => dist(v, p) < 0.01).length;
    expect(on(A)).toBeLessThanOrEqual(POINT_MOST);
    expect(on(A) + on(B) + on(C)).toBe(4);
    expect(on(A)).toBe(2);
    expect(on(B)).toBe(1);
    // The first of them the nearest to the one attacked.
    expect(dist(s.get(11)!, A)).toBeLessThan(0.01);
  });

  it('is worked out alike by every bot of the side', () => {
    const goals = [goal(A, null), goal(B, 1), goal(C, 0)];
    const all = [ally(1, here), ...mates];
    const views = all.map((me) => {
      const o = scene(
        goals,
        all.filter((u) => u.id !== me.id),
        { id: me.id },
        { x: me.x, y: me.y!, z: me.z },
      );
      return [...shares(o)]
        .map(([id, p]) => [id, goals.findIndex((g) => dist(g, p) < 0.01)])
        .sort();
    });
    for (const v of views) expect(v).toEqual(views[0]);
  });
});

describe('a bot over the points', () => {
  it('walks to its point, stands in it, and goes on once it is taken', () => {
    const far = [ally(11, at(south, 38)), ally(12, at(south, 39)), ally(13, at(south, 37))];
    const go = decided(scene([goal(A, 0), goal(B, null), goal(C, 0)], far));
    expect(go.why).toBe('point-go');
    expect(dist(point(go.a), B)).toBeLessThan(0.01);
    const stand = decided(scene([goal(A, 0), goal(B, null), goal(C, 0)], far, {}, B));
    expect(stand).toEqual({ why: 'point-take', a: { kind: 'stop' } });
    const next = decided(scene([goal(A, 0), goal(B, 0), goal(C, 1)], far, {}, B));
    expect(next.why).toBe('point-go');
    expect(dist(point(next.a), C)).toBeLessThan(0.01);
  });

  it('steps into a point falling beside it, before it fights', () => {
    // An enemy in B taking it, the bot a step outside the ring.
    const me = along(B, south, 7, R);
    const thief = enemy(2, B);
    const o = scene([goal(A, 0), goal(B, 0, 1), goal(C, 1)], [thief], {}, me);
    const step = decided(o);
    expect(step.why).toBe('point-step-in');
    expect(dist(point(step.a), B)).toBeLessThan(0.01);
    // Inside, or with an ally in it already, it fights.
    const inside = along(B, south, 4, R);
    expect(decided(scene([goal(B, 0, 1)], [thief], {}, inside)).why).toBe('fight');
    const held = [thief, ally(11, along(B, east, 3, R))];
    expect(decided(scene([goal(B, 0, 1)], held, {}, me)).why).toBe('fight');
  });

  it('with no point to go to, joins a fight or waits at the heart', () => {
    const all = [goal(A, 0), goal(B, 0), goal(C, 0)];
    const me = at(south, 12);
    const watch = decided(scene(all, [ally(11, at(north, 5))], {}, me));
    expect(watch.why).toBe('point-watch');
    expect(dist(point(watch.a), here)).toBeLessThan(0.01);
    const foe = at(south, 38);
    const near = [enemy(2, foe), ally(11, along(foe, west, 5, R))];
    const press = decided(scene(all, near, {}, at(north, 5)));
    expect(press.why).toBe('point-press');
    expect(dist(point(press.a), foe)).toBeLessThan(0.01);
  });
});
