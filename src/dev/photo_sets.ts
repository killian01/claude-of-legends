// The photo stage's two places (src/dev/photo.ts): the Star Orchard and the
// Wanderseed, each the match's own sim, terrain and records, with no bot
// deciding anything and nobody's fog. A set speaks the photographer's flat
// coordinates: on the Star Orchard the sim's own x and z, on the planet
// meters east and ahead of the spot the scene stands on, turned as the scene
// asks. Never imported by the game.

import { loadPlanetRecords } from '../game/planet_records';
import { loadStarOrchardMatch } from '../game/star_orchard';
import { goalOnWire } from '../net/goal_wire';
import { boutRecord, buildBoutSim, buildRoyaleSim, orchardSim } from '../net/replay';
import type { SnapCache, SnapRoyale, WirePoint } from '../net/royale_wire';
import { PlanetChart, rotateAbout } from '../render/planet_chart';
import { loadPlanetGround, planetTerrain } from '../render/planet_terrain';
import { loadStones } from '../render/point_stones';
import type { RenderTerrain } from '../render/terrain';
import { boutKindOf } from '../sim/content/bouts';
import { type FrayGameId, frayGameOf } from '../sim/content/bouts/games';
import { assemblePlanet } from '../sim/content/planet';
import { settle, type Vec3 } from '../sim/geo';
import { SphereGround } from '../sim/ground';
import { POINTS_GOAL_ID } from '../sim/royale/bouts/goal_points';
import { HUNTER_GOAL_ID, setHunter } from '../sim/royale/bouts/hunter';
import type { RegionId } from '../sim/royale/layout';
import type { PlanetLayoutRecord } from '../sim/royale/planet_map';
import { ROYALE_RULES_VERSION } from '../sim/royale/types';
import type { Sim } from '../sim/sim';
import { decodeSphereNav, findSpherePath, SphereNavGrid } from '../sim/sphere_nav';
import type { TeamId, Vec2 } from '../sim/types';
import type { Unit } from '../sim/unit';
import type { IWorld } from '../world_api';
import type { P3 } from './photo_lens';

// A spot of the scene: across and ahead.
export type Spot = readonly [number, number];

export interface Actor {
  who: string;
  team?: TeamId;
  at: Spot;
  // Where it looks: a spot, or the way it faces when `turned` is given.
  face?: Spot;
  skin?: number;
  // What its takedowns made of it, in steps, in a Thornfray's game
  // (CONTEXT.md: Stature).
  stature?: number;
}

export interface Scene {
  place: 'orchard' | 'planet';
  seed?: number;
  cast: Actor[];
  // The planet alone: the spot the scene stands on, a point of the sphere or
  // `point:0` (a point of Hold the Points), the chart's turn in degrees, the
  // Thornfray's game played there, and its yard's region.
  on?: P3 | string;
  turn?: number;
  game?: FrayGameId;
  region?: RegionId;
  // Who holds each of the points, and who is taking it, how far.
  points?: [0 | 1 | null, 0 | 1 | null, number][];
  // The Hunt: which of the cast is the giant.
  giant?: number;
  // The light's cap: its middle, its radius along the ground at the scene's
  // start and at its end, and the seconds between.
  dusk?: { at: Spot; from: number; to?: number; seconds?: number };
  // The Star Orchard alone: minions walk the lanes; the forest's camps stand
  // from the start.
  waves?: boolean;
  camps?: boolean;
  // It snows (CONTEXT.md: Snowfall).
  snow?: boolean;
}

export interface PhotoSet {
  sim: Sim;
  world: IWorld;
  terrain: RenderTerrain;
  // The chart the scene stands on; null on the plane.
  chart: PlanetChart | null;
  // A spot as the sim holds a position.
  toSim(p: Spot): Vec2;
  actors: Unit[];
  // Seconds of the scene gone by, for what the set moves itself.
  clock: { s: number };
}

export async function buildSet(scene: Scene): Promise<PhotoSet> {
  return scene.place === 'planet' ? planetSet(scene) : orchardSet(scene);
}

async function orchardSet(scene: Scene): Promise<PhotoSet> {
  const { orchard, terrain } = await loadStarOrchardMatch(() => {});
  const sim = orchardSim(orchard, scene.seed ?? 7, undefined, scene.snow === true);
  // Nobody's fog: the picture is taken from no side.
  sim.isVisible = () => true;
  if (!scene.waves) {
    (sim as unknown as { nextWaveAt: number }).nextWaveAt = Number.POSITIVE_INFINITY;
  }
  const { campStates } = sim as unknown as { campStates: { nextSpawnAt: number }[] };
  for (const camp of campStates) camp.nextSpawnAt = scene.camps ? 0 : Number.POSITIVE_INFINITY;
  // The rings stay empty until the scene calls their creature.
  for (const ring of sim.ringStates) ring.nextRiseAt = Number.POSITIVE_INFINITY;
  const actors = scene.cast.map((a) =>
    sim.addChampion(a.team ?? 0, { x: a.at[0], z: a.at[1] }, a.who, a.skin ?? 0),
  );
  return {
    sim,
    world: sim,
    terrain,
    chart: null,
    toSim: ([x, z]) => ({ x, z }),
    actors,
    clock: { s: 0 },
  };
}

// The spot's chart, turned about its up by `turn` degrees.
function chartOn(p: Vec3, turn: number): PlanetChart {
  const base = PlanetChart.around(p);
  return new PlanetChart(
    base.up,
    rotateAbout(base.east, base.up, (turn * Math.PI) / 180),
    base.radius,
  );
}

const wire = (p: Vec3): WirePoint => [p.x, p.y, p.z];

async function planetSet(scene: Scene): Promise<PhotoSet> {
  const [records, ground] = await Promise.all([
    loadPlanetRecords(),
    loadPlanetGround({ light: false }),
    loadStones(),
  ]);
  const nav = decodeSphereNav(assemblePlanet(records.layout).nav, records.navigation);
  const planet = {
    layout: records.layout as unknown as PlanetLayoutRecord,
    ground: () => new SphereGround(new SphereNavGrid(nav), findSpherePath),
  };
  const seed = scene.seed ?? 7;
  // Every seat a person's: nothing decides for it but the scene.
  const picks = scene.cast.map((a) => ({
    name: a.who,
    team: (a.team ?? 0) as TeamId,
    championId: a.who,
    sigils: ['riftstep', 'mend'] as [string, string],
    skin: a.skin ?? 0,
  }));
  const kind = scene.game ? boutKindOf(frayGameOf(scene.game)?.kind ?? '') : undefined;
  const { sim, unitIds } = kind
    ? buildBoutSim(planet, {
        seed,
        picks,
        royale: {
          variant: kind.base,
          rules: ROYALE_RULES_VERSION,
          bout: boutRecord(kind, { matchSeed: seed, index: 0, region: scene.region ?? 'ruins' }),
        },
      })
    : buildRoyaleSim(planet, seed, picks, 'respawn');
  const mode = sim.royaleMode;
  if (!mode) throw new Error('no royale mode on the planet');
  sim.isVisible = () => true;
  // The countdown or the drop, and the Grace after it, gone by unseen.
  while (mode.state.stage === 'drop' || sim.time < mode.state.dropEndsAt + 6) sim.tick();
  scene.cast.forEach((a, i) => {
    const u = sim.units.get(unitIds[i]!);
    if (u && a.stature !== undefined) u.stature = a.stature;
  });
  const giant = scene.giant !== undefined ? unitIds[scene.giant] : undefined;
  if (giant !== undefined) {
    // Named here rather than drawn: the role and its slot, as the goal keeps
    // them (royale/bouts/goal_hunter.ts).
    const slot = mode.state.bout?.goals.find((g) => g.id === HUNTER_GOAL_ID);
    if (slot && scene.giant !== undefined) slot.nums.splice(0, 5, scene.giant, 0, 1e6, 1, -1);
    setHunter(mode, sim, giant);
  }
  const goals = (): { at: Vec3; radius: number }[] =>
    mode.state.bout?.goals.find((g) => g.id === POINTS_GOAL_ID)?.prims.slice() ?? [];
  const onWire = (shape: 'circle' | 'carrier', at: Vec3, radius: number, holder: number | null) =>
    goalOnWire({ shape, at, radius, holder });
  // The giant goes where its champion does.
  const carried = () => {
    const at = giant !== undefined ? sim.units.get(giant)?.pos : undefined;
    return at && giant !== undefined ? [onWire('carrier', at as Vec3, 2, giant)] : null;
  };
  const on = scene.on ?? [0, 80, 30];
  let spot: Vec3;
  if (typeof on === 'string') {
    const goal = goals()[Number(on.split(':')[1] ?? 0)];
    if (!goal) throw new Error(`no ${on} in this scene's game`);
    spot = goal.at;
  } else spot = settle({ x: on[0], y: on[1], z: on[2] }, ground.radius) as Vec3;
  const chart = chartOn(spot, scene.turn ?? 0);
  const toSim = ([x, z]: Spot): Vec3 => settle(chart.fromChart(x, z), ground.radius) as Vec3;
  const clock = { s: 0 };
  const caches = mode.state.caches.map(
    (c): SnapCache => [c.id, c.pos.x, c.pos.y, c.pos.z, c.kind === 'golden' ? 1 : 0],
  );
  // What a snapshot would say of the match, as the renderer reads it.
  const royaleView = (): SnapRoyale & { caches: SnapCache[] } => {
    const d = scene.dusk;
    const along = d?.to !== undefined ? Math.min(1, clock.s / (d.seconds ?? 6)) : 0;
    const arc = d ? d.from + ((d.to ?? d.from) - d.from) * along : 0;
    return {
      v: 'respawn',
      st: 'play',
      de: mode.state.dropEndsAt,
      end: sim.time + 200,
      dusk: d
        ? // The radius as a chord, the wire's own measure.
          {
            p: 2,
            c: wire(toSim(d.at)),
            r: 2 * ground.radius * Math.sin(arc / ground.radius / 2),
            pe: sim.time + 60,
            sh: 1,
            b: 0,
          }
        : { p: 0, c: [0, ground.radius, 0], r: 2 * ground.radius, pe: sim.time + 60, sh: 0, b: 0 },
      caches,
      alive: sim.units.size,
      people: 1,
      ...(scene.game
        ? {
            tf: {
              cs: unitIds.map(() => 0),
              pl: 1,
              ss: [0, 0],
              ...(scene.giant !== undefined ? { hu: { s: scene.giant, at: 0 } } : {}),
              g: carried() ?? goals().map((g) => onWire('circle', g.at, g.radius, null)),
              gp: goals().map((_, i) => {
                const [held, taking, share] = scene.points?.[i] ?? [null, null, 0];
                return [held, taking, share, 0] as const;
              }) as [0 | 1 | null, 0 | 1 | null, number, 0 | 1][],
            },
          }
        : {}),
    };
  };
  const world = new Proxy(sim, {
    get(target, key) {
      if (key === 'royaleView') return royaleView;
      const v = Reflect.get(target, key, target) as unknown;
      return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(target) : v;
    },
  }) as unknown as IWorld;
  return {
    sim,
    world,
    terrain: planetTerrain(ground),
    chart,
    toSim,
    actors: unitIds.flatMap((id) => sim.units.get(id) ?? []),
    clock,
  };
}
