// How The Hunt plays, for the report (thornfray_measure.ts), fed every tick:
// the hunters of a round, how long each hunts, how many it catches, how long
// before anyone strikes it and before it catches one, how much of the time a
// crowd stands on it, which seats had the role, and what each seat's points
// were made of; and what no bot should do: stand idle while a champion
// hunts, end a round with no blow dealt, or stand in the dark.

import { copy, dist, type Vec3 } from '../src/sim/geo';
import { hunterStale, hunterTurn } from '../src/sim/royale/bouts/hunter';
import { insideCap } from '../src/sim/royale/dusk';
import type { Sim, SimEvent } from '../src/sim/sim';
import { DT, type Vec2 } from '../src/sim/types';

// This many of the hunted this near the hunter are a crowd.
export const CROWD = 5;
export const CROWD_M = 10;
// A turn that starts this long without a blow on the hunter is a chase.
export const CHASE_S = 8;
// A first catch this soon is a strong start.
export const SOON_S = 10;
// While a champion hunts, this long within IDLE_M of one spot, neither
// striking nor struck, is standing idle.
export const IDLE_S = 12;
export const IDLE_M = 3;

export interface HuntTurn {
  // Seconds it hunted, how many it caught, and when it was first struck,
  // seconds from its start (null never).
  lengthS: number;
  caught: number;
  struckS: number | null;
  // When it first caught one, seconds from its start (null never).
  firstS: number | null;
  // It fell to the dark, whoever is paid for it.
  burned: boolean;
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
  // The bots that stood idle, with the seconds they did; those that dealt no
  // blow; and the bots' standing seconds, in all and out of the light.
  idle: { seat: number; at: number; lastedS: number }[];
  mute: number;
  botS: number;
  darkS: number;
}

// Where a bot has stood since when, neither striking nor struck.
interface Rest {
  pos: Vec2;
  since: number;
}

export class HuntGauge {
  readonly row: HuntRow;
  private readonly held = new Set<number>();
  private now: (HuntTurn & { seat: number; at: number }) | null = null;
  private weak = false;
  private readonly rests = new Map<number, Rest>();
  private readonly dealt = new Set<number>();

  constructor(
    private readonly unitIds: readonly number[],
    private readonly bots: readonly number[] = unitIds,
  ) {
    const none = (): number[] => unitIds.map(() => 0);
    this.row = {
      turns: [],
      seats: 0,
      stale: 0,
      huntS: 0,
      crowdS: 0,
      caught: none(),
      felled: none(),
      idle: [],
      mute: bots.length,
      botS: 0,
      darkS: 0,
    };
  }

  onTick(sim: Sim, events: readonly SimEvent[]): void {
    const b = sim.royale!.bout;
    if (!b!.ranking || this.now) this.watch(sim, events, this.now !== null);
    if (this.now) this.follow(sim, events, this.now);
    const turn = hunterTurn(b);
    const hunts = turn?.hunting ? turn : null;
    if (this.now && (hunts?.at !== this.now.at || b!.ranking)) this.close(b!.ranking !== null);
    if (hunts && !this.now && !b!.ranking) {
      const start = {
        lengthS: 0,
        caught: 0,
        struckS: null,
        firstS: null,
        burned: false,
        cut: false,
      };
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
      // The dark's blow has nobody behind it, nor has a stale hunter's burn:
      // told apart by where it stands.
      if (e.type === 'damage' && e.targetId === id && e.sourceId === 0) {
        const u = sim.units.get(id)!;
        if (u.dead && !insideCap(sim.royale!.dusk.now, u.pos as Vec3)) now.burned = true;
      }
      if (e.type !== 'death') continue;
      const by = this.unitIds.indexOf(e.killerId);
      if (e.unitId === id && by >= 0) this.row.felled[by]! += 1;
      else if (e.killerId === id && this.unitIds.includes(e.unitId)) {
        now.caught++;
        now.firstS ??= now.lengthS;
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
    const { seat: _seat, at: _at, ...turn } = this.now!;
    this.row.turns.push({ ...turn, cut });
    this.now = null;
  }

  // What no bot should do, over every bot standing.
  private watch(sim: Sim, events: readonly SimEvent[], hunted: boolean): void {
    const busy = new Set<number>();
    for (const e of events) {
      if (e.type !== 'damage') continue;
      busy.add(e.targetId);
      if (e.sourceId !== e.targetId) busy.add(e.sourceId);
      if (e.sourceId !== e.targetId && this.bots.includes(e.sourceId)) this.dealt.add(e.sourceId);
    }
    this.row.mute = this.bots.length - this.dealt.size;
    for (const id of this.bots) {
      const u = sim.units.get(id)!;
      const rest = this.rests.get(id);
      if (rest && (u.dead || !hunted || busy.has(id) || dist(rest.pos, u.pos) > IDLE_M)) {
        const lastedS = sim.time - rest.since;
        if (lastedS >= IDLE_S) {
          const seat = this.unitIds.indexOf(id);
          this.row.idle.push({ seat, at: rest.since - sim.royale!.dropEndsAt, lastedS });
        }
        this.rests.delete(id);
      }
      if (u.dead) continue;
      this.row.botS += DT;
      if (!insideCap(sim.royale!.dusk.now, u.pos as Vec3)) this.row.darkS += DT;
      if (hunted && !this.rests.has(id)) {
        this.rests.set(id, { pos: copy(u.pos), since: sim.time });
      }
    }
  }
}
