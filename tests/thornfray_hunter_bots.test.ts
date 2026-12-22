// A house bot in The Hunt (src/sim/royale/bot/hunter_calls.ts, fight.ts), on
// observations built by hand: it weighs the hunter by the health and the
// damage it has, keeps away from it and gathers while alone, slows it to get
// away, goes at it with two others or once it is low; and as the hunter goes
// for the one alone, leaves a crowd and searches when it sees nobody.

import { describe, expect, it } from 'vitest';
import {
  HUNT_BOTS,
  PACK_ALONE_HP,
  PACK_CLEAR_M,
  PREY_MOST,
  TEAM_BOTS,
} from '../src/sim/content/bots/bout_skills';
import { HUNT } from '../src/sim/content/bouts/hunt';
import { HUNTER } from '../src/sim/content/bouts/hunter';
import { dist, type Vec3 } from '../src/sim/geo';
import type { Observation, ObsUnit } from '../src/sim/policy';
import { effectiveSkill } from '../src/sim/royale/bot/brain';
import { royaleOdds, weigh } from '../src/sim/royale/bot/fight';
import { packed, toGather } from '../src/sim/royale/bot/hunter_calls';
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
  SKILLS,
  sense,
  south,
  sure,
  west,
} from './thornfray_obs';

const at = (dir: Vec3, m: number, from = here): Vec3 => along(from, dir, m, R);
const ally = (id: number, p: Vec3, extra: Partial<ObsUnit> = {}): ObsUnit =>
  enemy(id, p, { friendly: true, ...extra });
const GIANT = 9;
const giant = (p: Vec3, extra: Partial<ObsUnit> = {}): ObsUnit => enemy(GIANT, p, extra);

// The bot (unit 1), hunted, or with `hunter` 1 the hunter itself.
function scene(units: ObsUnit[], hunter: number | null = GIANT, self = {}): Observation {
  const side = hunter === 1 ? 1 : 0;
  const goals =
    hunter === null
      ? []
      : [{ shape: 'carrier' as const, x: 0, y: 0, z: 0, radius: 2, holder: hunter }];
  const r = royale(HUNT, true, { anchor: null, bout: { ...boutOf(HUNT), side, goals } });
  return obs(units, r, { team: side, ...self });
}
const of = (o: Observation) => play(o, sure(normal), HUNT_BOTS);
const read = (o: Observation) => sense(o, normal, HUNT_BOTS);

describe('the weight of the hunter', () => {
  it('is its real health and damage, and falls slower than its health', () => {
    const s = read(scene([giant(at(east, 8))]));
    const [full, half] = [giant(here), giant(here, { hpFrac: 0.5 })];
    const plain = enemy(4, here);
    const times = Math.sqrt(HUNTER.health * HUNTER.damage);
    expect(weigh(s, full) / weigh(s, plain)).toBeCloseTo(times, 9);
    expect(weigh(s, half) / weigh(s, full)).toBeCloseTo(Math.sqrt(0.5), 9);
    expect(weigh(s, giant(here, { hpFrac: 0 }))).toBe(0);
    expect(royaleOdds(s, s.enemies[0])).toBeCloseTo(1 / (1 + times), 9);
    // Its own, when the bot is the hunter.
    const own = read(scene([plain], 1));
    expect(royaleOdds(own, plain)).toBeCloseTo(times / (1 + times), 9);
  });

  it('is read in The Hunt alone, and changes nobody its skill', () => {
    const o = scene([giant(at(east, 8))]);
    expect(sense(o, normal, TEAM_BOTS).hunter).toBeNull();
    for (const skill of SKILLS) {
      expect(effectiveSkill(skill, { ...o.royale!, score: 9 })).toBe(skill);
    }
  });
});

describe('a hunted bot', () => {
  it('alone keeps away from the hunter, and goes to another who is not past it', () => {
    const h = giant(at(east, 10));
    const alone = of(scene([h]));
    expect(alone.why).toBe('hunted-flee');
    expect(dist(point(alone.a), at(east, 10))).toBeGreaterThan(14);
    const behind = ally(3, at(west, 20));
    const beyond = ally(4, at(east, 18));
    const to = of(scene([h, beyond, behind]));
    expect(to.why).toBe('hunted-flee');
    expect(dist(point(to.a), at(west, 20))).toBeLessThan(0.5);
    const s = read(scene([h, beyond]));
    expect(toGather(s, s.enemies[0]!)).toBeNull();
  });

  it('alone slows it before it runs, when a spell of its own can', () => {
    const ready = { Q: false, W: false, E: true, R: false };
    const self = { championId: 'ashvyn', abilityReady: ready };
    const near = of(scene([giant(at(east, 8))], GIANT, self));
    expect(near).toMatchObject({ why: 'hunted-slow', a: { kind: 'cast', key: 'E' } });
    expect(of(scene([giant(at(east, 13))], GIANT, self)).why).toBe('hunted-flee');
  });

  it('goes at it with two others near, or with two already on it', () => {
    const by = [ally(3, at(west, 4)), ally(4, at(south, 5))];
    const on = [ally(3, at(east, 12)), ally(4, at(east, 14))];
    for (const others of [by, on]) {
      const o = scene([giant(at(east, 9)), ...others]);
      expect(packed(read(o), read(o).enemies[0]!)).toBe(true);
      expect(of(o)).toMatchObject({ a: { kind: 'attack', targetId: GIANT } });
    }
    const one = scene([giant(at(east, 9)), by[0]!]);
    expect(packed(read(one), read(one).enemies[0]!)).toBe(false);
  });

  it('goes at it alone once it is low', () => {
    const low = scene([giant(at(east, 7), { hpFrac: PACK_ALONE_HP - 0.2 })]);
    expect(of(low).a).toEqual({ kind: 'attack', targetId: GIANT });
  });

  it('far from it, walks to it with the others and gathers without them', () => {
    const far = giant(at(east, 26));
    const with2 = of(scene([far, ally(3, at(west, 4)), ally(4, at(south, 5))]));
    expect(with2.why).toBe('hunted-press');
    expect(dist(point(with2.a), at(east, 26))).toBeLessThan(0.5);
    const with1 = of(scene([far, ally(3, at(north, 18))]));
    expect(with1.why).toBe('hunted-gather');
    expect(dist(point(with1.a), at(north, 18))).toBeLessThan(0.5);
    // Hurt, it waits with the others instead of walking back to it.
    const hurt = scene([far, ally(3, at(west, 4)), ally(4, at(south, 5))], GIANT, { hpFrac: 0.2 });
    expect(of(hurt).why).toBe('hunted-wait');
  });

  it('gathers while nobody hunts yet', () => {
    expect(of(scene([ally(3, at(north, 18))], null)).why).not.toBe('hunted-flee');
    expect(PACK_CLEAR_M).toBeGreaterThan(12);
  });
});

describe('the hunter', () => {
  it('goes for the one alone before a nearer one with company', () => {
    const o = scene(
      [enemy(3, at(east, 6)), enemy(4, at(east, 8)), enemy(5, at(east, 9)), enemy(6, at(west, 9))],
      1,
    );
    expect(of(o).a).toEqual({ kind: 'attack', targetId: 6 });
  });

  it('leaves a crowd it cannot take', () => {
    const crowd = Array.from({ length: PREY_MOST }, (_, i) => enemy(3 + i, at(east, 6 + i)));
    const r = of(scene(crowd, 1));
    expect(r.why).toBe('hunter-leave');
    expect(dist(point(r.a), at(east, 8))).toBeGreaterThan(12);
    expect(of(scene(crowd.slice(1), 1)).a.kind).toBe('attack');
  });

  it('searches the yard with nobody in sight', () => {
    const o = scene([], 1);
    const p = at(north, 20);
    const sweep = [{ x: p.x, y: p.y, z: p.z, seen: null }];
    o.royale!.bout = { ...o.royale!.bout!, sweep };
    const r = of(o);
    expect(r.why).toBe('hunter-search');
    expect(dist(point(r.a), p)).toBeLessThan(0.5);
  });
});
