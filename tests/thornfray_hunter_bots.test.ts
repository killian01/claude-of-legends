// A house bot in The Hunt (src/sim/royale/bot/hunter_calls.ts, fight.ts), on
// observations built by hand: it weighs the hunter by the health and the
// damage it has; hunted, it runs from the one about to hunt, keeps clear of
// it while it is fresh, runs when it comes, gathers, and turns on it with
// enough of the others, never all of them at once; and as the hunter it goes
// for the one alone, and where it is told the nearest is.

import { describe, expect, it } from 'vitest';
import {
  FRESH_S,
  HUNT_BOTS,
  KEEP_M,
  PACK_FINISH,
  PACK_GROWS_S,
  PACK_LEAST,
  PACK_LOW_HP,
  PACK_STRIKERS,
  PREY_MOST,
  SCATTER_M,
  TEAM_BOTS,
} from '../src/sim/content/bots/bout_skills';
import { HUNT } from '../src/sim/content/bouts/hunt';
import { HUNTER } from '../src/sim/content/bouts/hunter';
import { dist, type Vec3 } from '../src/sim/geo';
import type { ObsBout, Observation, ObsUnit } from '../src/sim/policy';
import { effectiveSkill } from '../src/sim/royale/bot/brain';
import { royaleOdds, weigh } from '../src/sim/royale/bot/fight';
import { strikers, turnsOnIt } from '../src/sim/royale/bot/hunter_calls';
import { along } from '../src/sim/royale/layout';
import { R } from './royale_fixture';
import {
  boutOf,
  east,
  enemy,
  here,
  NOW,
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
// The hunter past its first seconds.
const LONG = FRESH_S + 5;

// The bot (unit 1), hunted, or with `hunter` 1 the hunter itself, `since`
// seconds into its hunt; null while nobody hunts nor is about to.
function scene(
  units: ObsUnit[],
  hunter: number | null = GIANT,
  self = {},
  bout: Partial<ObsBout> = {},
  since = LONG,
): Observation {
  const side = hunter === 1 ? 1 : 0;
  const turn = hunter === null ? {} : { hunter: { id: hunter, at: NOW - since, hunting: true } };
  const r = royale(HUNT, true, { anchor: null, bout: { ...boutOf(HUNT), side, ...turn, ...bout } });
  return obs(units, r, { team: side, ...self });
}
const of = (o: Observation) => play(o, sure(normal), HUNT_BOTS);
const read = (o: Observation) => sense(o, normal, HUNT_BOTS);
const goes = (o: Observation): boolean => {
  const s = read(o);
  return turnsOnIt(s, s.enemies[0]!, HUNT_BOTS.floor);
};
// Others around the bot, `n` of them within a few meters.
const around = (n: number): ObsUnit[] =>
  [at(west, 4), at(south, 5), at(north, 5), at(west, 7), at(south, 8), at(north, 8)]
    .slice(0, n)
    .map((p, i) => ally(3 + i, p));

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
  const rises = { hunter: { id: 5, at: NOW + 2, hunting: false } };

  it('scatters from the one about to hunt, and from the others', () => {
    const riser = ally(5, at(east, 6));
    const o = scene([riser, ally(6, at(west, 5))], null, {}, rises);
    const r = of(o);
    expect(r.why).toBe('hunted-scatter');
    const to = point(r.a);
    expect(dist(to, at(east, 6))).toBeGreaterThan(9);
    expect(dist(to, at(west, 5))).toBeGreaterThan(5);
    // Far enough, it runs no more; and the one about to hunt stands.
    expect(of(scene([ally(5, at(east, SCATTER_M + 2))], null, {}, rises)).why).not.toBe(
      'hunted-scatter',
    );
    const self = { hunter: { id: 1, at: NOW + 2, hunting: false } };
    expect(of(scene([riser], null, {}, self)).why).toBe('hunter-rise');
  });

  it('keeps clear of a fresh hunter, however many are together', () => {
    const near = scene([giant(at(east, 12)), ...around(5)], GIANT, {}, {}, 2);
    expect(goes(near)).toBe(false);
    // Nor beside the ones that stood round it as it was crowned, nor one it
    // has caught already: they scatter.
    const crowned = [ally(3, at(east, 5)), ally(4, at(east, 7)), ally(5, at(south, 5))];
    const caught = ally(7, at(east, 5), { hpFrac: 0 });
    const beside = scene([giant(at(east, 6)), ...crowned, caught], GIANT, {}, {}, 2);
    expect(goes(beside)).toBe(false);
    expect(of(beside).why).toBe('hunted-flee');
    const r = of(near);
    expect(r.why).toBe('hunted-flee');
    expect(dist(point(r.a), at(east, 12))).toBeGreaterThan(KEEP_M);
    expect(goes(scene([giant(at(east, 12)), ...around(5)]))).toBe(true);
  });

  it('alone runs when it comes, toward the others when they are not past it', () => {
    const h = giant(at(east, 10));
    const r = of(scene([h, ally(3, at(north, 25))]));
    expect(r.why).toBe('hunted-flee');
    expect(dist(point(r.a), at(east, 10))).toBeGreaterThan(12);
    expect(dist(point(r.a), at(north, 25))).toBeLessThan(25);
    // Out of its reach and not after it, it gathers instead.
    const calm = of(scene([giant(at(east, 22)), ally(3, at(north, 18))]));
    expect(calm.why).toBe('hunted-gather');
    expect(dist(point(calm.a), at(north, 18))).toBeLessThan(0.5);
  });

  it('slows it only once it is on it, when a spell of its own can', () => {
    const ready = { Q: false, W: false, E: true, R: false };
    const self = { championId: 'ashvyn', abilityReady: ready };
    const after = { chased: true as const };
    const near = of(scene([giant(at(east, 6))], GIANT, self, after));
    expect(near).toMatchObject({ why: 'hunted-slow', a: { kind: 'cast', key: 'E' } });
    expect(of(scene([giant(at(east, 10))], GIANT, self, after)).why).toBe('hunted-flee');
    expect(of(scene([giant(at(east, 6))], GIANT, self)).why).toBe('hunted-flee');
  });

  it('turns on it with three others near, or beside one it has just caught', () => {
    const h = giant(at(east, 9));
    expect(goes(scene([h, ...around(PACK_LEAST - 2)]))).toBe(false);
    const o = scene([h, ...around(PACK_LEAST - 1)]);
    expect(goes(o)).toBe(true);
    expect(of(o)).toMatchObject({ a: { kind: 'attack', targetId: GIANT } });
    const caught = ally(7, at(east, 7), { hpFrac: 0 });
    expect(goes(scene([h, caught]))).toBe(true);
    expect(goes(scene([h, ally(7, at(east, 30), { hpFrac: 0 })]))).toBe(false);
  });

  it('goes on to it with one fewer once it has set off, and does not turn to and fro', () => {
    const h = giant(at(east, 24));
    const strung = [ally(3, at(west, 4)), ally(4, at(south, 14))];
    expect(goes(scene([h, ...strung]))).toBe(false);
    const off = { dest: at(east, 24) };
    expect(goes(scene([h, ...strung], GIANT, off))).toBe(true);
    // The same between two to join: on to the one it is walking to.
    const two = [ally(3, at(north, 13)), ally(4, at(south, 14))];
    const far = giant(at(east, 34));
    expect(dist(point(of(scene([far, ...two])).a), at(north, 13))).toBeLessThan(0.5);
    const walking = of(scene([far, ...two], GIANT, { dest: at(south, 17) }));
    expect(walking.why).toBe('hunted-gather');
    expect(dist(point(walking.a), at(south, 14))).toBeLessThan(0.5);
  });

  it('waiting, never stands on one spot', () => {
    const o = scene([giant(at(east, 22)), ...around(3)], GIANT, { hpFrac: 0.2 });
    const r = of(o);
    expect(r.why).toBe('hunted-wait');
    const to = point(r.a);
    expect(dist(to, here)).toBeGreaterThan(3);
    expect(dist(to, at(east, 22))).toBeGreaterThan(KEEP_M);
    // On its way it goes on; there, it goes somewhere else.
    const going = scene([giant(at(east, 22)), ...around(3)], GIANT, { hpFrac: 0.2, dest: to });
    expect(of(going).a).toEqual({ kind: 'noop' });
  });

  it('goes at it alone once it is low, and never hurt otherwise', () => {
    const low = scene([giant(at(east, 7), { hpFrac: PACK_LOW_HP - 0.2 })]);
    expect(of(low).a).toEqual({ kind: 'attack', targetId: GIANT });
    const hurt = scene([giant(at(east, 9)), ...around(4)], GIANT, { hpFrac: 0.2 });
    expect(goes(hurt)).toBe(false);
  });

  it('goes with a few at a time, the nearest, the rest waiting out of reach', () => {
    const six = around(6);
    const h = giant(at(east, 18));
    const s = read(scene([h, ...six]));
    const who = strikers(s, h, 0.3);
    expect(who.size).toBe(PACK_STRIKERS);
    // The bot is the nearest to it, so one of them; from the far side not.
    expect(who.has(1)).toBe(true);
    expect(
      strikers(read(scene([giant(at(west, 18)), ...six])), giant(at(west, 18)), 0.3).size,
    ).toBe(PACK_STRIKERS);
    const back = scene([giant(at(west, 18)), ...six.map((a, i) => ally(a.id, at(west, 4 + i)))]);
    expect(goes(back)).toBe(false);
    expect(of(back).why).toBe('hunted-wait');
    const weak = giant(at(east, 18), { hpFrac: 0.2 });
    expect(strikers(s, weak, 0).size).toBe(PACK_FINISH);
    // The longer it hunts, the more of them go.
    const long = read(scene([h, ...six], GIANT, {}, {}, 2 * PACK_GROWS_S + 1));
    expect(strikers(long, h, 0.3).size).toBe(PACK_STRIKERS + 2);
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
    expect(of(scene(crowd.slice(2), 1)).a.kind).toBe('attack');
  });

  it('goes where it is told the nearest is, with nobody in sight', () => {
    const p = at(north, 25);
    const r = of(scene([], 1, {}, { prey: p }));
    expect(r.why).toBe('hunter-chase');
    expect(dist(point(r.a), p)).toBeLessThan(0.5);
  });
});
