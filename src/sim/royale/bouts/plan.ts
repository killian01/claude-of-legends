// A bout's plan (ADR 0035; docs/design/thornfray.md, The yard): a kind and
// its yard turned into what the seams read. The Dusk's plan (dusk.ts
// DuskPlan): the yard as its first cap, the burn outside it, and the kind's
// closings numbered from the end, or none for a yard whose edge never
// moves. The clock. And the map a bout stands on: the planet's, with no
// camp, no ring and no Warden.

import type { BoutKind } from '../../content/bouts/types';
import type { GameMap } from '../../content/map';
import type { Vec3 } from '../../geo';
import type { Enclosure } from '../../ground';
import type { DuskPlan } from '../dusk';
import type { RegionId, RoyaleLayout } from '../layout';
import type { DuskCap } from '../types';

// A bout's yard: a cap of the kind's chord radius around a region's heart.
export interface Yard {
  region: RegionId;
  center: Vec3;
  radius: number;
}

export function yardOf(layout: RoyaleLayout, region: RegionId, radius: number): Yard {
  const heart =
    layout.regions.find((r) => r.id === region)?.heart ??
    layout.regions[0]?.heart ??
    ({ x: layout.radius, y: 0, z: 0 } as Vec3);
  return { region, center: { ...heart }, radius };
}

// The yard as the ground plays in it (ground.ts Enclosure): its cut off
// pockets closed; and where its edge never moves, every walk inside, a step
// from the edge. No path can count on the edge of a yard that closes.
export const KEEP_IN_M = 1.5;
export function yardGround(kind: Pick<BoutKind, 'edge'>, yard: DuskCap): Enclosure {
  const keep = kind.edge.closing ? null : yard.radius - KEEP_IN_M;
  return { center: { ...yard.center }, radius: yard.radius, keep };
}

export interface BoutPlan {
  dusk: DuskPlan;
  yard: DuskCap;
  // Seconds from landing to the round's clock end.
  playS: number;
}

export function boutPlan(kind: BoutKind, yard: Yard): BoutPlan {
  const closing = kind.edge.closing;
  const first: DuskCap = { center: { ...yard.center }, radius: yard.radius };
  const closings = closing?.closings ?? [];
  const last = closings[closings.length - 1];
  const lightOutS = closing ? Math.max(closing.lightOutS, last ? last.holdTo : 0) : kind.playS;
  return {
    dusk: {
      // The last closing holds until the light goes out.
      phases: closings.map((c, i) =>
        i === closings.length - 1 ? { ...c, holdTo: lightOutS } : { ...c },
      ),
      first,
      edgeSpeed: closing?.edgeSpeed ?? 0,
      burnBefore: kind.edge.burn,
      lightOutS,
    },
    yard: first,
    playS: kind.playS,
  };
}

// The planet's map as a bout stands on it: no camp, no ring, no Warden's
// pit. Nothing else moves.
export function boutGameMap(map: GameMap): GameMap {
  return { ...map, camps: [], rings: [], wardenPits: [] };
}
