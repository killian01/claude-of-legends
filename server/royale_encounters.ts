// Solo Respawn, per continuous connection. The report converts ticks to
// seconds since taking the seat. No invitation or peer ids leave the match.
import { TICK_RATE } from '../src/sim/types';
import type { RoyaleSimEvent } from './royale_sim';

export interface HumanMoments {
  joinedByLink?: true;
  linkOrigin?: 'before' | 'live' | 'rematch';
  linkDuel?: 'admitted' | 'offered' | 'paired' | 'contact' | 'exchange';
  peerTick: number | null;
  contactTick: number | null;
  exchangeTick: number | null;
}

const REPLY_TICKS = 5 * TICK_RATE;

interface Seat {
  moments: HumanMoments;
  // The last two distinct ticks of damage dealt to each connected opponent.
  dealt: Map<number, { latest: number; previous: number | null }>;
}

export class RoyaleEncounters {
  // Unit ids belong to this live match. A stand-in has no entry.
  private readonly seats = new Map<number, Seat>();

  join(unitId: number, tick: number): HumanMoments {
    const moments = {
      peerTick: this.seats.size ? tick : null,
      contactTick: null,
      exchangeTick: null,
    };
    for (const other of this.seats.values()) other.moments.peerTick ??= tick;
    this.seats.set(unitId, { moments, dealt: new Map() });
    return moments;
  }

  leave(unitId: number): void {
    this.seats.delete(unitId);
    for (const other of this.seats.values()) other.dealt.delete(unitId);
  }

  // Attribute damage at impact, including projectiles fired before a seat
  // changed hands. An exchange counts for both seats and can follow any hit.
  note(events: readonly RoyaleSimEvent[], tick: number): void {
    if (this.seats.size < 2) return;
    for (const e of events) {
      if (e.type !== 'damage' || !(e.amount > 0) || e.sourceId === e.targetId) continue;
      const from = this.seats.get(e.sourceId);
      const to = this.seats.get(e.targetId);
      if (!from || !to) continue;
      from.moments.contactTick ??= tick;
      to.moments.contactTick ??= tick;
      if (from.moments.exchangeTick !== null && to.moments.exchangeTick !== null) continue;

      const hit = from.dealt.get(e.targetId);
      if (!hit) from.dealt.set(e.targetId, { latest: tick, previous: null });
      else if (hit.latest !== tick) {
        hit.previous = hit.latest;
        hit.latest = tick;
      }

      // Simultaneous hits cannot answer one another. A second hit this
      // tick must also leave an earlier one answerable, in either event order.
      const reverse = to.dealt.get(e.sourceId);
      if (!reverse) continue;
      const before = reverse.latest === tick ? reverse.previous : reverse.latest;
      if (before === null || tick - before > REPLY_TICKS) continue;
      from.moments.exchangeTick ??= tick;
      to.moments.exchangeTick ??= tick;
    }
  }
}
