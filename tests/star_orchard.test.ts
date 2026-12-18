// The Star Orchard test mode (docs/star-orchard.md): the shipped export
// under public/map/star-orchard/ assembles into a map the real sim plays
// with the real house bots, on the exported walkability grid, and the
// launch map stays exactly what it was for every other match.

import { closeSync, openSync, readFileSync, readSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { attachBot } from '../src/sim/content/bots';
import { houseSeats } from '../src/sim/content/bots/house';
import { GAME_MAP } from '../src/sim/content/map';
import {
  courtClearance,
  courtOffset,
  nexusOffset,
  ORCHARD_MARGIN,
} from '../src/sim/content/orchard_courts';
import walls from '../src/sim/content/orchard_walls.json' with { type: 'json' };
import {
  assembleStarOrchard,
  STAR_ORCHARD_TOWERS,
  type StarOrchardLayout,
  type StarOrchardManifest,
  starOrchardMap,
} from '../src/sim/content/star_orchard';
import { segmentDist } from '../src/sim/geo';
import { findPath } from '../src/sim/pathfind';
import { Rng } from '../src/sim/rng';
import { Sim } from '../src/sim/sim';
import { isInvulnerable } from '../src/sim/structure_rules';
import { decodeTerrainNav, TerrainNavGrid } from '../src/sim/terrain_nav';
import type { TeamId } from '../src/sim/types';
import { TOWER_ATTACK_RANGE, TOWER_RADIUS } from '../src/sim/unit';

const folder = new URL('../public/map/star-orchard/', import.meta.url);
const manifest: StarOrchardManifest = JSON.parse(
  readFileSync(new URL('manifest.json', folder), 'utf8'),
);
const layout: StarOrchardLayout = JSON.parse(
  readFileSync(new URL('gameplay.json', folder), 'utf8'),
);
const binary = readFileSync(new URL('navigation.bin', folder));
const navigation = binary.buffer.slice(
  binary.byteOffset,
  binary.byteOffset + binary.byteLength,
) as ArrayBuffer;

// A match the way the test mode builds one: the pick on team 0, the fill
// as house bots on both sides, strict navigation on the exported grid.
function match(team: TeamId = 0, seed = 42) {
  const { map, navigation: grid } = assembleStarOrchard(layout, manifest, navigation);
  const nav = new TerrainNavGrid(grid);
  const sim = new Sim(seed, { map, nav, strictNavigation: true });
  const rng = new Rng(seed);
  const self = sim.addChampion(team, undefined, 'sylra');
  for (const seat of houseSeats([{ championId: 'sylra' }], rng)) {
    attachBot(sim, sim.addChampion(team, undefined, seat.championId).id, seat.bot);
  }
  const other = (team === 0 ? 1 : 0) as TeamId;
  for (const seat of houseSeats([], rng)) {
    attachBot(sim, sim.addChampion(other, undefined, seat.championId).id, seat.bot);
  }
  return { sim, nav, self, map };
}

describe('the Star Orchard export', () => {
  it('ships one revision whose gameplay, navigation and model agree', () => {
    expect(manifest.revision).toBe(layout.revision);
    expect(manifest.sourceSha256).toBe(layout.sourceSha256);
    expect(navigation.byteLength).toBe(manifest.cells ** 2 * 2);
    expect(layout.towers).toHaveLength(STAR_ORCHARD_TOWERS);
  });

  // The JSON chunk of a GLB, which is all these checks read.
  interface GltfHead {
    extensionsUsed?: string[];
    nodes: { name?: string; extras?: { role?: string } }[];
    meshes?: unknown[];
    images?: { mimeType?: string }[];
  }
  function gltfHead(file: URL): GltfHead {
    const fd = openSync(file, 'r');
    try {
      const header = Buffer.alloc(20);
      readSync(fd, header, 0, 20, 0);
      const json = Buffer.alloc(header.readUInt32LE(12));
      readSync(fd, json, 0, json.length, 20);
      return JSON.parse(json.toString('utf8')) as GltfHead;
    } finally {
      closeSync(fd);
    }
  }

  it('ships a model a match can download: compressed, capped, with its towers', () => {
    const file = new URL('map.glb', folder);
    const bytes = statSync(file).size;
    expect(bytes).toBe(manifest.visualReport?.glbBytes);
    expect(bytes).toBeLessThan(60e6);
    const gltf = gltfHead(file);
    expect(gltf.extensionsUsed).toContain('EXT_meshopt_compression');
    expect(gltf.nodes.filter((n) => n.extras?.role === 'defensive_tower')).toHaveLength(
      STAR_ORCHARD_TOWERS,
    );
    for (const image of gltf.images ?? []) expect(image.mimeType).toBe('image/webp');
  });

  it('ships the light model beside it: the same scene, fewer pixels, a third the size', () => {
    // What a phone downloads (src/game/map_quality.ts, scripts/light_map.mjs):
    // the manifest names it and sizes it, and it carries every object of
    // the full one, the towers included, so the loader dresses a match the
    // same way off either.
    expect(manifest.modelLight).toBe('map-light.glb');
    const file = new URL(manifest.modelLight ?? '', folder);
    const bytes = statSync(file).size;
    expect(bytes).toBe(manifest.visualReport?.light?.glbBytes);
    expect(bytes).toBeLessThan(20e6);
    expect(bytes * 2).toBeLessThan(statSync(new URL('map.glb', folder)).size);
    const full = gltfHead(new URL('map.glb', folder));
    const light = gltfHead(file);
    expect(light.nodes.map((n) => n.name)).toEqual(full.nodes.map((n) => n.name));
    expect(light.meshes?.length).toBe(full.meshes?.length);
    expect(light.images?.length).toBe(full.images?.length);
    expect(light.extensionsUsed).toContain('EXT_meshopt_compression');
    expect(light.nodes.filter((n) => n.extras?.role === 'defensive_tower')).toHaveLength(
      STAR_ORCHARD_TOWERS,
    );
    expect(manifest.visualReport?.light?.textureSize).toBeLessThanOrEqual(512);
  });

  it('refuses a gameplay record traced on another Blender source', () => {
    expect(() => starOrchardMap({ ...layout, sourceSha256: 'stale' }, manifest)).toThrow(
      'does not match',
    );
    expect(() => starOrchardMap(layout, { ...manifest, revision: 0 })).toThrow('does not match');
  });

  it('assembles the map: three towers a lane, two guardians a base, five spawns a team', () => {
    const map = starOrchardMap(layout, manifest);
    for (const team of [0, 1] as const) {
      for (const lane of ['top', 'mid', 'bot'] as const) {
        const tiers = map.towers
          .filter((t) => t.team === team && t.lane === lane)
          .map((t) => t.tier)
          .sort();
        expect(tiers).toEqual([1, 2, 3]);
      }
      expect(map.towers.filter((t) => t.team === team && t.lane === 'sanctum')).toHaveLength(2);
      expect(map.spawns?.filter((s) => s.team === team)).toHaveLength(5);
      expect(map.fountains.filter((f) => f.team === team)).toHaveLength(1);
      expect(map.sanctums.filter((s) => s.team === team)).toHaveLength(1);
    }
    // Six camps, a round of three kinds a forest from each team's door:
    // the Spinecrest nearest, then the Brackenlings, the Barkmaw farthest.
    expect(map.camps).toHaveLength(6);
    expect(map.camps.filter((c) => c.kind === 'barkmaw')).toHaveLength(2);
    expect(map.camps.filter((c) => c.kind === 'brackenlings')).toHaveLength(2);
    for (const team of [0, 1] as const) {
      const fountain = map.fountains.find((f) => f.team === team)!;
      const enemy = map.fountains.find((f) => f.team !== team)!;
      const mine = map.camps
        .filter(
          (c) =>
            Math.hypot(c.x - fountain.x, c.z - fountain.z) <
            Math.hypot(c.x - enemy.x, c.z - enemy.z),
        )
        .sort(
          (a, b) =>
            Math.hypot(a.x - fountain.x, a.z - fountain.z) -
            Math.hypot(b.x - fountain.x, b.z - fountain.z),
        );
      expect(mine.map((c) => c.kind)).toEqual(['spinecrest', 'brackenlings', 'barkmaw']);
    }
    // The two rings, one per side lane (tests/rings.test.ts plays them).
    expect(map.rings?.map((r) => r.id).sort()).toEqual(['bot', 'top']);
    // The leash reaches the foot of the fan stairs the export traces.
    for (const ring of map.rings ?? []) expect(ring.leash).toBeGreaterThan(ring.r + 4);
    expect(map.laneWidth).toBe(11.5);
    for (const lane of Object.values(map.lanes)) expect(lane.length).toBeGreaterThan(1);
  });

  it('opens both courtyard approaches and moves the blockers with the guardians', () => {
    const old = decodeTerrainNav(manifest, navigation);
    const { map, navigation: grid } = assembleStarOrchard(layout, manifest, navigation);
    const nav = new TerrainNavGrid(grid);
    expect(grid.heights).not.toBe(old.heights);
    const approach = [0, 0];
    const pad = (grid.cells - old.cells) / 2;
    const world = (x: number, z: number) => ({ x: x + ORCHARD_MARGIN, z: z + ORCHARD_MARGIN });
    expect(grid.origin.x + pad * grid.cellSize).toBeCloseTo(old.origin.x + ORCHARD_MARGIN);
    expect(grid.origin.z + pad * grid.cellSize).toBeCloseTo(old.origin.z + ORCHARD_MARGIN);
    expect(map.size).toBe(156 + 2 * ORCHARD_MARGIN);
    const footprints = walls.map((w) => ({
      a: world(w[0]!, w[1]!),
      b: world(w[2]!, w[3]!),
      width: w[4]!,
    }));
    for (const { a, b } of footprints) {
      for (const t of [0, 0.25, 0.5, 0.75, 1]) {
        expect(nav.isWalkableAt(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)).toBe(false);
      }
    }
    for (const home of map.sanctums) {
      const base = layout.bases[home.team]!;
      const front = world(base.x, base.z);
      const n = nexusOffset(home.team);
      const shift = courtOffset(home.team);
      expect(home.x).toBeCloseTo(front.x + n.x);
      expect(home.z).toBeCloseTo(front.z + n.z);
      // A clear route from the apron, through the gate and down into the forest.
      for (const degrees of [71, 73, 75, 77]) {
        const a = ((degrees + 180 * home.team) * Math.PI) / 180;
        for (let r = 16; r < 22; r += 0.2) {
          expect(nav.isWalkableAt(front.x + r * Math.cos(a), front.z + r * Math.sin(a))).toBe(true);
        }
      }
      const mid = map.lanes.mid[1]!;
      const distance = (p: typeof front) => Math.hypot(p.x - mid.x, p.z - mid.z);
      expect(distance(home) - distance(front)).toBeCloseTo(25.8, 1);
      expect(map.lanes.mid[home.team === 0 ? 0 : map.lanes.mid.length - 1]).toEqual({
        x: home.x,
        z: home.z,
      });
      const guards = map.towers.filter((t) => t.team === home.team && t.lane === 'sanctum');
      const sign = home.team === 0 ? 1 : -1;
      expect(guards).toHaveLength(2);
      const axis = Math.hypot(n.x, n.z);
      const out = (ahead: number, flank: number) => ({
        x: home.x - (n.x * ahead + n.z * flank) / axis,
        z: home.z - (n.z * ahead - n.x * flank) / axis,
      });
      // The centre and both sides of the main approach stay open between
      // the plinths. The former sites by the lane entrances are clear too.
      for (const side of [-2.5, 0, 2.5])
        expect(nav.lineOfWalk(out(4, side), out(axis, side))).toBe(true);
      for (const [dx, dz] of [
        [12.54, 0.13],
        [1.3, 12.47],
      ] as const)
        expect(nav.isWalkableAt(front.x + sign * dx, front.z + sign * dz)).toBe(true);
      for (const flank of [-6, 6]) {
        const p = out(8, flank);
        expect(guards.some((g) => Math.hypot(g.x - p.x, g.z - p.z) < 0.001)).toBe(true);
      }
      for (const tower of guards) {
        const reach = Math.hypot(home.x - tower.x, home.z - tower.z);
        expect(reach).toBeLessThan(TOWER_RADIUS + TOWER_ATTACK_RANGE);
        expect(nav.heightAt(tower.x, tower.z)).toBeCloseTo(1.63, 2);
        expect(nav.isWalkableAt(tower.x, tower.z)).toBe(false);
        const opposite = map.sanctums.find((t) => t.team !== home.team)!;
        expect(
          map.towers.some(
            (t) =>
              t.team === opposite.team &&
              t.lane === 'sanctum' &&
              Math.abs(t.x - opposite.x + tower.x - home.x) < 0.001 &&
              Math.abs(t.z - opposite.z + tower.z - home.z) < 0.001,
          ),
        ).toBe(true);
      }
      for (const p of layout.towers.filter((t) => t.lane === 'sanctum' && t.team === home.team)) {
        expect(nav.isWalkableAt(p.x + ORCHARD_MARGIN, p.z + ORCHARD_MARGIN)).toBe(true);
      }
      const length = Math.hypot(shift.x, shift.z);
      expect(length + 35.6).toBeGreaterThan(2 * 39.29);
      let area = 0,
        walk = 0;
      for (let j = 0; j < grid.cells; j++)
        for (let i = 0; i < grid.cells; i++) {
          const at = j * grid.cells + i;
          const p = nav.cellToWorld(i, j),
            dx = p.x - front.x,
            dz = p.z - front.z;
          if (Math.abs(dx) > 76 || Math.abs(dz) > 76) continue;
          const along = (dx * shift.x + dz * shift.z) / length;
          const across = (dx * shift.z - dz * shift.x) / length;
          const clearance = courtClearance(along, across, length);
          if (clearance >= 0) {
            area++;
            if (nav.isWalkableCell(i, j) && Math.hypot(p.x - home.x, p.z - home.z) > 3.4) {
              walk++;
              if (p.x < 0 || p.z < 0 || p.x > map.size || p.z > map.size)
                throw new Error('Unreachable map margin');
            }
          }
          const u = i - pad,
            v = j - pad;
          const was =
            u >= 0 && v >= 0 && u < old.cells && v < old.cells
              ? old.heights[v * old.cells + u]
              : old.blockedValue;
          if (grid.heights[at] === was) continue;
          if (clearance < 0.399) {
            expect(footprints.some(({ a, b, width }) => segmentDist(p, a, b).d <= width)).toBe(
              true,
            );
            expect(grid.heights[at]).toBe(grid.blockedValue);
          }
          if (
            along < 0 &&
            Math.hypot(dx, dz) > 16 &&
            was === grid.blockedValue &&
            grid.heights[at] !== grid.blockedValue
          )
            approach[home.team]!++;
        }
      // The former court was 1127 m², including blocked structures.
      expect(area * grid.cellSize ** 2).toBeGreaterThan(3000);
      expect(walk * grid.cellSize ** 2).toBeGreaterThan(2 * 1128);
      const exits = Object.values(map.lanes).map(
        (lane) => lane[lane.length === 3 ? 1 : home.team === 0 ? 2 : lane.length - 3]!,
      );
      for (const slot of map.spawns!.filter((s) => s.team === home.team)) {
        expect(nav.heightAt(slot.x, slot.z)).toBeCloseTo(3.82, 2);
        expect(map.fountains[home.team]!.pads?.some((p) => p.x === slot.x && p.z === slot.z)).toBe(
          true,
        );
        for (const target of exits) {
          const route = findPath(nav, slot, target);
          expect(route.length).toBeGreaterThan(0);
          expect(Math.hypot(route.at(-1)!.x - target.x, route.at(-1)!.z - target.z)).toBeLessThan(
            4,
          );
        }
      }
      expect(nav.isWalkableAt(home.x + sign * 7.8, home.z + sign * 7.1)).toBe(true);
    }
    expect(Math.min(...approach)).toBeGreaterThan(20);
    expect(assembleStarOrchard(layout, manifest, navigation).navigation.heights).toEqual(
      grid.heights,
    );
  });

  it('leaves no playable cells sealed behind a return wall', () => {
    const { map, navigation: grid } = assembleStarOrchard(layout, manifest, navigation);
    const nav = new TerrainNavGrid(grid);
    const centre = map.lanes.mid[1]!;
    const start = nav.worldToCell(centre.x, centre.z);
    const n = grid.cells;
    const queue = [start.cz * n + start.cx];
    const seen = new Uint8Array(n * n);
    seen[queue[0]!] = 1;
    for (let i = 0; i < queue.length; i++) {
      const cell = queue[i]!;
      for (const next of [cell - 1, cell + 1, cell - n, cell + n]) {
        if (!seen[next] && nav.isWalkableCell(next % n, Math.floor(next / n))) {
          seen[next] = 1;
          queue.push(next);
        }
      }
    }
    expect(queue.length).toBe(grid.heights.filter((h) => h !== grid.blockedValue).length);
  });

  it('leaves the launch map to every match that does not ask for it', () => {
    const before = JSON.stringify(GAME_MAP);
    const { sim } = match();
    expect(new Sim(7).map).toBe(GAME_MAP);
    expect(sim.map).not.toBe(GAME_MAP);
    expect(JSON.stringify(GAME_MAP)).toBe(before);
    expect(new Sim(7).map.towers).toHaveLength(16);
    expect(sim.map.towers).toHaveLength(STAR_ORCHARD_TOWERS);
  });
});

describe('a match on the Star Orchard', () => {
  it.each([0, 1] as const)(
    'seats team %i on its platform, connected to every lane, camp and the center',
    (team) => {
      const { sim, nav, map } = match(team);
      const fountain = map.fountains.find((f) => f.team === team)!;
      const start = { x: fountain.x, z: fountain.z };
      expect(nav.heightAt(start.x, start.z)).toBeCloseTo(3.82, 2);
      for (const unit of sim.units.values()) {
        if (unit.kind !== 'champion') continue;
        expect(nav.isWalkableAt(unit.pos.x, unit.pos.z)).toBe(true);
        if (unit.team === team) expect(nav.heightAt(unit.pos.x, unit.pos.z)).toBeCloseTo(3.82, 2);
      }
      const destinations = [
        ...manifest.landmarks.map((p) => {
          const delta = p.kind === 'spawn' ? courtOffset(p.team ?? 0) : { x: 0, z: 0 };
          return { x: p.x + delta.x + ORCHARD_MARGIN, z: -p.z + delta.z + ORCHARD_MARGIN };
        }),
        ...Object.values(map.lanes).flat(),
      ];
      for (const destination of destinations) {
        const route = findPath(nav, start, destination);
        expect(route.length, JSON.stringify(destination)).toBeGreaterThan(0);
        let previous = start;
        for (const point of route) {
          expect(nav.lineOfWalk(previous, point), JSON.stringify({ previous, point })).toBe(true);
          previous = point;
        }
      }
    },
  );

  it('protects each lane tower until the tiers in front of it fall', () => {
    const { sim } = match();
    const towers = [...sim.units.values()].filter(
      (u) => u.team === 1 && u.structure?.lane === 'mid',
    );
    const outer = towers.find((u) => u.structure?.tier === 1)!;
    const inner = towers.find((u) => u.structure?.tier === 2)!;
    const base = towers.find((u) => u.structure?.tier === 3)!;
    expect(isInvulnerable(sim.units, outer)).toBe(false);
    expect(isInvulnerable(sim.units, inner)).toBe(true);
    expect(isInvulnerable(sim.units, base)).toBe(true);
    outer.dead = true;
    expect(isInvulnerable(sim.units, inner)).toBe(false);
    expect(isInvulnerable(sim.units, base)).toBe(true);
    inner.dead = true;
    expect(isInvulnerable(sim.units, base)).toBe(false);
  });

  it('keeps baked collisions after a temporary wall over them is lifted', () => {
    const { nav } = match();
    const baseline = nav.snapshotBlockers();
    nav.blockCircle(33.8 + ORCHARD_MARGIN, 29.4 + ORCHARD_MARGIN, 2);
    nav.unblockCircle(33.8 + ORCHARD_MARGIN, 29.4 + ORCHARD_MARGIN, 2);
    expect(nav.snapshotBlockers()).toEqual(baseline);
  });

  it('runs waves, camps and the house bots on the exported grid, every unit on open ground', () => {
    const { sim, nav, map } = match();
    const damage = new Set<string>();
    const advancing = new Set<string>();
    const botsOut = new Set<number>();
    const campBodies = new Set<number>();
    for (let tick = 0; tick < 1800; tick++) {
      for (const u of sim.units.values()) if (u.kind === 'camp') campBodies.add(u.id);
      for (const event of sim.tick()) {
        if (event.type === 'damage') {
          const source = sim.units.get(event.sourceId);
          if (source) damage.add(source.kind);
        }
      }
      if (tick % 100 !== 0) continue;
      for (const unit of sim.units.values()) {
        if (unit.dead || unit.moveSpeed <= 0) continue;
        expect(
          nav.isWalkableAt(unit.pos.x, unit.pos.z),
          JSON.stringify({ tick, id: unit.id, kind: unit.kind, pos: unit.pos }),
        ).toBe(true);
        const home = map.fountains.find((f) => f.team === unit.team)!;
        const away = Math.hypot(unit.pos.x - home.x, unit.pos.z - home.z);
        if (unit.kind === 'minion' && away > 35) advancing.add(`${unit.team}:${unit.lane}`);
        if (unit.kind === 'champion' && sim.policies.has(unit.id) && away > 30)
          botsOut.add(unit.id);
      }
    }
    // Six spots: four lone bodies and two packs of three rose (the two
    // junglers may have cleared their rounds by now).
    expect(campBodies.size).toBeGreaterThanOrEqual(10);
    expect(advancing.size, JSON.stringify([...advancing])).toBe(6);
    // The house bots walk THIS map's lanes: on the launch map's lane
    // coordinates they would stand in cliffs and never leave the platform.
    expect(botsOut.size).toBeGreaterThanOrEqual(6);
    expect(damage.has('minion')).toBe(true);
    expect(damage.has('champion')).toBe(true);
    expect(damage.has('tower')).toBe(true);
  }, 60000);

  it.each([0, 1] as const)('recalls, shops and respawns on platform %i', (team) => {
    const { sim, nav, self, map } = match(team);
    sim.policies.clear();
    const camp = map.camps[team === 0 ? 2 : 3]!;
    self.pos = { x: camp.x, z: camp.z };
    sim.startRecall(self.id);
    for (let tick = 0; tick < 180; tick++) sim.tick();
    const home = map.fountains.find((f) => f.team === team)!;
    expect(self.pos).toEqual({ x: home.x, z: home.z });
    expect(nav.heightAt(self.pos.x, self.pos.z)).toBeCloseTo(3.82, 2);
    expect(sim.buyItem(self.id, 'iron_blade')).toBe(true);
    const champions = [...sim.units.values()].filter((u) => u.kind === 'champion');
    for (const unit of champions) {
      unit.dead = true;
      unit.respawnAt = sim.time;
    }
    sim.tick();
    for (const unit of champions) {
      expect(unit.dead).toBe(false);
      expect(nav.isWalkableAt(unit.pos.x, unit.pos.z)).toBe(true);
      expect(nav.heightAt(unit.pos.x, unit.pos.z)).toBeCloseTo(3.82, 2);
    }
  });

  it.each([0, 1] as const)(
    'heals and sells on every seat of platform %i, and not at its Sanctum',
    (team) => {
      const { sim, map } = match(team);
      sim.policies.clear();
      for (const u of [...sim.units.values()]) if (u.kind === 'tower') sim.units.delete(u.id);
      const seats = map.spawns?.filter((s) => s.team === team) ?? [];
      const champions = [...sim.units.values()].filter(
        (u) => u.kind === 'champion' && u.team === team,
      );
      expect(champions.map((u) => u.pos)).toEqual(seats.map((s) => ({ x: s.x, z: s.z })));
      // The terrace curves behind the fountain. The seats at its ends
      // stand well past the middle pad's reach, and the fountain is there
      // anyway, for the shop and for the healing alike.
      const home = map.fountains.find((f) => f.team === team)!;
      const ends = [seats[0]!, seats[seats.length - 1]!];
      for (const seat of ends) {
        expect(Math.hypot(seat.x - home.x, seat.z - home.z)).toBeGreaterThan(10);
      }
      for (const unit of champions) {
        expect(sim.buyItem(unit.id, 'iron_blade'), `seat ${unit.pos.x},${unit.pos.z}`).toBe(true);
        unit.hp = unit.maxHp / 2;
      }
      sim.tick();
      for (const unit of champions) {
        expect(unit.hp, `seat ${unit.pos.x},${unit.pos.z}`).toBeGreaterThan(unit.maxHp * 0.504);
      }
      // The permanent crescent still fires after both guards fall.
      const foes = [...sim.units.values()].filter((u) => u.kind === 'champion' && u.team !== team);
      const health = foes.map((foe, i) => {
        const seat = seats[i]!;
        foe.pos = { x: seat.x, z: seat.z };
        return foe.hp;
      });
      const shots = sim.tick().filter((e) => e.type === 'crescent');
      expect(shots.map((e) => e.targetId)).toEqual(foes.map((foe) => foe.id));
      for (const [i, foe] of foes.entries()) {
        expect(foe.hp).toBeLessThan(health[i]!);
        expect(shots[i]!.team).toBe(team);
      }
      // Not on the base ground in front of the Sanctum, where a defender fights.
      const sanctum = map.sanctums.find((s) => s.team === team)!;
      const self = champions[0]!;
      const toward = team === 0 ? 1 : -1;
      self.pos = { x: sanctum.x + 5 * toward, z: sanctum.z + toward };
      self.gold = 1000;
      expect(sim.buyItem(self.id, 'iron_blade')).toBe(false);
      expect(sim.sellItem(self.id, 0)).toBe(false);
    },
  );

  it('sends no bot out of its seat empty-handed', () => {
    // The default playbooks shop when the bot stands at its fountain: on the
    // launch map every seat is, and on the terrace every seat now is too.
    const { sim } = match();
    for (let tick = 0; tick < 100; tick++) sim.tick();
    for (const unit of sim.units.values()) {
      if (unit.kind !== 'champion' || !sim.policies.has(unit.id)) continue;
      expect(unit.items.length, `bot ${unit.id} on team ${unit.team}`).toBeGreaterThan(0);
    }
  });

  it('ends when the enemy Sanctum falls', () => {
    const { sim, nav, self } = match();
    sim.policies.clear();
    for (const unit of [...sim.units.values()]) {
      if (unit.team === 1 && unit.kind === 'tower') sim.units.delete(unit.id);
    }
    const sanctum = [...sim.units.values()].find((u) => u.kind === 'sanctum' && u.team === 1)!;
    self.pos = nav.nearestWalkable(sanctum.pos.x - 4, sanctum.pos.z - 4)!;
    sanctum.hp = 40;
    sim.orderAttack(self.id, sanctum.id);
    for (let tick = 0; tick < 100 && sim.winner === null; tick++) sim.tick();
    expect(sim.winner).toBe(0);
  });

  it('is deterministic: two matches on one seed play out identically', () => {
    const a = match(0, 9);
    const b = match(0, 9);
    for (let tick = 0; tick < 600; tick++) {
      a.sim.tick();
      b.sim.tick();
    }
    const state = (sim: Sim) =>
      [...sim.units.values()].map((u) => [u.id, u.pos.x, u.pos.z, u.hp, u.dead]);
    expect(state(a.sim)).toEqual(state(b.sim));
  });
});
