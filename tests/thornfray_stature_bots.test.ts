// How a house bot takes what the takedowns made of everyone (CONTEXT.md:
// Stature; content/bots/bout_skills.ts STATURE_*), on observations built by
// hand: it weighs a powerful champion for what it is, goes for the powerful
// enemy first, joins a powerful ally's fight sooner, and with a stature of
// its own takes a worse fight but leaves it earlier; and more of them go at
// once at a powerful giant.

import { describe, expect, it } from 'vitest';
import {
  HUNT_BOTS,
  PACK_STATURE,
  PACK_STRIKERS,
  SIDE_JOIN_ODDS,
  STATURE_CARE,
  STATURE_JOIN,
  STATURE_NERVE,
  STATURE_PULL_M,
  TEAM_BOTS,
} from '../src/sim/content/bots/bout_skills';
import { HUNT } from '../src/sim/content/bouts/hunt';
import { STATURE, statureShares } from '../src/sim/content/bouts/stature';
import { TEAM_TAKEDOWNS } from '../src/sim/content/bouts/team_takedowns';
import type { Vec3 } from '../src/sim/geo';
import type { Observation, ObsUnit } from '../src/sim/policy';
import { nerveOf } from '../src/sim/royale/bot/brain';
import { pickTarget, royaleOdds } from '../src/sim/royale/bot/fight';
import { strikers } from '../src/sim/royale/bot/hunter_calls';
import { joinOdds } from '../src/sim/royale/bot/side_calls';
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
  royale,
  sense,
  south,
  sure,
  yard,
} from './thornfray_obs';

const at = (dir: Vec3, m: number): Vec3 => along(here, dir, m, R);
const ally = (id: number, p: Vec3, extra: Partial<ObsUnit> = {}): ObsUnit =>
  enemy(id, p, { friendly: true, ...extra });

function scene(units: ObsUnit[], self = {}): Observation {
  const r = royale(TEAM_TAKEDOWNS, true, {
    dusk: yard(at(south, 20), { next: null }),
    anchor: 1,
    bout: { ...boutOf(TEAM_TAKEDOWNS), side: 0, scores: { own: 0, other: 0 }, scoreTo: 30 },
  });
  return obs(units, r, self);
}
const read = (o: Observation) => sense(o, normal, TEAM_BOTS);

describe('a bot', () => {
  it('weighs a champion by what its takedowns made of it, its own too', () => {
    const foe = enemy(2, at(east, 6), { stature: 5 });
    const { health, damage } = statureShares(STATURE, 5);
    const w = Math.sqrt(health * damage);
    expect(royaleOdds(read(scene([foe])), foe)).toBeCloseTo(1 / (1 + w), 6);
    expect(royaleOdds(read(scene([foe], { stature: 5 })), foe)).toBeCloseTo(0.5, 6);
  });

  it('goes for the powerful enemy before one as near, and not across the yard for it', () => {
    const pick = (m: number) =>
      pickTarget(read(scene([enemy(2, at(east, 5)), enemy(3, at(north, m), { stature: 4 })])), 20)
        ?.id;
    expect(pick(5 + 4 * STATURE_PULL_M - 0.5)).toBe(3);
    expect(pick(5 + 4 * STATURE_PULL_M + 0.5)).toBe(2);
  });

  it("joins a powerful ally's fight at odds it would leave to another", () => {
    const far = at(east, 34);
    const mate = (stature: number) => read(scene([ally(11, along(far, north, 4, R), { stature })]));
    expect(joinOdds(mate(0), far)).toBe(SIDE_JOIN_ODDS);
    expect(joinOdds(mate(4), far)).toBeCloseTo(SIDE_JOIN_ODDS - 4 * STATURE_JOIN, 9);
  });

  it('is bolder with its own, and leaves a losing fight with more health', () => {
    const calm = nerveOf(read(scene([])), false);
    expect(nerveOf(read(scene([], { stature: 4 })), false)).toBeCloseTo(
      calm - 4 * STATURE_NERVE,
      9,
    );
    // Two on it, as hurt as it is, just over the health a bot backs off at.
    const as = { hpFrac: normal.retreatHp + 0.04 };
    const two = [enemy(2, at(east, 6), as), enemy(3, at(east, 7), as)];
    const hurt = { hpFrac: normal.retreatHp + 0.02, struckAt: 19.5 };
    expect(STATURE_CARE * 4).toBeGreaterThan(0.02);
    const why = (stature: number) =>
      play(scene(two, { ...hurt, stature }), sure({ ...normal, fightOdds: 0 }), TEAM_BOTS).why;
    expect(['fight', 'finish', 'struck-back']).toContain(why(0));
    expect(['exit', 'answer', 'back-off']).toContain(why(4));
  });

  it('goes at a powerful giant with more of the others', () => {
    const mates = [11, 12, 13, 14, 15, 16].map((id, i) => ally(id, at(north, 3 + i)));
    const goes = (stature: number): number => {
      const giant = enemy(2, at(east, 18), { stature });
      const r = royale(HUNT, true, {
        dusk: yard(at(south, 20), { next: null }),
        bout: { ...boutOf(HUNT), side: 0, hunter: { id: 2, at: 8, hunting: true } },
      });
      return strikers(sense(obs([giant, ...mates], r), normal, HUNT_BOTS), giant, 0.3).size;
    };
    expect(goes(0)).toBe(PACK_STRIKERS);
    expect(goes(PACK_STATURE)).toBe(PACK_STRIKERS + 1);
    expect(goes(2 * PACK_STATURE)).toBe(PACK_STRIKERS + 2);
  });
});
