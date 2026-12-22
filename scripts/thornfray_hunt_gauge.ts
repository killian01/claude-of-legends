// How the role moves in The Hunt, for the report (thornfray_measure.ts), fed
// every tick: how many times a hunter is made in a round, how long each
// keeps the role, how many different seats had it, and how many of them it
// burned out of it.

import { hunterStale, hunterTurn } from '../src/sim/royale/bouts/hunter';
import type { Sim } from '../src/sim/sim';

export interface HuntRow {
  // Seconds each hunter kept the role, the one the round's end cut short
  // left out.
  turns: number[];
  hunters: number;
  seats: number;
  // The hunters that had caught nobody for too long.
  stale: number;
}

export class HuntGauge {
  private readonly turns: number[] = [];
  private readonly held = new Set<number>();
  private hunters = 0;
  private stale = 0;
  private since: number | null = null;
  private seat = -1;
  private weak = false;

  onTick(sim: Sim): void {
    const turn = hunterTurn(sim.royale!.bout);
    const now = turn?.hunting ? turn : null;
    const same = now !== null && now.seat === this.seat && now.at === this.since;
    if (!same && this.since !== null) {
      this.turns.push(sim.time - this.since);
      this.since = null;
    }
    if (now && !same) {
      this.hunters++;
      this.held.add(now.seat);
      this.since = now.at;
      this.seat = now.seat;
      this.weak = false;
    }
    if (now && !this.weak && hunterStale(sim.royaleMode!, sim.time)) {
      this.weak = true;
      this.stale++;
    }
  }

  get row(): HuntRow {
    return { turns: this.turns, hunters: this.hunters, seats: this.held.size, stale: this.stale };
  }
}
