// Follow one connection from its first fall until it has had five seconds
// back on its feet. A rounded duration cannot say whether it came back.
import { BURR_S } from '../src/sim/royale/burr';
import { DT, TICK_RATE } from '../src/sim/types';
import type { RoyaleSim, RoyaleSimEvent } from './royale_sim';

export interface ReturnReport {
  // A point accepted during this wait, including a manual globe pick.
  picked: boolean;
  window: 'waiting' | 'short' | 'fell' | 'full';
  order: boolean;
  hit: boolean;
  rival: boolean;
  cache: boolean;
}

export class FirstReturn {
  private readonly counts: ReturnReport = {
    picked: false,
    window: 'waiting',
    order: false,
    hit: false,
    rival: false,
    cache: false,
  };
  private end = 0;
  private readonly rival: number | null;

  constructor(sim: RoyaleSim, self: number) {
    // A monster or the Dusk may leave an older mark in place.
    const b = sim.royale.burrs.get(self);
    this.rival = b && Math.abs(b.until - BURR_S - sim.time) <= DT + 1e-6 ? b.carrierId : null;
  }

  pick(): void {
    if (this.counts.window === 'waiting') this.counts.picked = true;
  }

  order(): void {
    if (this.counts.window === 'short') this.counts.order = true;
  }

  step(sim: RoyaleSim, self: number, dead: boolean, events: readonly RoyaleSimEvent[]): void {
    const c = this.counts;
    if (c.window === 'waiting') {
      if (dead) return;
      this.end = sim.tickCount + 5 * TICK_RATE;
      c.window = 'short';
      // Events already in flight on the return tick need no new action.
      return;
    }
    if (c.window !== 'short') return;
    if (sim.tickCount <= this.end) {
      for (const e of events) {
        if (e.type === 'royale_cache' && e.unitId === self) c.cache = true;
        if (e.type !== 'damage' || e.sourceId !== self || e.targetId === self || !(e.amount > 0))
          continue;
        if (sim.units.get(e.targetId)?.kind !== 'champion') continue;
        c.hit = true;
        // A takedown can spend the mark on this same tick. A new occupant
        // of the other seat clears the mark without settling it.
        if (
          e.targetId === this.rival &&
          (sim.royale.burrs.get(self)?.carrierId === this.rival ||
            events.some(
              (n) =>
                n.type === 'contact' &&
                n.unitId === self &&
                n.cue === 'revenge' &&
                n.targetId === this.rival,
            ))
        ) {
          c.rival = true;
        }
      }
      if (dead) c.window = 'fell';
    }
    if (!dead && sim.tickCount >= this.end) c.window = 'full';
  }

  report(): ReturnReport {
    return { ...this.counts };
  }
}
