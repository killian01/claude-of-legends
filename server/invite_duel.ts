import { TICK_RATE } from '../src/sim/types';
import type { RoyalePlayer } from './royale_match';
import type { RoyaleSimEvent } from './royale_sim';

// Lives only for this invitation. Reusing the same unit after a reconnect
// must never restore a consent. Only the guest records the highest stage.
export class InviteDuel {
  phase?: number;
  // A closing and its following hold can have the same phase number.
  offeredUntil = Infinity;
  private hostHit = -Infinity;
  private guestHit = -Infinity;

  constructor(
    readonly host: RoyalePlayer,
    readonly guest: RoyalePlayer,
    readonly ticket: number,
    readonly expires: number,
    readonly retryPhase?: number,
  ) {}

  get canRetry(): boolean {
    return (
      this.retryPhase === undefined && this.hostHit === -Infinity && this.guestHit === -Infinity
    );
  }

  other(p: RoyalePlayer): RoyalePlayer {
    return p === this.host ? this.guest : this.host;
  }

  offer(phase: number, phaseEndsAt: number): void {
    this.phase = phase;
    this.offeredUntil = phaseEndsAt;
    const human = this.guest.stats.human;
    if (human && this.retryPhase === undefined) human.linkDuel = 'offered';
  }

  pair(): void {
    const human = this.guest.stats.human;
    if (human) human.linkDuel = 'paired';
  }

  // One batch per live tick. Look at both directions before updating either
  // clock, so simultaneous hits cannot answer one another or mask a reply.
  note(events: readonly RoyaleSimEvent[], tick: number): void {
    const human = this.guest.stats.human;
    if (human?.linkDuel === 'exchange') return;
    let host = false;
    let guest = false;
    for (const e of events) {
      if (e.type !== 'damage' || !(e.amount > 0)) continue;
      if (e.sourceId === this.host.unitId && e.targetId === this.guest.unitId) host = true;
      if (e.sourceId === this.guest.unitId && e.targetId === this.host.unitId) guest = true;
    }
    if (!host && !guest) return;
    const answers = (last: number) => last < tick && tick - last <= 5 * TICK_RATE;
    if (human)
      human.linkDuel =
        (host && answers(this.guestHit)) || (guest && answers(this.hostHit))
          ? 'exchange'
          : 'contact';
    if (host) this.hostHit = tick;
    if (guest) this.guestHit = tick;
  }
}
