// How often one connection gets its snapshots. The server builds one a
// tick (20 a second, about 21 KB a second in a battle royale) for every
// seat, and a link slower than that, or a page too busy to read them,
// cannot keep up: what it cannot take waits in the socket's buffers, and
// every snapshot after it waits behind the queue. The queue only grows, so
// the seat plays further and further in the past (tens of seconds), its
// orders answered by a world it sees long after.
//
// A connection is behind when the server's round-trip probe has waited
// over BEHIND_MS for its echo, an echo returned that late, or the socket
// holds over BUFFERED_LIMIT bytes not yet sent. While behind it gets one
// snapshot in BEHIND_EVERY, a fifth of the stream, so the queue drains and
// what it sees is close to now; the ticks it skips are not lost, their
// events (a death, a cast, a cache opened) ride the next snapshot it gets.
// It is back to every tick once an echo comes back with the buffer drained
// under CLEAR_MS, or within CLEAR_MARGIN_MS of the quickest of its last
// QUICKEST_OF echoes (a far link whose every trip takes over a second has
// drained its queue once it is back near its own quickest), never past
// BEHIND_MS less CLEAR_MARGIN_MS, so a link near BEHIND_MS does not flip
// every probe. The first snapshot of a match (a join, a rejoin, the next
// bout) and its last always go, and a new match starts its five afresh.
//
// A connection that is behind is asked again every CATCH_UP_PROBE_MS, when
// no probe is waiting for its echo (wantsProbe): its way back to every
// tick is an echo, and the seat's own probes are several seconds apart,
// so a page that froze for a moment would otherwise sit on a fifth of the
// stream for seconds after it was back.
//
// Only the server's sending changes: the snapshot itself, and what the
// sim decides, are the same for every connection. The clock, the buffer
// and the probe are handed in, so a test drives them.

export const BEHIND_MS = 2000;
export const CLEAR_MS = 1000;
export const CLEAR_MARGIN_MS = 500;
// How many recent echoes a link's quickest is read over.
export const QUICKEST_OF = 12;
export const BUFFERED_LIMIT = 64 * 1024;
export const BEHIND_EVERY = 5;
// How often a connection that is behind is probed again.
export const CATCH_UP_PROBE_MS = 1000;
// The most events held for one connection: far more than five ticks make.
export const HELD_EVENTS_MAX = 2000;

export interface PaceSources {
  // A clock that never steps back, ms.
  now(): number;
  // Bytes the socket holds not yet sent.
  buffered(): number;
  // When the oldest probe still waiting for its echo went out, or null.
  oldestProbe(): number | null;
}

export class SnapPace {
  private behind = false;
  private skipped = 0;
  private held: unknown[] = [];
  // The match the held events are from: another match's are never carried.
  private heldFor: object | null = null;
  // The connection's last QUICKEST_OF echoes, ms.
  private recent: number[] = [];

  constructor(private readonly sources: PaceSources) {}

  get isBehind(): boolean {
    return this.behind;
  }

  // Whether to probe the connection now, between its regular probes: it
  // is behind, and nothing is on its way that could say it is back.
  get wantsProbe(): boolean {
    return this.behind && this.sources.oldestProbe() === null;
  }

  // The round trip of a probe just echoed, ms.
  echoed(rttMs: number): void {
    this.recent.push(rttMs);
    if (this.recent.length > QUICKEST_OF) this.recent.shift();
    const quickest = Math.min(...this.recent);
    if (rttMs > BEHIND_MS) this.behind = true;
    else if (
      (rttMs < CLEAR_MS ||
        (rttMs <= quickest + CLEAR_MARGIN_MS && rttMs <= BEHIND_MS - CLEAR_MARGIN_MS)) &&
      this.sources.buffered() <= BUFFERED_LIMIT
    ) {
      this.behind = false;
    }
  }

  // This tick's snapshot of `match` for the connection: the events to build
  // it with (those held from the ticks skipped, then this tick's), or null
  // to skip it, its events held. `last`: the match's last snapshot, which
  // always goes.
  take<E>(match: object, events: readonly E[], last = false): readonly E[] | null {
    let first = false;
    if (this.heldFor !== match) {
      this.held = [];
      this.heldFor = match;
      first = true;
    }
    const oldest = this.sources.oldestProbe();
    if (
      this.sources.buffered() > BUFFERED_LIMIT ||
      (oldest !== null && this.sources.now() - oldest > BEHIND_MS)
    ) {
      this.behind = true;
    }
    if (this.behind && !last && !first && this.skipped < BEHIND_EVERY - 1) {
      this.skipped += 1;
      for (const e of events) this.held.push(e);
      if (this.held.length > HELD_EVENTS_MAX) {
        this.held.splice(0, this.held.length - HELD_EVENTS_MAX);
      }
      return null;
    }
    this.skipped = 0;
    if (this.held.length === 0) return events;
    const out = [...(this.held as E[]), ...events];
    this.held = [];
    return out;
  }
}

// The events for a snapshot when the connection may have no pace of its
// own (a test's, a bot's): every tick, this tick's events.
export function pacedEvents<E>(
  pace: SnapPace | undefined,
  match: object,
  events: readonly E[],
  last = false,
): readonly E[] | null {
  return pace ? pace.take(match, events, last) : events;
}
