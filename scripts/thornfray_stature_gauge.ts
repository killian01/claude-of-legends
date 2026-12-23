// What the takedowns of a round make of the champions (CONTEXT.md: Stature),
// for the report (thornfray_measure.ts), fed every tick: how strong they
// stand, how long one of them stands above the rest, and whether the round
// was won early: by whoever led at half of it, by the first two takedowns.
// The last two are read in a kind with no stature too, for a before and an
// after (--plain).

import type { Sim, SimEvent } from '../src/sim/sim';
import { TICK_RATE } from '../src/sim/types';

// A champion this many steps strong is powerful.
export const POWERFUL = 3;

export interface StatureRow {
  // Whoever won led at half of the round; null when nobody did.
  halfLed: boolean | null;
  // The first two takedowns were the winner's, its side's or its own; null
  // when two different ones had them.
  firstTwo: boolean | null;
  // Champion-seconds standing, the steps over them, and those of a powerful
  // one; the seconds sampled, the steps of the strongest standing over them,
  // and those one alone stood a step or more above every other.
  standS: number;
  stepS: number;
  powerS: number;
  sampledS: number;
  topS: number;
  aloneS: number;
  // The falls of powerful champions, and how long each had been one.
  powerFalls: number;
  powerLifeS: number;
}

export class StatureGauge {
  private readonly row: StatureRow = {
    halfLed: null,
    firstTwo: null,
    standS: 0,
    stepS: 0,
    powerS: 0,
    sampledS: 0,
    topS: 0,
    aloneS: 0,
    powerFalls: 0,
    powerLifeS: 0,
  };
  // Whoever led each second: a side, or a seat; null when level.
  private readonly led: (number | null)[] = [];
  private readonly takers: number[] = [];
  private readonly since = new Map<number, number>();

  constructor(private readonly unitIds: readonly number[]) {}

  // Whom a seat plays for: its side, or itself.
  private of(sim: Sim, seat: number): number {
    return sim.royale!.bout!.scores ? seat % 2 : seat;
  }

  onTick(sim: Sim, events: readonly SimEvent[]): void {
    const b = sim.royale!.bout!;
    for (const e of events) {
      if (e.type !== 'death') continue;
      const seat = this.unitIds.indexOf(e.killerId);
      if (seat >= 0 && e.killerId !== e.unitId) this.takers.push(this.of(sim, seat));
      const at = this.since.get(e.unitId);
      this.since.delete(e.unitId);
      if (at === undefined) continue;
      this.row.powerFalls++;
      this.row.powerLifeS += sim.time - at;
    }
    const standing = this.unitIds.map((id) => sim.units.get(id)!).filter((u) => !u.dead);
    for (const u of standing) {
      if (u.stature < POWERFUL) this.since.delete(u.id);
      else if (!this.since.has(u.id)) this.since.set(u.id, sim.time);
    }
    if (sim.tickCount % TICK_RATE !== 0) return;
    // In a round of one life nobody has scored while it plays: the most
    // takedowns lead.
    const counts = b.scores ?? (sim.royaleMode!.variant === 'one_life' ? b.takedowns : b.counts);
    const best = Math.max(...counts);
    const ahead = counts.flatMap((c, i) => (c === best ? [i] : []));
    this.led.push(ahead.length === 1 ? ahead[0]! : null);
    this.row.sampledS++;
    const steps = standing.map((u) => u.stature).sort((p, q) => q - p);
    this.row.standS += steps.length;
    this.row.stepS += steps.reduce((sum, n) => sum + n, 0);
    this.row.powerS += steps.filter((n) => n >= POWERFUL).length;
    this.row.topS += steps[0] ?? 0;
    if ((steps[0] ?? 0) >= (steps[1] ?? 0) + 1) this.row.aloneS++;
  }

  // Once the round is decided, `winner` the seat ranked first.
  close(sim: Sim, winner: number): StatureRow {
    const won = this.of(sim, winner);
    const half = this.led[Math.floor(this.led.length / 2)] ?? null;
    const [one, two] = this.takers;
    return {
      ...this.row,
      halfLed: half === null ? null : half === won,
      firstTwo: one === undefined || one !== two ? null : one === won,
    };
  }
}
