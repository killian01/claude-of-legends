// The way to a first fight, decided without the DOM: until the own champion
// fights (or during the Solo Respawn opening), an edge arrow points at
// the marked opponent or the nearest enemy champion alive
// and in the team's sight while it is off the screen (ui/royale_edges.ts
// places it, ahead of the far loud moments). A champion that walked off
// from the foe it came down beside sees where the fight is. The arrow is a
// button too: a tap or a click on it orders an attack on that champion
// (foeArrowAttack). Pure: the champions the client knows, the own one's
// point and team, whether it fought, and who the team sees.

import type { Vec3 } from '../sim/geo';
import { arcDistance } from './royale_moments';

// A foe's red, apart from the Burr's pink and the Ablaze ember.
export const FOE_ARROW_COLOR = '#ff6a5a';

// No farther than this along the ground: past it, a champion in sight is
// a long walk away, and the cache or the light says more.
export const FOE_ARROW_M = 40;

export interface FoeTarget {
  key: 'foe';
  kind: 'foe';
  unitId: number;
  at: Vec3;
  // A foe counts nothing down.
  secondsLeft?: never;
}

// A champion as the client world lists it.
export interface FoeUnit {
  id: number;
  kind: string;
  team: number;
  dead: boolean;
  pos: { x: number; y?: number; z: number };
}

export function foeTarget(
  units: Iterable<FoeUnit>,
  self: { id: number; team: number; pos: { x: number; y?: number; z: number } } | null,
  fought: boolean,
  seen: (id: number) => boolean,
  preferred: number | null = null,
): FoeTarget | null {
  if (fought || !self) return null;
  let best: FoeTarget | null = null;
  let bestD = FOE_ARROW_M;
  for (const u of units) {
    if (u.id === self.id || u.dead || u.kind !== 'champion' || u.team === self.team) continue;
    if (typeof u.pos.y !== 'number' || !seen(u.id)) continue;
    const d = arcDistance(self.pos, u.pos);
    if (u.id === preferred && d <= FOE_ARROW_M)
      return { key: 'foe', kind: 'foe', unitId: u.id, at: { x: u.pos.x, y: u.pos.y, z: u.pos.z } };
    if (d <= bestD) {
      bestD = d;
      best = { key: 'foe', kind: 'foe', unitId: u.id, at: { x: u.pos.x, y: u.pos.y, z: u.pos.z } };
    }
  }
  return best;
}

// Who a tap or a click on the foe's arrow attacks: the champion it points
// at, while it still stands and is seen. Null when no arrow stands or the
// foe fell or went out of sight since it was drawn.
export function foeArrowAttack(
  target: FoeTarget | null,
  alive: (id: number) => boolean,
  seen: (id: number) => boolean,
): number | null {
  if (!target) return null;
  return alive(target.unitId) && seen(target.unitId) ? target.unitId : null;
}
