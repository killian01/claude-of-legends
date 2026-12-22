// The Hunt's first hunter is named some seconds before it hunts (net/
// fray_wire.ts: the one goal is a 'target' until then), and the server moves
// it to the hunter's side only as it starts. On the page it is on that side
// from the moment it is named: the screen already says who hunts whom, and
// the seven would read as friends of the one about to hunt them. The mirror
// world's own copy only (net/client_world.ts); the server goes by its own.
// Pure.

import { HUNTED_TEAM, HUNTER_TEAM } from '../sim/royale/bouts/hunter';
import type { Unit } from '../sim/unit';
import type { FraySnap } from './fray_wire';

// The champion that holds the hunter's marker, and whether it hunts yet.
export function markedHunter(
  tf: Pick<FraySnap, 'hu' | 'g'> | null | undefined,
): { unitId: number; hunting: boolean } | null {
  const g = tf?.hu ? tf.g?.[0] : undefined;
  if (!g || g[5] === null) return null;
  return { unitId: g[5], hunting: g[0] === 'carrier' };
}

export class NamedHunter {
  private named: number | null = null;

  // After each snapshot's units and bolts are in.
  step(
    tf: Pick<FraySnap, 'hu' | 'g'> | null | undefined,
    units: ReadonlyMap<number, Unit>,
    bolts: Iterable<{ sourceId: number; team: number }>,
  ): void {
    const mark = markedHunter(tf);
    const next = mark && !mark.hunting ? mark.unitId : null;
    // Named and never made: another took its place before it hunted.
    if (this.named !== null && this.named !== next && this.named !== mark?.unitId) {
      const was = units.get(this.named);
      if (was) was.team = HUNTED_TEAM;
    }
    this.named = next;
    const unit = next !== null ? units.get(next) : undefined;
    if (!unit) return;
    unit.team = HUNTER_TEAM;
    for (const b of bolts) if (b.sourceId === next) b.team = HUNTER_TEAM;
  }
}
