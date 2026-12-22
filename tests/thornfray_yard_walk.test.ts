// The ground of a Thornfray's round (src/sim/ground.ts Enclosure, sphere_nav
// .ts fillPockets and findSpherePath): the pockets of a yard that can only be
// reached by going outside are no ground while the round stands, so nobody
// lands, comes back or is thrown there; and where the ring never moves a walk
// between two places inside it never leads outside, for people and bots, in
// the sim and in the client's prediction of it. The battle royale's ground is
// the one it always was.

import { describe, expect, it } from 'vitest';
import { starOrchard } from '../server/star_orchard';
import { ClientWorld } from '../src/net/client_world';
import type { ServerMsg } from '../src/net/protocol';
import { buildRoyaleSim, type ReplayPick } from '../src/net/replay';
import { HUNT } from '../src/sim/content/bouts/hunt';
import { LAST_STANDING } from '../src/sim/content/bouts/last_standing';
import { TEAM_TAKEDOWNS } from '../src/sim/content/bouts/team_takedowns';
import { dirTo, dist, type Vec3 } from '../src/sim/geo';
import type { SphereGround } from '../src/sim/ground';
import { Rng } from '../src/sim/rng';
import { along, randomHeading } from '../src/sim/royale/layout';
import type { Sim } from '../src/sim/sim';
import type { SphereNavGrid } from '../src/sim/sphere_nav';
import { loadPlanet } from './royale_planet';
import { boutPicks, buildBout, farOut, land } from './thornfray_fixture';

const YARD = 40;

const royalePicks = (): ReplayPick[] => boutPicks(3).map((p, team) => ({ ...p, team }));

// Every point of a walk, a meter apart, as far from the yard's heart.
function depths(from: Vec3, path: readonly Vec3[], heart: Vec3): number[] {
  const out: number[] = [];
  let at = from;
  for (const p of path) {
    const n = Math.max(1, Math.ceil(dist(at, p)));
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const q = {
        x: at.x + (p.x - at.x) * t,
        y: at.y + (p.y - at.y) * t,
        z: at.z + (p.z - at.z) * t,
      };
      out.push(YARD - dist(q, heart));
    }
    at = p;
  }
  return out;
}

// Pairs of places near the edge of a yard, both well inside it.
function pairs(sim: Sim, heart: Vec3, n: number): [Vec3, Vec3][] {
  const rng = new Rng(9);
  const R = sim.royaleMode!.layout.radius;
  const out: [Vec3, Vec3][] = [];
  while (out.length < n) {
    const [a, b] = [0, 1].map(() => {
      const p = sim.royaleMode!.ground.nearestWalkable(
        along(heart, randomHeading(rng, heart), 28 + 9 * rng.next(), R),
      );
      return p && dist(p, heart) > 28 && dist(p, heart) < 37 ? p : null;
    });
    if (a && b && dist(a, b) < 40) out.push([a, b]);
  }
  return out;
}

const leaves = (sim: Sim, heart: Vec3, [a, b]: [Vec3, Vec3]): boolean =>
  depths(a, sim.ground.findPath(a, b) as Vec3[], heart).some((d) => d < 0);

const yardOf = (sim: Sim): Vec3 => sim.royaleMode!.schedule.caps[0]!.center;

describe('the pockets of a yard', () => {
  // Every champion can walk to every other and to the heart, inside.
  const cutOff = (sim: Sim, ids: readonly number[]): number[] => {
    const heart = yardOf(sim);
    const lead = sim.royaleMode!.ground.nearestWalkable(heart)!;
    return ids.filter((id) => {
      const from = sim.units.get(id)!.pos as Vec3;
      const path = sim.ground.findPath(from, lead) as Vec3[];
      return path.length === 0 || depths(from, path, heart).some((d) => d < 0);
    });
  };

  it('take no champion at the landing, in any game', () => {
    for (const kind of [HUNT, TEAM_TAKEDOWNS, LAST_STANDING]) {
      for (const region of ['groves', 'cliffs'] as const) {
        for (let seed = 1; seed <= 6; seed++) {
          const { sim, unitIds } = buildBout({ kind, seed, region });
          land(sim);
          expect(cutOff(sim, unitIds)).toEqual([]);
        }
      }
    }
  });

  it('are closed for the round and opened after it', () => {
    const ground = loadPlanet().ground() as SphereGround<SphereNavGrid>;
    const before = ground.snapshotBlockers();
    const { sim } = buildBout({ kind: HUNT, seed: 1, region: 'groves' });
    ground.enclose({ center: yardOf(sim), radius: YARD, keep: null });
    const closed = ground.snapshotBlockers();
    const filled = closed.filter((n, i) => n !== before[i]).length;
    // Four of them, about ten meters each.
    expect(filled).toBeGreaterThan(1000);
    expect(filled).toBeLessThan(1600);
    // A second round on the same ground closes its own alone.
    ground.enclose({ center: yardOf(sim), radius: YARD, keep: 38 });
    expect(ground.snapshotBlockers()).toEqual(closed);
    ground.enclose(null);
    expect(ground.snapshotBlockers()).toEqual(before);
  });
});

describe('a walk in a yard whose ring stands still', () => {
  const { sim } = buildBout({ kind: TEAM_TAKEDOWNS, seed: 2, region: 'cliffs' });
  const heart = yardOf(sim);
  const all = pairs(sim, heart, 60);

  it('stays inside, where the shortest way may not', () => {
    expect(all.filter((p) => leaves(sim, heart, p))).toEqual([]);
    for (const [a, b] of all) expect(dist(sim.ground.findPath(a, b).at(-1)!, b)).toBeLessThan(1.5);
  });

  it('still leads in from outside, and out to a place outside', () => {
    const out = sim.royaleMode!.ground.nearestWalkable(farOut(sim))!;
    const edge = along(heart, dirTo(heart, all[0]![0]) as Vec3, YARD + 6, 80);
    const beyond = sim.royaleMode!.ground.nearestWalkable(edge)!;
    const near = all[0]![0];
    expect(dist(beyond, heart)).toBeGreaterThan(YARD);
    expect(dist(sim.ground.findPath(beyond, near).at(-1)!, near)).toBeLessThan(1.5);
    expect(dist(sim.ground.findPath(near, beyond).at(-1)!, beyond)).toBeLessThan(1.5);
    expect(out).not.toBeNull();
  });

  it("is not the battle royale's, whose ground nothing encloses", () => {
    const { sim: planet } = buildRoyaleSim(loadPlanet(), 3, royalePicks(), 'respawn');
    const bare = loadPlanet().ground();
    expect(planet.ground.snapshotBlockers()).toEqual(bare.snapshotBlockers());
    for (const [a, b] of all.slice(0, 20)) {
      expect(planet.ground.findPath(a, b)).toEqual(bare.findPath(a, b));
    }
  });
});

describe('the prediction of the own champion', () => {
  it('walks the same ground as the sim, round after round', () => {
    const { sim } = buildBout({ kind: HUNT, seed: 1, region: 'groves' });
    const ground = loadPlanet().ground() as SphereGround<SphereNavGrid>;
    const bare = ground.snapshotBlockers();
    const world = new ClientWorld(() => {}, starOrchard().map, { ground, pads: [] });
    const c = yardOf(sim);
    const start = { g: 'hunt', b: 0, n: 1, s: 0, t: [[1, 'a', 'torv', 0, 0, 0]] };
    const enter = (tf: object | undefined): void => {
      const royale = { v: 'respawn', seats: 8, ...(tf ? { tf } : {}) };
      const msg = { t: 'match_start', selfUnitId: 1, team: 0, teams: 2, royale };
      world.applyServer(msg as unknown as ServerMsg);
      const dusk = { p: 0, c: [c.x, c.y, c.z], r: YARD, pe: 0, sh: 0, b: 0.08 };
      const block = { v: 'respawn', st: 'play', de: 0, end: 240, dusk, alive: 8, people: 1 };
      const snap = { t: 'snap', time: 1, units: [], gone: [], projectiles: [], zones: [] };
      const line = tf ? { tf: { cs: [0], pl: 1 } } : {};
      const more = { walls: [], self: null, events: [], winner: null };
      world.applyServer({
        ...snap,
        ...more,
        royale: { ...block, ...line },
      } as unknown as ServerMsg);
    };
    enter(start);
    expect(ground.snapshotBlockers()).toEqual(sim.ground.snapshotBlockers());
    // A battle royale after it is on the open planet again.
    enter(undefined);
    expect(ground.snapshotBlockers()).toEqual(bare);
  });
});
