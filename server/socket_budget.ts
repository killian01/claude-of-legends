// What one socket may send, and how long its round trip took: two small
// clocks the connection handler in server/main.ts keeps per socket. Pure
// over the times they are handed, so the tests drive them message by
// message.
//
// The message budget is a bucket of tokens rather than a count per second
// that starts over: a connection that stalls (a phone's network holding
// its packets for seconds) delivers everything the page sent meanwhile in
// one burst, and a count per second kept the oldest of those orders and
// dropped the newest, so the champion walked to where the thumb pointed
// seconds ago. The bucket holds two seconds of the rate, so such a burst
// reaches the match whole, where the sim's own rules (the decision budget,
// cooldowns) weigh each order as they weigh any, while a socket that keeps
// sending faster than the rate is still held to it. Two seconds is what
// the count per second let through at once across its window's edge, so
// a burst costs the server no more than it could before.
//
// The probe clock times the server's round-trip probe (server/main.ts)
// from its sending to its echo. It keeps the probes still unanswered, so
// an echo that comes back after the next probe went out is still timed:
// a stall longer than the probe's interval is counted at its full length,
// where only the latest probe used to count and a long stall read as no
// round trip at all.

export const MSG_RATE_PER_SEC = 60;
// Two seconds of the rate: a stall's burst at a steady few orders a second
// fits many times over.
export const MSG_BURST = 120;

export class MessageBudget {
  private tokens: number;
  private at: number | null = null;
  // Messages let through and messages refused over the socket's life.
  taken = 0;
  dropped = 0;

  constructor(
    private readonly ratePerSec: number = MSG_RATE_PER_SEC,
    private readonly burst: number = MSG_BURST,
  ) {
    this.tokens = burst;
  }

  // Whether a message arriving at `nowMs` may be handled; a clock that
  // never steps back (performance.now), or none is refilled until it
  // catches up.
  take(nowMs: number): boolean {
    if (this.at !== null && nowMs > this.at) {
      this.tokens = Math.min(
        this.burst,
        this.tokens + ((nowMs - this.at) * this.ratePerSec) / 1000,
      );
    }
    if (this.at === null || nowMs > this.at) this.at = nowMs;
    if (this.tokens >= 1) {
      this.tokens -= 1;
      this.taken += 1;
      return true;
    }
    this.dropped += 1;
    return false;
  }
}

// How many probes may wait for their echo: a minute of stall at one every
// five seconds, the longest counted at its full length.
export const PROBES_KEPT = 12;

export class ProbeClock {
  private n = 0;
  // The probes unanswered, oldest first.
  private readonly waiting: { n: number; at: number; extra: boolean }[] = [];
  private extraEcho = false;

  constructor(private readonly kept: number = PROBES_KEPT) {}

  // The number of the next probe, sent at `nowMs`. `extra`: a probe sent
  // between the regular ones (server/snap_pace.ts wantsProbe), which the
  // seat's round-trip figures leave out: they would count a bad moment
  // five times over.
  send(nowMs: number, extra = false): number {
    this.n += 1;
    this.waiting.push({ n: this.n, at: nowMs, extra });
    if (this.waiting.length > this.kept) this.waiting.shift();
    return this.n;
  }

  // When the oldest probe still waiting for its echo went out, or null with
  // none waiting.
  oldestSentAt(): number | null {
    return this.waiting[0]?.at ?? null;
  }

  // The round trip of the probe `n` echoed at `nowMs`, or null for an echo
  // of no probe still waiting (answered already, too old, or made up). A
  // socket delivers in order, so the probes sent before this one and still
  // unanswered never will be: they stop waiting.
  answered(n: unknown, nowMs: number): number | null {
    if (typeof n !== 'number') return null;
    const i = this.waiting.findIndex((p) => p.n === n);
    if (i < 0) return null;
    const p = this.waiting[i]!;
    this.waiting.splice(0, i + 1);
    this.extraEcho = p.extra;
    return nowMs - p.at;
  }

  // Whether the probe last answered was an extra one.
  get lastWasExtra(): boolean {
    return this.extraEcho;
  }
}
