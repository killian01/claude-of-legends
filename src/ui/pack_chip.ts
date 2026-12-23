// The count of a summoner's own dead, a chip in the status row
// (docs/design/sabran.md, "On a phone"): the person sees the crowd grow
// without looking for it. Pure, like the other chips (chip_text.ts).

import type { Unit } from '../sim/unit';
import type { ChipFace } from './chip_text';

export function packChip(units: Iterable<Readonly<Unit>>, selfId: number): ChipFace | null {
  let standing = 0;
  let big = 0;
  for (const u of units) {
    if (u.kind !== 'wight' || u.ownerId !== selfId || u.dead) continue;
    standing++;
    if (u.mourner) big++;
  }
  if (standing === 0) return null;
  return {
    glyph: 'Army',
    sub: big > 0 ? `${standing}, ${big} big` : `${standing}`,
    tip:
      big > 0
        ? `Your dead: ${standing} standing, ${big} of them Mourners`
        : `Your dead: ${standing} standing`,
  };
}
