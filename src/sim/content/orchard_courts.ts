import type { TerrainNavData } from '../terrain_nav';
import type { GameMap } from './map';
import walls from './orchard_walls.json' with { type: 'json' };

// The front semicircle stays on the lane mouths. The two flanks widen
// into the inner ward, then return to the raised spawn terrace.
export const ORCHARD_MARGIN = 40;
export const COURT_RADIUS = 17.8;
export const FLARE = 8;
export const FLARE_RUN = 14;
// In the local frame of the Nexus, facing the lane entrances.
export const GUARD_ADVANCE = 8;
export const GUARD_FLANK = 6;

export function courtOffset(team: number) {
  const sign = team === 0 ? -1 : 1;
  return { x: 33.6 * sign, z: 28.8 * sign };
}
export function nexusOffset(team: number) {
  const sign = team === 0 ? -1 : 1;
  return { x: 19.6 * sign, z: 16.8 * sign };
}

// The centre of the stone outcrop in the Blender export, relative to
// the rear terrace. The light bake and live model use the same site.
export function crescentSite(rear: { x: number; z: number }, team: number) {
  const sign = team === 0 ? 1 : -1;
  return { x: rear.x - sign * 14.19, z: rear.z - sign * 12.93 };
}

const square = (n: number) => n * n;
const TOWER_CLEARANCE = 2.6;
const EDGE_CLEARANCE = 0.4;
const REAR_WALL_RADIUS = 14.86;

// The old grid stops partway into each extension. Pad it in whole cells
// without resampling any lane, river crossing or forest path.
function padGrid(nav: TerrainNavData) {
  const n = nav.cells;
  const pad = Math.round(24 / nav.cellSize);
  const cells = n + 2 * pad;
  const next = new Int16Array(cells * cells).fill(nav.blockedValue);
  for (let row = 0; row < n; row++) {
    next.set(nav.heights.subarray(row * n, row * n + n), (row + pad) * cells + pad);
  }
  nav.heights = next;
  nav.cells = cells;
  nav.origin = { x: nav.origin.x - pad * nav.cellSize, z: nav.origin.z - pad * nav.cellSize };
}

// Keep all points positive for input, fog, bots and the minimap. This is
// the same translation the terrain root applies to the Blender scene.
function placeMap(map: GameMap, nav: TerrainNavData) {
  const move = (p: { x: number; z: number }) => {
    p.x += ORCHARD_MARGIN;
    p.z += ORCHARD_MARGIN;
  };
  for (const p of [
    nav.origin,
    map.river.a,
    map.river.b,
    ...map.towers,
    ...map.sanctums,
    ...map.fountains,
    ...(map.spawns ?? []),
    ...map.wardenPits,
    ...map.camps,
    ...(map.rings ?? []),
  ])
    move(p);
  for (const fountain of map.fountains) {
    for (const p of fountain.pads ?? []) move(p);
    if (fountain.crescent) move(fountain.crescent);
  }
  for (const lane of Object.values(map.lanes)) for (const p of lane) move(p);
  map.size += 2 * ORCHARD_MARGIN;
}

// Signed clearance from the two round ends and the flared sides, in metres.
export function courtClearance(along: number, across: number, length: number) {
  const end = Math.min(along, length - along);
  if (end < 0) return COURT_RADIUS - Math.sqrt(end * end + across * across);
  return COURT_RADIUS + FLARE * Math.min(1, end / FLARE_RUN) - Math.abs(across);
}

export function openOrchardCourts(map: GameMap, nav: TerrainNavData) {
  padGrid(nav);
  const { cells, cellSize, heights, origin, blockedValue } = nav;
  const bounds = (value: number, min: number) =>
    Math.max(0, Math.min(cells, Math.floor((value - min) / cellSize)));
  const source = heights.slice();
  const level = Math.round(1.63 / nav.heightScale);
  const dial = Math.round(1.73 / nav.heightScale);
  for (const base of map.sanctums) {
    const sign = base.team === 0 ? 1 : -1;
    const delta = courtOffset(base.team);
    const nexus = nexusOffset(base.team);
    const length = Math.sqrt(square(delta.x) + square(delta.z));
    const di = Math.round(delta.x / cellSize);
    const dj = Math.round(delta.z / cellSize);
    const shift = (p: { x: number; z: number }, d = delta) => {
      p.x += d.x;
      p.z += d.z;
    };
    const front = { x: base.x, z: base.z };
    const rear = { x: base.x + delta.x, z: base.z + delta.z };
    shift(base, nexus);
    const fountain = map.fountains.find((f) => f.team === base.team)!;
    shift(fountain);
    fountain.crescent = {
      ...crescentSite(rear, base.team),
      radius: 10,
      interval: 0.4,
      damage: 450,
      hpFraction: 0.4,
    };
    for (const pad of fountain.pads ?? []) shift(pad);
    for (const spawn of map.spawns ?? []) if (spawn.team === base.team) shift(spawn);
    for (const lane of Object.values(map.lanes)) {
      shift(lane[base.team === 0 ? 0 : lane.length - 1]!, nexus);
    }
    const guards = map.towers.filter((t) => t.team === base.team && t.lane === 'sanctum');
    const forwardX = -delta.x / length;
    const forwardZ = -delta.z / length;
    for (const tower of guards) {
      // Preserve the flank of each exported tower, independent of record order.
      const right = (tower.x - front.x) * forwardZ > (tower.z - front.z) * forwardX;
      const lateral = right ? GUARD_FLANK : -GUARD_FLANK;
      tower.x = base.x + forwardX * GUARD_ADVANCE + forwardZ * lateral;
      tower.z = base.z + forwardZ * GUARD_ADVANCE - forwardX * lateral;
    }
    const extent = COURT_RADIUS + FLARE;
    const fromX = bounds(Math.min(rear.x, front.x) - extent, origin.x);
    const toX = bounds(Math.max(rear.x, front.x) + extent, origin.x);
    const fromZ = bounds(Math.min(rear.z, front.z) - extent, origin.z);
    const toZ = bounds(Math.max(rear.z, front.z) + extent, origin.z);
    for (let j = fromZ; j < toZ; j++)
      for (let i = fromX; i < toX; i++) {
        const x = origin.x + (i + 0.5) * cellSize,
          z = origin.z + (j + 0.5) * cellSize;
        const dx = x - front.x,
          dz = z - front.z;
        const along = (dx * delta.x + dz * delta.z) / length;
        const across = (dx * delta.z - dz * delta.x) / length;
        if (courtClearance(along, across, length) < EDGE_CLEARANCE) continue;
        // The last northern wall returns directly to the inner arcade.
        // Leave the wedge of masonry behind that wall outside navigation.
        const end = length - along;
        if (end >= 0 && end < FLARE_RUN / 2) {
          const shoulder = COURT_RADIUS + FLARE / 2 - 0.71;
          const limit = REAR_WALL_RADIUS + ((shoulder - REAR_WALL_RADIUS) * end) / (FLARE_RUN / 2);
          if (across > limit) continue;
        }
        const cell = j * cells + i;
        if (guards.some((t) => square(x - t.x) + square(z - t.z) <= square(TOWER_CLEARANCE))) {
          heights[cell] = blockedValue;
          continue;
        }
        // Only the two stairs and the raised crescent travel with the
        // fountain. The old guardian holes and dial stay out of this copy.
        const rear2 = square(x - rear.x) + square(z - rear.z);
        if (along > length - 5 && (rear2 < square(15.55) || along > length)) {
          // The old shrine and its raised trim are gone. Only copy the
          // steps and playable part of the upper terrace, inside the wall.
          if (rear2 < square(6.7)) heights[cell] = level;
          else if (along > length && rear2 >= square(REAR_WALL_RADIUS))
            heights[cell] = blockedValue;
          else heights[cell] = source[cell - dj * cells - di]!;
        } else if (
          along >= 0 ||
          square(dx) + square(dz) < square(15.55) ||
          sign * (dx * 0.74 + dz * 0.673) > 4
        ) {
          heights[cell] = square(x - base.x) + square(z - base.z) < square(7.4) ? dial : level;
        }
      }
  }

  // The Blender generator exports the solid wall segments and the circular
  // feet of the watchtowers. The open arch above each forest stair has no
  // ground footprint. Stamp these last, after moving the raised landing.
  for (const [x, z, bx, bz, width] of walls as [number, number, number, number, number][]) {
    const dx = bx - x,
      dz = bz - z;
    const length2 = dx * dx + dz * dz;
    const fromX = bounds(Math.min(x, bx) - width, origin.x);
    const toX = bounds(Math.max(x, bx) + width + cellSize, origin.x);
    const fromZ = bounds(Math.min(z, bz) - width, origin.z);
    const toZ = bounds(Math.max(z, bz) + width + cellSize, origin.z);
    for (let j = fromZ; j < toZ; j++)
      for (let i = fromX; i < toX; i++) {
        const px = origin.x + (i + 0.5) * cellSize - x,
          pz = origin.z + (j + 0.5) * cellSize - z;
        const t = length2 ? Math.min(1, Math.max(0, (px * dx + pz * dz) / length2)) : 0;
        if (square(px - dx * t) + square(pz - dz * t) <= square(width))
          heights[j * cells + i] = blockedValue;
      }
  }
  placeMap(map, nav);
}
