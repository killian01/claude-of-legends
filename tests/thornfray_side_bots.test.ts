// A house bot in a round with sides (src/sim/royale/bot/side_calls.ts and
// the brain's fight block), on observations built by hand: it reads a fight
// by everyone in reach on both sides, joins an ally's fight it would help
// win wherever it is, waits out beside its allies one it would not turn,
// heals by them when low, goes with its side's lead, and as the lead waits
// for three together before it walks to the nearest enemy its side sees or
// to the yard's heart.

import { describe, expect, it } from 'vitest';
import {
  SIDE_BEAT_S,
  SIDE_EYE_M,
  SIDE_FOLLOW_M,
  SIDE_MEET_S,
  TEAM_BOTS,
} from '../src/sim/content/bots/bout_skills';
import { TEAM_TAKEDOWNS } from '../src/sim/content/bouts/team_takedowns';
import { dist, type Vec3 } from '../src/sim/geo';
import type { Observation, ObsRoyale, ObsSweep, ObsUnit } from '../src/sim/policy';
import { effectiveSkill } from '../src/sim/royale/bot/brain';
import { royaleOdds } from '../src/sim/royale/bot/fight';
import { sideOdds } from '../src/sim/royale/bot/side_calls';
import { along } from '../src/sim/royale/layout';
import { R } from './royale_fixture';
import {
  boutOf,
  east,
  enemy,
  gentle,
  here,
  normal,
  north,
  obs,
  play,
  point,
  royale,
  sense,
  south,
  strong,
  sure,
  west,
  yard,
} from './thornfray_obs';

const at = (dir: Vec3, m: number): Vec3 => along(here, dir, m, R);
const ally = (id: number, p: Vec3, extra: Partial<ObsUnit> = {}): ObsUnit =>
  enemy(id, p, { friendly: true, ...extra });
// A fallen ally, somewhere far.
const down = (id: number): ObsUnit => ally(id, at(west, 35), { hpFrac: 0 });

// A still yard with its heart 20 m south, the bot (unit 1) on side 0, its
// side's lead `anchor`.
const heart = at(south, 20);
function scene(
  units: ObsUnit[],
  anchor: number,
  self = {},
  bout: Partial<NonNullable<ObsRoyale['bout']>> = {},
): Observation {
  const r = royale(TEAM_TAKEDOWNS, true, {
    dusk: yard(heart, { next: null }),
    anchor,
    bout: {
      ...boutOf(TEAM_TAKEDOWNS),
      side: 0,
      scores: { own: 0, other: 0 },
      scoreTo: 30,
      ...bout,
    },
  });
  return obs(units, r, self);
}
const decided = (o: Observation) => play(o, sure(normal), TEAM_BOTS);

describe('the odds of a side', () => {
  it('count every enemy in reach whole, and every ally', () => {
    const foes = [2, 3, 4].map((id, i) => enemy(id, at(east, 6 + i)));
    const alone = scene([...foes, down(11), down(12), down(13)], 1);
    // One against three.
    expect(royaleOdds(sense(alone, normal, TEAM_BOTS), foes[0])).toBeCloseTo(0.25, 6);
    const two = scene([...foes, ally(11, at(north, 3)), down(12), down(13)], 1);
    expect(royaleOdds(sense(two, normal, TEAM_BOTS), foes[0])).toBeCloseTo(0.4, 6);
    // Read around the fight, the bot counted there from wherever it is.
    const far = at(east, 40);
    const away = [
      enemy(2, far),
      enemy(3, along(far, east, 4, R)),
      ally(11, along(far, north, 5, R)),
    ];
    expect(sideOdds(sense(scene(away, 1), normal, TEAM_BOTS), far)).toBeCloseTo(0.5, 6);
  });
});

describe('a bot of a side', () => {
  it('fights an enemy in reach at even odds, and gives way outnumbered', () => {
    const foe = enemy(2, at(east, 6));
    expect(decided(scene([foe, down(11), down(12), down(13)], 1)).why).toBe('fight');
    const three = [foe, enemy(3, at(east, 7)), enemy(4, at(east, 8))];
    const pressed = decided(scene([...three, down(11), down(12), down(13)], 1));
    expect(['fight', 'finish', 'struck-back']).not.toContain(pressed.why);
    expect(pressed.a.kind).not.toBe('attack');
  });

  it('joins an ally fight it would help win, however far', () => {
    const far = at(east, 34);
    const foes = [enemy(2, far), enemy(3, along(far, east, 3, R))];
    const o = scene([...foes, ally(11, along(far, north, 4, R)), down(12), down(13)], 1);
    const { why, a } = decided(o);
    expect(why).toBe('side-join');
    expect(dist(point(a), far)).toBeLessThan(0.01);
  });

  it('waits beside a clear ally while the fight is lost, never going in alone', () => {
    const far = at(east, 30);
    const foes = [2, 3, 4].map((id, i) => enemy(id, along(far, east, 2 * i, R)));
    const clear = at(west, 12);
    const lost = [...foes, ally(11, along(far, north, 4, R), { hpFrac: 0.3 }), ally(12, clear)];
    const { why, a } = decided(scene([...lost, down(13)], 11));
    expect(why).toBe('side-wait');
    expect(dist(point(a), clear)).toBeLessThan(0.01);
    // With nobody clear to go to and no enemy near, it holds.
    const held = decided(scene([...lost.slice(0, 4), down(12), down(13)], 11));
    expect(held).toEqual({ why: 'side-wait', a: { kind: 'stop' } });
  });

  it('heals by its allies under its floor, away from every fight', () => {
    const far = at(east, 34);
    const units = [enemy(2, far), ally(11, along(far, north, 4, R)), ally(12, at(north, 15))];
    const low = decided(scene([...units, down(13)], 11, { hpFrac: TEAM_BOTS.floor - 0.1 }));
    expect(low.why).toBe('side-heal');
    expect(dist(point(low.a), at(north, 15))).toBeLessThan(0.01);
  });

  it('goes with the lead, and beside it with what the side does', () => {
    const mates = [ally(11, at(east, 18)), ally(12, at(east, 19)), ally(13, at(east, 20))];
    const { why, a } = decided(scene(mates, 12));
    expect(why).toBe('side-follow');
    expect(dist(point(a), at(east, 19))).toBeLessThan(0.01);
    const close = [ally(11, at(east, 4)), ally(12, at(east, SIDE_FOLLOW_M - 1)), down(13)];
    expect(decided(scene(close, 12)).why).toBe('side-hunt');
  });

  it('leads once three stand together, and holds until they do', () => {
    const near = [ally(11, at(east, 5)), ally(12, at(north, 5))];
    // The lead alone, its side fallen or far: it waits for them.
    expect(decided(scene([down(11), down(12), down(13)], 1)).why).toBe('side-gather');
    expect(decided(scene([near[0]!, ally(12, at(east, 30)), down(13)], 1)).why).toBe('side-gather');
    // Three together: to the yard's heart, where the halves meet.
    const off = decided(scene([...near, down(13)], 1));
    expect(off.why).toBe('side-hunt');
    expect(dist(point(off.a), heart)).toBeLessThan(0.01);
    // An enemy its side sees out of its own eye: to it.
    const seen = at(east, SIDE_EYE_M + 14);
    const press = decided(scene([...near, down(13), enemy(2, seen)], 1));
    expect(press.why).toBe('side-press');
    expect(dist(point(press.a), seen)).toBeLessThan(0.01);
  });

  it('sweeps the yard between two meetings at its heart', () => {
    const near = [ally(11, at(east, 5)), ally(12, at(north, 5)), down(13)];
    const corner = along(heart, south, 25, R);
    const spot = (p: Vec3, seen: number | null): ObsSweep => ({ x: p.x, y: p.y, z: p.z, seen });
    const goal = (time: number): Vec3 => {
      const sweep = [spot(heart, time - 1), spot(corner, null)];
      return point(decided({ ...scene(near, 1, {}, { sweep }), time }).a);
    };
    const landAt = 10;
    expect(dist(goal(landAt + SIDE_BEAT_S + 1), heart)).toBeLessThan(0.01);
    expect(dist(goal(landAt + SIDE_BEAT_S + SIDE_MEET_S + 1), corner)).toBeLessThan(0.01);
  });

  it('plays up while its side is behind, never by its own takedowns', () => {
    const r = (own: number, other: number, score = 0) =>
      ({ ...scene([], 1, {}, { scores: { own, other } }).royale!, score }) as ObsRoyale;
    expect(effectiveSkill(gentle, r(10, 10, 9))).toBe(gentle);
    expect(effectiveSkill(gentle, r(10, 14))).toBe(normal);
    expect(effectiveSkill(gentle, r(10, 20))).toBe(strong);
    expect(effectiveSkill(gentle, r(20, 10))).toBe(gentle);
  });
});
