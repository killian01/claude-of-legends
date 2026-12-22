// Whom a champion out for the round watches (ADR 0035, a round of one
// life): the champion that took it down, and when that one falls, whoever
// took it down in turn; with nobody of that line standing (the Dusk took
// the last), the standing champion with the most health. Once followed, a
// champion is followed until it falls. The snapshot of the fallen seat is
// then what the followed champion's team sees (royale_snapshot.ts
// RoyaleSnapContext.watched), never more. A battle royale has none of it,
// and nobody who can still act: a seat still standing is never given
// another's sight, nor one whose own side stands.

import type { Unit } from '../src/sim/unit';
import type { RoyaleSim, RoyaleSimEvent } from './royale_sim';

// A champion whose sight a fallen seat is sent.
export interface Watched {
  unitId: number;
  team: number;
}

// Through whose eyes a snapshot is taken: the recipient's own champion's,
// or the one's it watches.
export const eyesOf = (viewer: Watched, ctx: { readonly watched?: Watched }): Watched =>
  ctx.watched ?? viewer;

type Field = Pick<RoyaleSim, 'units'> & {
  readonly royale: Pick<RoyaleSim['royale'], 'eliminated'>;
};

export class BoutWatch {
  // Who took each fallen champion down; none for the Dusk or a creature.
  private readonly takers = new Map<number, number>();
  // Whom each fallen champion follows now.
  private readonly followed = new Map<number, number>();

  // Once per tick, the tick's events.
  note(events: readonly RoyaleSimEvent[]): void {
    for (const e of events) {
      if (e.type === 'royale_out' && e.killerId !== 0) this.takers.set(e.unitId, e.killerId);
    }
  }

  // The champion this seat follows; null while its own is in the round, or
  // when nobody stands.
  of(sim: Field, unitId: number): Watched | null {
    if (!sim.royale.eliminated.includes(unitId)) return null;
    const own = sim.units.get(unitId);
    const standing: Unit[] = [];
    for (const u of sim.units.values()) if (u.kind === 'champion' && !u.dead) standing.push(u);
    if (!own || standing.some((u) => u.team === own.team)) return null;
    const next =
      this.lineFrom(this.followed.get(unitId) ?? unitId, standing) ?? healthiest(standing);
    if (!next) return null;
    this.followed.set(unitId, next.id);
    return { unitId: next.id, team: next.team };
  }

  // The first standing champion from this one up the line of takers.
  private lineFrom(unitId: number, standing: readonly Unit[]): Unit | null {
    const passed = new Set<number>();
    let id: number | undefined = unitId;
    while (id !== undefined && !passed.has(id)) {
      const at = id;
      const u = standing.find((s) => s.id === at);
      if (u) return u;
      passed.add(at);
      id = this.takers.get(at);
    }
    return null;
  }
}

// The most health, the lower unit id on a tie.
function healthiest(standing: readonly Unit[]): Unit | null {
  let best: Unit | null = null;
  for (const u of standing) {
    if (!best || u.hp > best.hp || (u.hp === best.hp && u.id < best.id)) best = u;
  }
  return best;
}
