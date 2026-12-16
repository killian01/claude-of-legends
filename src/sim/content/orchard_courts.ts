import type { TerrainNavData } from '../terrain_nav';
import type { GameMap } from './map';

// The original stones end at 16 m. Keep the rear fountain, its landing
// and both stairways in place. The new apron opens towards the three lanes.
export const COURT_RADIUS = 17.8;
const EDGE_CLEARANCE = 0.4;
const TOWER_CLEARANCE = 2.6;
const square = (n: number) => n * n;

// Apply to fresh records only. Every host (including replays) runs the same
// operation before constructing its navigation grid and content fingerprint.
export function openOrchardCourts(map: GameMap, nav: TerrainNavData) {
  const { cells, cellSize, heights, origin, blockedValue } = nav;
  const level = Math.round(1.63 / nav.heightScale);
  for (const base of map.sanctums) {
    const sign = base.team === 0 ? 1 : -1;
    const guards = map.towers.filter((t) => t.team === base.team && t.lane === 'sanctum');
    const old = guards.map((t) => ({ x: t.x, z: t.z }));
    // Keep the side approaches open and both practice posts visible from
    // either fountain. Each guardian sits 12.54 m from its Sanctum.
    for (const tower of guards) {
      const side = Math.abs(tower.x - base.x) > Math.abs(tower.z - base.z);
      tower.x = base.x + sign * (side ? 12.54 : 1.3);
      tower.z = base.z + sign * (side ? 0.13 : 12.47);
    }
    const bounds = (value: number, min: number) =>
      Math.max(0, Math.min(cells, Math.floor((value - min) / cellSize)));
    const fromX = bounds(base.x - COURT_RADIUS, origin.x),
      toX = bounds(base.x + COURT_RADIUS, origin.x);
    const fromZ = bounds(base.z - COURT_RADIUS, origin.z),
      toZ = bounds(base.z + COURT_RADIUS, origin.z);
    for (let j = fromZ; j < toZ; j++)
      for (let i = fromX; i < toX; i++) {
        const x = origin.x + (i + 0.5) * cellSize,
          z = origin.z + (j + 0.5) * cellSize;
        const dx = x - base.x,
          dz = z - base.z,
          r2 = dx * dx + dz * dz;
        const cell = j * cells + i;
        const under = (p: { x: number; z: number }) =>
          square(x - p.x) + square(z - p.z) <= square(TOWER_CLEARANCE);
        if (guards.some(under)) {
          heights[cell] = blockedValue;
          continue;
        }
        if (heights[cell] === blockedValue && old.some(under)) {
          heights[cell] = r2 < square(7.4) ? Math.round(1.73 / nav.heightScale) : level;
        }
        if (
          r2 >= square(15.55) &&
          r2 <= square(COURT_RADIUS - EDGE_CLEARANCE) &&
          sign * (dx * 0.74 + dz * 0.673) > 4 &&
          heights[cell]! < level
        ) {
          heights[cell] = level;
        }
      }
  }
}
