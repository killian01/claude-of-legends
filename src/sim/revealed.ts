// The kinds of body every team sees wherever they stand, fog or not
// (Sim.isVisible): the structures, like the genre, and the Warden and a
// ring's creature, whose rise and fall both teams watch. The creatures sat
// in the fog like camps for a while (the forest round, ADR 0023); the
// Pyrefang's rise was then a show nobody could see, so they stand revealed
// again. Camps stay in the fog. The renderer reads the same list to know
// which bodies it draws standing inside the fog (render/body_dress.ts).

import type { UnitKind } from './unit';

export const REVEALED_KINDS: readonly UnitKind[] = [
  'tower',
  'sanctum',
  'warden',
  'creature',
  'gate',
];

export function revealedInFog(kind: UnitKind): boolean {
  return REVEALED_KINDS.includes(kind);
}
