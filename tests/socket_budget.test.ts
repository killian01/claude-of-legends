// The per-socket budget and the round-trip probe's clock
// (server/socket_budget.ts), and their wiring in server/main.ts.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  MessageBudget,
  MSG_BURST,
  MSG_RATE_PER_SEC,
  PROBES_KEPT,
  ProbeClock,
} from '../server/socket_budget';

// The old rule, a count per second that starts over, kept here to show
// what it did to a stall's burst.
function perSecondWindow(cap: number) {
  let start = 0;
  let count = 0;
  return (now: number): boolean => {
    if (now - start > 1000) {
      start = now;
      count = 0;
    }
    return ++count <= cap;
  };
}

describe('MessageBudget', () => {
  it("lets a stall's whole burst through, its newest orders included", () => {
    // Six orders a second for eight seconds, held by the network and
    // delivered in one go: the last one is where the thumb points now.
    const b = new MessageBudget();
    const old = perSecondWindow(MSG_RATE_PER_SEC);
    for (let t = 0; t < 2000; t += 100) {
      expect(b.take(t)).toBe(true);
      old(t);
    }
    const burst = 6 * 8;
    const got: boolean[] = [];
    const oldGot: boolean[] = [];
    for (let i = 0; i < burst + 30; i++) {
      got.push(b.take(10_000));
      oldGot.push(old(10_000));
    }
    expect(got.every(Boolean)).toBe(true);
    // The old window kept the oldest sixty and refused the newest.
    expect(oldGot.at(-1)).toBe(false);
    expect(b.dropped).toBe(0);
  });

  it('holds a socket that keeps sending faster than the rate to the rate', () => {
    const b = new MessageBudget();
    // 200 messages a second for ten seconds.
    let taken = 0;
    for (let i = 0; i < 2000; i++) if (b.take(i * 5)) taken += 1;
    const tenSeconds = MSG_RATE_PER_SEC * 10;
    expect(taken).toBeGreaterThanOrEqual(tenSeconds);
    expect(taken).toBeLessThanOrEqual(tenSeconds + MSG_BURST);
    expect(b.dropped).toBe(2000 - taken);
  });

  it('refills at the rate and never above the burst', () => {
    const b = new MessageBudget(10, 5);
    for (let i = 0; i < 5; i++) expect(b.take(0)).toBe(true);
    expect(b.take(0)).toBe(false);
    // A tenth of a second at ten a second is one more.
    expect(b.take(100)).toBe(true);
    expect(b.take(100)).toBe(false);
    // A long quiet fills it to the burst, not past it.
    let n = 0;
    while (b.take(60_000)) n += 1;
    expect(n).toBe(5);
  });

  it('is not refilled by a clock that steps back', () => {
    const b = new MessageBudget(10, 2);
    expect(b.take(1000)).toBe(true);
    expect(b.take(1000)).toBe(true);
    expect(b.take(500)).toBe(false);
    expect(b.take(1000)).toBe(false);
    expect(b.take(1100)).toBe(true);
  });
});

describe('ProbeClock', () => {
  it('says whether the probe last answered was an extra one', () => {
    const c = new ProbeClock();
    const regular = c.send(0);
    const extra = c.send(100, true);
    expect(c.answered(regular, 50)).toBe(50);
    expect(c.lastWasExtra).toBe(false);
    expect(c.answered(extra, 400)).toBe(300);
    expect(c.lastWasExtra).toBe(true);
    // An echo of nothing leaves it as it was.
    expect(c.answered(99, 500)).toBeNull();
    expect(c.lastWasExtra).toBe(true);
  });

  it('times an echo that comes back after the next probe went out', () => {
    // A twelve second stall over three probes, every echo in one burst.
    const c = new ProbeClock();
    const a = c.send(0);
    const b = c.send(5000);
    const d = c.send(10_000);
    expect(c.answered(a, 12_000)).toBe(12_000);
    expect(c.answered(b, 12_000)).toBe(7000);
    expect(c.answered(d, 12_010)).toBe(2010);
  });

  it('answers each probe once, and not a made-up or a skipped one', () => {
    const c = new ProbeClock();
    const a = c.send(0);
    const b = c.send(5000);
    expect(c.answered(b, 5200)).toBe(200);
    // Ordered delivery: a's echo, never seen before b's, is not coming.
    expect(c.answered(a, 5300)).toBeNull();
    expect(c.answered(b, 5400)).toBeNull();
    expect(c.answered(99, 5400)).toBeNull();
    expect(c.answered('1', 5400)).toBeNull();
    expect(c.answered(undefined, 5400)).toBeNull();
  });

  it('keeps only the last probes waiting', () => {
    const c = new ProbeClock();
    const first = c.send(0);
    let last = first;
    for (let i = 1; i <= PROBES_KEPT; i++) last = c.send(i * 5000);
    expect(c.answered(first, 70_000)).toBeNull();
    expect(c.answered(last, 70_000)).toBe(70_000 - PROBES_KEPT * 5000);
  });
});

describe('the socket budget in main.ts', () => {
  const mainTs = readFileSync(fileURLToPath(new URL('../server/main.ts', import.meta.url)), 'utf8');

  it('holds each message to the bucket, not a count per second', () => {
    expect(mainTs).toMatch(/const budget = new MessageBudget\(\)/);
    // On a clock that never steps back.
    expect(mainTs).toMatch(
      /ws\.on\('message'[\s\S]*?if \(!budget\.take\(performance\.now\(\)\)\) return;/,
    );
    expect(mainTs).not.toMatch(/msgCount|MAX_MSGS_PER_SEC/);
  });

  it('tells what a socket sent past its budget when it closes', () => {
    expect(mainTs).toMatch(
      /ws\.on\('close'[\s\S]*?if \(budget\.dropped > 0\)[\s\S]*?sent past its budget/,
    );
  });

  it('times every probe still waiting for its echo', () => {
    expect(mainTs).toMatch(/const probes = new ProbeClock\(\)/);
    expect(mainTs).toMatch(/send\(id, \{ t: 'probe', n: probes\.send\(performance\.now\(\)\) \}\)/);
    expect(mainTs).toMatch(/const rtt = probes\.answered\(n, performance\.now\(\)\)/);
    expect(mainTs).not.toMatch(/probeSentAt/);
  });
});
