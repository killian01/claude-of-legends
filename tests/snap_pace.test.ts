// How often a connection takes its match's snapshots (server/snap_pace.ts):
// every tick while it keeps up; one in five once it falls behind (a probe
// waiting too long, a socket's buffer full), the skipped ticks' events
// riding the next; every tick again once an echo comes back quickly. Then
// the 5v5 match building a snapshot with the carried events, and the
// wiring in server/main.ts.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { Match } from '../server/match';
import {
  BEHIND_EVERY,
  BEHIND_MS,
  BUFFERED_LIMIT,
  CATCH_UP_PROBE_MS,
  CLEAR_MARGIN_MS,
  HELD_EVENTS_MAX,
  pacedEvents,
  QUICKEST_OF,
  SnapPace,
} from '../server/snap_pace';
import { ProbeClock } from '../server/socket_budget';
import type { ServerMsg } from '../src/net/protocol';

type Snap = Extract<ServerMsg, { t: 'snap' }>;

const match = {};

function link() {
  const state = { now: 0, buffered: 0 };
  const probes = new ProbeClock();
  const pace = new SnapPace({
    now: () => state.now,
    buffered: () => state.buffered,
    oldestProbe: () => probes.oldestSentAt(),
  });
  // The match's first snapshot, which always goes: its pace starts after it.
  pace.take(match, []);
  return { state, probes, pace };
}

// Which of `ticks` ticks send a snapshot, each tick's events [tick].
function sends(pace: SnapPace, ticks: number, from = 0, m: object = match) {
  const out: (readonly number[] | null)[] = [];
  for (let t = from; t < from + ticks; t++) out.push(pace.take(m, [t]));
  return out;
}

describe('the snapshot pace', () => {
  it('sends every tick, each its own events, while the connection keeps up', () => {
    const { state, probes, pace } = link();
    probes.send(0);
    state.now = BEHIND_MS;
    expect(sends(pace, 10)).toEqual([[0], [1], [2], [3], [4], [5], [6], [7], [8], [9]]);
    expect(pace.isBehind).toBe(false);
  });

  it('sends one in five once a probe waits too long, the skipped events riding the next', () => {
    const { state, probes, pace } = link();
    probes.send(0);
    state.now = BEHIND_MS + 1;
    const out = sends(pace, 10);
    expect(pace.isBehind).toBe(true);
    expect(out.filter((e) => e !== null)).toHaveLength(10 / BEHIND_EVERY);
    expect(out).toEqual([
      null,
      null,
      null,
      null,
      [0, 1, 2, 3, 4],
      null,
      null,
      null,
      null,
      [5, 6, 7, 8, 9],
    ]);
  });

  it('falls behind on a full socket buffer too, and on an echo that returned late', () => {
    const full = link();
    full.state.buffered = BUFFERED_LIMIT + 1;
    expect(sends(full.pace, 1)).toEqual([null]);
    const late = link();
    late.pace.echoed(BEHIND_MS + 1);
    expect(sends(late.pace, 1)).toEqual([null]);
  });

  it('keeps up again only once an echo comes back quickly with the buffer drained', () => {
    const { state, probes, pace } = link();
    state.buffered = BUFFERED_LIMIT + 1;
    sends(pace, 3);
    // Still behind: a quick echo while the buffer is full, a slow one after.
    pace.echoed(100);
    expect(pace.isBehind).toBe(true);
    state.buffered = 0;
    pace.echoed(1500);
    expect(pace.isBehind).toBe(true);
    const n = probes.send(state.now);
    state.now += 300;
    pace.echoed(probes.answered(n, state.now)!);
    expect(pace.isBehind).toBe(false);
    // The two ticks held come with the next, then every tick its own.
    expect(sends(pace, 3, 3)).toEqual([[0, 1, 2, 3], [4], [5]]);
  });

  it('lets a far link keep up again once its echo is back near its own quickest', () => {
    const { state, pace } = link();
    // A link whose quickest trip is 1.4 s: never under CLEAR_MS.
    pace.echoed(1400);
    pace.echoed(1600);
    expect(pace.isBehind).toBe(false);
    pace.echoed(BEHIND_MS + 100);
    expect(pace.isBehind).toBe(true);
    // Still queued: an echo well past its quickest keeps it behind.
    pace.echoed(1400 + CLEAR_MARGIN_MS + 100);
    expect(pace.isBehind).toBe(true);
    // Not with the socket's buffer full, either.
    state.buffered = BUFFERED_LIMIT + 1;
    pace.echoed(1500);
    expect(pace.isBehind).toBe(true);
    state.buffered = 0;
    pace.echoed(1500);
    expect(pace.isBehind).toBe(false);
  });

  it('keeps a margin under BEHIND_MS, so a link near it does not flip every probe', () => {
    const { pace } = link();
    pace.echoed(BEHIND_MS - 100);
    pace.echoed(BEHIND_MS + 200);
    expect(pace.isBehind).toBe(true);
    // Within its quickest's margin, but too near BEHIND_MS to call it drained.
    pace.echoed(BEHIND_MS);
    pace.echoed(BEHIND_MS - CLEAR_MARGIN_MS + 1);
    expect(pace.isBehind).toBe(true);
    pace.echoed(BEHIND_MS - CLEAR_MARGIN_MS);
    expect(pace.isBehind).toBe(false);
  });

  it("reads a link's quickest over its recent echoes only", () => {
    const { pace } = link();
    // Quick once, in the lobby; then the link settles at 1.3 s.
    pace.echoed(80);
    for (let i = 0; i < QUICKEST_OF - 1; i++) pace.echoed(1300);
    pace.echoed(BEHIND_MS + 500);
    expect(pace.isBehind).toBe(true);
    // The 80 ms echo has left the window: 1.4 s is near the link's quickest.
    pace.echoed(1400);
    expect(pace.isBehind).toBe(false);
  });

  it("always sends a match's last snapshot, with what was held", () => {
    const { pace } = link();
    pace.echoed(BEHIND_MS + 1);
    expect(pace.take(match, ['a'])).toBeNull();
    expect(pace.take(match, ['end'], true)).toEqual(['a', 'end']);
  });

  it("never carries one match's events into another, and sends a new match's first at once", () => {
    const { pace } = link();
    pace.echoed(BEHIND_MS + 1);
    sends(pace, 3, 0, match);
    // A join, a rejoin, the next bout: still behind, its first goes, then its five.
    const next = {};
    expect(sends(pace, BEHIND_EVERY + 1, 10, next)).toEqual([
      [10],
      null,
      null,
      null,
      null,
      [11, 12, 13, 14, 15],
    ]);
  });

  it('holds a bounded number of events', () => {
    const { pace } = link();
    pace.echoed(BEHIND_MS + 1);
    const many = Array.from({ length: HELD_EVENTS_MAX }, (_, i) => i);
    for (let i = 0; i < BEHIND_EVERY - 1; i++) expect(pace.take(match, many)).toBeNull();
    const out = pace.take(match, ['now'])!;
    expect(out.length).toBe(HELD_EVENTS_MAX + 1);
    expect(out.at(-1)).toBe('now');
  });

  it('asks for a probe of its own only while behind with none on its way', () => {
    const { state, probes, pace } = link();
    // Keeping up: the regular probes are enough.
    expect(pace.wantsProbe).toBe(false);
    // A page that froze: its probe comes back late, and nothing else is out.
    const stuck = probes.send(state.now);
    state.now += BEHIND_MS + 500;
    pace.echoed(probes.answered(stuck, state.now)!);
    expect(pace.isBehind).toBe(true);
    expect(pace.wantsProbe).toBe(true);
    // One goes out: no second one while it waits.
    state.now += CATCH_UP_PROBE_MS;
    const extra = probes.send(state.now, true);
    expect(pace.wantsProbe).toBe(false);
    // The page is back: the echo clears it, a second after the late one
    // and not at the next regular probe.
    state.now += 300;
    pace.echoed(probes.answered(extra, state.now)!);
    expect(probes.lastWasExtra).toBe(true);
    expect(pace.isBehind).toBe(false);
    expect(pace.wantsProbe).toBe(false);
    expect(state.now).toBeLessThan(BEHIND_MS + 500 + 2 * CATCH_UP_PROBE_MS);
  });

  it('keeps asking while the echoes still come back late', () => {
    const { state, probes, pace } = link();
    pace.echoed(BEHIND_MS + 1);
    for (let i = 0; i < 3; i++) {
      expect(pace.wantsProbe).toBe(true);
      const n = probes.send(state.now, true);
      state.now += BEHIND_MS + 1;
      pace.echoed(probes.answered(n, state.now)!);
      expect(pace.isBehind).toBe(true);
    }
  });

  it('sends every tick to a connection with no pace of its own', () => {
    expect(pacedEvents(undefined, match, [1])).toEqual([1]);
  });
});

describe('a 5v5 snapshot after skipped ticks', () => {
  it('tells what the ticks it skipped told', () => {
    const picks = [
      {
        clientId: 1,
        name: 'alice',
        team: 0 as const,
        championId: 'vesk',
        sigils: ['riftstep', 'mend'],
      },
    ] as ConstructorParameters<typeof Match>[1];
    // The same match twice: one sent every tick, one to a connection behind.
    const every = new Match(5, picks);
    const paced = new Match(5, picks);
    const { pace } = link();
    pace.echoed(BEHIND_MS + 1);
    const told: unknown[] = [];
    const toldPaced: unknown[] = [];
    let sent = 0;
    const teamOf = new Map<number, number>();
    // Include the first fights after both teams cross the longer base courts.
    const ticks = 20 * 90;
    for (let t = 0; t < ticks; t++) {
      every.tick();
      for (const u of every.sim.units.values()) teamOf.set(u.id, u.team);
      paced.tick();
      told.push(...(every.buildSnapshotFor(1) as Snap).events);
      const events = pacedEvents(pace, paced, paced.lastEvents);
      if (!events) continue;
      sent += 1;
      toldPaced.push(...(paced.buildSnapshotFor(1, events) as Snap).events);
    }
    expect(sent).toBe(ticks / BEHIND_EVERY);
    // Nothing the seat's own side did goes untold (the side's own units are
    // always in its sight; another's are read for sight at the snapshot
    // that carries them, a little later, and so is a swing's target).
    const ours = (e: unknown): boolean => {
      const id = (e as { unitId?: number }).unitId;
      return id !== undefined && teamOf.get(id) === 0 && (e as { e: string }).e !== 'atk';
    };
    const count = (list: unknown[]) => {
      const n = new Map<string, number>();
      for (const e of list) n.set(JSON.stringify(e), (n.get(JSON.stringify(e)) ?? 0) + 1);
      return n;
    };
    expect(told.filter(ours).length).toBeGreaterThanOrEqual(5);
    expect(count(toldPaced.filter(ours))).toEqual(count(told.filter(ours)));
  });
});

describe('the snapshot pace in main.ts', () => {
  const mainTs = readFileSync(fileURLToPath(new URL('../server/main.ts', import.meta.url)), 'utf8');

  it('gives each socket a pace read off its buffer and its probes, told every echo', () => {
    expect(mainTs).toMatch(/buffered: \(\) => ws\.bufferedAmount/);
    expect(mainTs).toMatch(/oldestProbe: \(\) => probes\.oldestSentAt\(\)/);
    expect(mainTs).toMatch(/client\.pace\.echoed\(rtt\)/);
  });

  it('probes a socket that is behind again each second, outside its figures', () => {
    expect(mainTs).toMatch(
      /!client\.pace\.wantsProbe\) return;\s*send\(id, \{ t: 'probe', n: probes\.send\(performance\.now\(\), true\), x: true \}\);\s*\}, CATCH_UP_PROBE_MS\)/,
    );
    // The echo is told to the pace, then left out of the seat's round trips.
    expect(mainTs).toMatch(
      /client\.pace\.echoed\(rtt\);[^}]*if \(probes\.lastWasExtra\) return;\s*client\.pings\.push\(rtt\)/,
    );
    expect(mainTs).toMatch(/clearInterval\(catchUp\)/);
  });

  it('paces the 5v5 seats and spectators, and hands the pace to the royale and Thornfray', () => {
    expect(mainTs).toMatch(/buildSnapshotFor\(player\.clientId, events\)/);
    expect(mainTs).toMatch(/buildSpectatorSnapshotFor\(cid, events\)/);
    expect(mainTs.match(/pace: \(id\) => clients\.get\(id\)\?\.pace/g)).toHaveLength(2);
  });
});

describe('the snapshot pace in a Thornfray', () => {
  it('paces each bout the way the battle royale does', () => {
    const src = readFileSync(
      fileURLToPath(new URL('../server/thornfray_service.ts', import.meta.url)),
      'utf8',
    );
    expect(src).toMatch(
      /pacedEvents\(this\.deps\.pace\?\.\(p\.clientId\), m, m\.lastEvents, m\.over\)/,
    );
    expect(src).toMatch(/m\.snapshotFor\(p\.clientId, events\)/);
    expect(src).toMatch(/else m\.skipSnapshotFor\(p\.clientId\)/);
  });
});
