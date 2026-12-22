// How the bots play Hold the Points, for the report (thornfray_measure.ts),
// sampled once a second and fed every tick: how often a side stands all on
// one point, how long a bot stands idle on a point its side holds and nobody
// threatens, and what becomes of an attack on a held point.

import { dist } from '../src/sim/geo';
import { boutClaims, boutPrimitives } from '../src/sim/royale/bouts/goals';
import type { Sim } from '../src/sim/sim';

// A champion this near a point's heart is at it; an enemy this near
// threatens it; and a wait longer than this, in seconds, is idle.
const AT_M = 9;
const THREAT_M = 16;
const IDLE_S = 3;

export interface PointsRow {
  // Points taken, from nobody or from the other side.
  taken: number;
  // Attacks begun on a held point, those that failed, and the points lost
  // with one of the holder's side at them.
  attacks: number;
  repelled: number;
  lostDefended: number;
  // Bot-seconds idle, and the side-seconds with everyone standing on one
  // point, of those with three or more standing.
  idleS: number;
  allOnOneS: number;
  sideS: number;
}

export class PointsGauge {
  readonly row: PointsRow = {
    taken: 0,
    attacks: 0,
    repelled: 0,
    lostDefended: 0,
    idleS: 0,
    allOnOneS: 0,
    sideS: 0,
  };
  private held: (0 | 1 | null)[] = [];
  private attacked: boolean[] = [];
  private readonly waited = new Map<number, number>();

  constructor(private readonly unitIds: readonly number[]) {}

  private standing(sim: Sim) {
    return this.unitIds.map((id) => sim.units.get(id)!).filter((u) => !u.dead);
  }

  onTick(sim: Sim): void {
    const mode = sim.royaleMode!;
    const at = boutPrimitives(mode).map((p) => p.at);
    boutClaims(mode).forEach((c, i) => {
      const was = this.held[i] ?? null;
      if (c.held !== was) {
        this.row.taken++;
        const defended = this.standing(sim).some(
          (u) => u.team === was && dist(u.pos, at[i]!) <= AT_M,
        );
        if (was !== null && defended) this.row.lostDefended++;
        this.attacked[i] = false;
      } else if (c.held !== null && c.taking !== null && !this.attacked[i]) {
        this.row.attacks++;
        this.attacked[i] = true;
      } else if (this.attacked[i] && c.taking === null) {
        this.row.repelled++;
        this.attacked[i] = false;
      }
      this.held[i] = c.held;
    });
  }

  sample(sim: Sim): void {
    const mode = sim.royaleMode!;
    const points = boutPrimitives(mode).map((p) => p.at);
    if (points.length === 0) return;
    const claims = boutClaims(mode);
    const units = this.standing(sim);
    for (const side of [0, 1]) {
      const own = units.filter((u) => u.team === side);
      if (own.length < 3) continue;
      this.row.sideS++;
      if (points.some((p) => own.every((u) => dist(u.pos, p) <= AT_M))) this.row.allOnOneS++;
    }
    for (const u of units) {
      const idle = points.some(
        (p, i) =>
          claims[i]!.held === u.team &&
          claims[i]!.taking === null &&
          u.path.length === 0 &&
          dist(u.pos, p) <= AT_M &&
          !units.some((e) => e.team !== u.team && dist(e.pos, p) <= THREAT_M),
      );
      const s = idle ? (this.waited.get(u.id) ?? 0) + 1 : 0;
      this.waited.set(u.id, s);
      if (s > IDLE_S) this.row.idleS++;
    }
  }
}
