// How far the frame is between the world's last two states. Offline and
// on a quick connection those are one tick apart (50 ms), but a connection
// the server paces down (server/snap_pace.ts) gets a snapshot every few
// ticks: eased over one tick, every unit then slid in 50 ms and stood still
// for the rest of the gap. The ease runs over the match time between the
// two states instead (one tick at least), and the speed a body walks at is
// read over the same gap. A gap past MAX_EASE_MS (a stall, a replay's seek)
// is not crept through: the newer state shows as it lands. The clock is
// handed in, so a test drives it.

import { DT } from '../sim/types';

export const TICK_MS = DT * 1000;
// The longest gap eased over: six ticks, past one paced snapshot's five.
export const MAX_EASE_MS = 6 * TICK_MS;

export class TickEase {
  private lastTime: number | null = null;
  private lastAt = 0;
  private gapMs = TICK_MS;

  // A new state of the world, for match time `time` (s), shown at `now` (ms).
  tick(time: number, now: number): void {
    // Whole ticks apart (match time is a sum of ticks, read with rounding).
    const ticks =
      this.lastTime === null ? 0 : Math.round(((time - this.lastTime) * 1000) / TICK_MS);
    // A clock that went back or stood is a new match or a repeat: one tick.
    this.gapMs = ticks > 1 ? ticks * TICK_MS : TICK_MS;
    this.lastTime = time;
    this.lastAt = now;
  }

  // The match time between the last two states, s (one tick at least).
  get gapS(): number {
    return this.gapMs / 1000;
  }

  // The progress from the older state to the newer at `now`, in [0, 1];
  // 1 at once over a gap too long to ease.
  alpha(now: number): number {
    if (this.gapMs > MAX_EASE_MS) return 1;
    return Math.max(0, Math.min(1, (now - this.lastAt) / this.gapMs));
  }
}
