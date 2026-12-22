// How The Hunt plays, for the report (thornfray_measure.ts), fed every tick:
// the hunters of a round, how long each hunts, how many it catches, how long
// before anyone strikes it, how much of the time a crowd stands on it, which
// seats had the role, and what each seat's points were made of.

import { dist } from '../src/sim/geo';
import { hunterStale, hunterTurn } from '../src/sim/royale/bouts/hunter';
import type { Sim, SimEvent } from '../src/sim/sim';
import { DT } from '../src/sim/types';

// This many of the hunted this near the hunter are a crowd.
export const CROWD = 5;
export const CROWD_M = 10;
// A turn that starts this long without a blow on the hunter is a chase.
export const CHASE_S = 8;

export interface HuntTurn {
  // Seconds it hunted, how many it caught, and when it was first struck,
  // seconds from its start (null never).
  lengthS: number;
  caught: number;
  struckS: number | null;
  // Cut short by the round's end.
  cut: boolean;
}

export interface HuntRow {
  turns: HuntTurn[];
  seats: number;
  // The hunters that had caught nobody for too long.
  stale: number;
  // Seconds hunted, and those with a crowd on the hunter.
  huntS: number;
  crowdS: number;
  // By seat, the champions it caught as the hunter and the hunters it
  // brought down: the rest of its count is for having helped.
  caught: number[];
  felled: number[];
}

export class HuntGauge {
  readonly row: HuntRow;
  private readonly held = new Set<number>();
  private now: (HuntTurn & { seat: number; at: number }) | null = null;
  private weak = false;

  constructor(private readonly unitIds: readonly number[]) {
    const none = (): number[] => unitIds.map(() => 0);
    this.row = {
      turns: [],
      seats: 0,
      stale: 0,
      huntS: 0,
      crowdS: 0,
      caught: none(),
      felled: none(),
    };
  }

  onTick(sim: Sim, events: readonly SimEvent[]): void {
    const b = sim.royale!.bout;
    if (this.now) this.follow(sim, events, this.now);
    const turn = hunterTurn(b);
    const hunts = turn?.hunting ? turn : null;
    if (this.now && (hunts?.at !== this.now.at || b!.ranking)) this.close(b!.ranking !== null);
    if (hunts && !this.now && !b!.ranking) {
      const start = { lengthS: 0, caught: 0, struckS: null, cut: false };
      this.now = { ...start, seat: hunts.seat, at: hunts.at };
      this.held.add(hunts.seat);
      this.row.seats = this.held.size;
      this.weak = false;
    }
  }

  private follow(sim: Sim, events: readonly SimEvent[], now: HuntTurn & { seat: number }): void {
    const id = this.unitIds[now.seat]!;
    for (const e of events) {
      if (e.type === 'damage' && e.targetId === id && this.unitIds.includes(e.sourceId)) {
        if (e.sourceId !== id) now.struckS ??= now.lengthS;
      }
      if (e.type !== 'death') continue;
      const by = this.unitIds.indexOf(e.killerId);
      if (e.unitId === id && by >= 0) this.row.felled[by]! += 1;
      else if (e.killerId === id) {
        now.caught++;
        this.row.caught[now.seat]! += 1;
      }
    }
    now.lengthS += DT;
    this.row.huntS += DT;
    const hunter = sim.units.get(id)!;
    const on = this.unitIds.filter((o) => {
      const u = sim.units.get(o)!;
      return o !== id && !u.dead && dist(u.pos, hunter.pos) <= CROWD_M;
    });
    if (on.length >= CROWD) this.row.crowdS += DT;
    if (!this.weak && hunterStale(sim.royaleMode!, sim.time)) {
      this.weak = true;
      this.row.stale++;
    }
  }

  private close(cut: boolean): void {
    const { lengthS, caught, struckS } = this.now!;
    this.row.turns.push({ lengthS, caught, struckS, cut });
    this.now = null;
  }
}
