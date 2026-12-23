// A Thornfray on the server (server/thornfray_service.ts, ADR 0035) on fake
// sims (tests/royale_fake.ts through tests/thornfray_harness.ts): one
// gathering a game, a gathering to a result, Start now, the rounds chained
// with every person moved onto each new sim, nothing banked while a result
// stands, a rejoin during a countdown and during a round with the whole
// table, a leave played by the seat's bot, no royale_result before the end,
// the replays saved under numeric ids, listed in the result and held from
// the prune while the match runs, and a match closed for nobody coming back
// or for a round that keeps failing.

import { describe, expect, it } from 'vitest';
import { ROYALE_MAX_FAILURES } from '../server/royale_service';
import { GATHER_MS } from '../server/thornfray_gather';
import { THORNFRAY_MATCH_WEIGHT } from '../server/thornfray_service';
import { FRAY_GAMES, frayGameOf } from '../src/sim/content/bouts/games';
import { BOUT_SEATS, RESULT_S } from '../src/sim/content/bouts/match';
import { DT } from '../src/sim/types';
import { FAKE_RESULT_S, thornfrayHarness } from './thornfray_harness';

// Last One Standing's rounds, the game the harness enters.
const ROUNDS = frayGameOf('last_standing')!.rounds;

// Plays every round left to its end, `win` the seat given the best count in
// each (none: the counts stay level).
function playOut(h: ReturnType<typeof thornfrayHarness>, win?: number, order?: () => void): void {
  for (let guard = 0; guard < ROUNDS + 1 && h.service.entries.size > 0; guard++) {
    if (win !== undefined)
      h.counts(Array.from({ length: BOUT_SEATS }, (_, s) => (s === win ? 9 : 0)));
    order?.();
    h.nextBout();
  }
}

describe('the gathering', () => {
  it('gathers people, tells them where it stands, and starts at its clock', () => {
    const h = thornfrayHarness();
    const a = h.connect(1, 'ash');
    const b = h.connect(2, 'birch');
    expect(h.enter(a)).toBe(true);
    expect(h.last(1, 'thornfray_gather')).toEqual({
      t: 'thornfray_gather',
      game: 'last_standing',
      people: 1,
      of: BOUT_SEATS,
      startsIn: 10,
      opener: true,
    });
    h.enter(b);
    expect(h.last(1, 'thornfray_gather')?.people).toBe(2);
    expect(h.last(2, 'thornfray_gather')).toMatchObject({ people: 2, opener: false });
    // A second a tell, nothing started yet.
    h.step(20);
    expect(h.last(2, 'thornfray_gather')?.startsIn).toBe(9);
    expect(h.service.entries.size).toBe(0);
    h.step(GATHER_MS / 50);
    expect(h.service.entries.size).toBe(1);
    const start = h.last(1, 'match_start')!;
    expect(start.royale?.tf).toMatchObject({ g: 'last_standing', b: 0, n: ROUNDS, s: 0 });
    expect(h.last(2, 'match_start')?.royale?.tf?.s).toBe(1);
    expect(a.matchId).not.toBeNull();
    // Told once it is on their screen, and once.
    expect(h.starts).toEqual([]);
    h.say(a, { t: 'loaded', ms: 900 });
    h.say(a, { t: 'loaded', ms: 900 });
    expect(h.starts).toEqual([[1, 'last_standing', 'fenn']]);
    expect(b.matchId).toBe(a.matchId);
    expect(h.service.load()).toBe(THORNFRAY_MATCH_WEIGHT);
    // The two people sit on the first two seats, the bots on the rest.
    expect(h.fake.picks[0]!.map((p) => p.bot === undefined)).toEqual([
      true,
      true,
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
  });

  it('starts at once on the opener Start now, and only theirs', () => {
    const h = thornfrayHarness();
    const a = h.connect(1, 'ash');
    const b = h.connect(2, 'birch');
    h.enter(a);
    h.enter(b);
    h.say(b, { t: 'thornfray_start' });
    expect(h.service.entries.size).toBe(0);
    h.say(a, { t: 'thornfray_start' });
    expect(h.service.entries.size).toBe(1);
    expect(h.to(1, 'match_start')).toHaveLength(1);
    expect(h.to(2, 'match_start')).toHaveLength(1);
  });

  it('starts full, and the next person opens the next gathering', () => {
    const h = thornfrayHarness();
    for (let i = 1; i <= BOUT_SEATS; i++) h.enter(h.connect(i, `p${i}`));
    expect(h.service.entries.size).toBe(1);
    expect(h.fake.picks[0]!.every((p) => p.bot === undefined)).toBe(true);
    const late = h.connect(20, 'late');
    h.enter(late);
    expect(h.last(20, 'thornfray_gather')).toMatchObject({ people: 1, opener: true });
  });

  it('hands Start now on when its opener leaves, and closes empty', () => {
    const h = thornfrayHarness();
    const a = h.connect(1, 'ash');
    const b = h.connect(2, 'birch');
    h.enter(a);
    h.enter(b);
    h.say(a, { t: 'leave' });
    expect(h.last(2, 'thornfray_gather')).toMatchObject({ people: 1, opener: true });
    h.close(b);
    expect(h.service.presence()).toEqual({ playing: 0, gathering: 0 });
    h.step(GATHER_MS / 50 + 1);
    expect(h.service.entries.size).toBe(0);
  });

  it('gathers each game apart, one gathering a person', () => {
    const h = thornfrayHarness();
    const a = h.connect(1, 'ash');
    const b = h.connect(2, 'birch');
    h.enter(a, 'last_standing');
    h.enter(b, 'team_takedowns');
    expect(h.last(1, 'thornfray_gather')).toMatchObject({ game: 'last_standing', people: 1 });
    expect(h.last(2, 'thornfray_gather')).toMatchObject({ game: 'team_takedowns', people: 1 });
    expect(h.service.presence()).toEqual({ playing: 0, gathering: 2 });
    // The Commons names who gathers where, while a newcomer may come.
    expect(h.service.openGatherings()).toEqual([
      { place: 'last_standing', owners: [a.accountId] },
      { place: 'team_takedowns', owners: [b.accountId] },
    ]);
    // Already in one: another game is asked for once out of it.
    h.enter(a, 'team_takedowns');
    expect(h.last(2, 'thornfray_gather')).toMatchObject({ people: 1 });
    h.say(a, { t: 'leave' });
    h.enter(a, 'team_takedowns');
    expect(h.last(2, 'thornfray_gather')).toMatchObject({ people: 2 });
    expect(h.service.openGatherings()).toEqual([
      { place: 'team_takedowns', owners: [b.accountId, a.accountId] },
    ]);
    h.say(b, { t: 'thornfray_start' });
    expect(h.service.openGatherings()).toEqual([]);
    expect(h.service.entries.size).toBe(1);
    expect(h.last(1, 'match_start')?.royale?.tf).toMatchObject({ g: 'team_takedowns', b: 0, n: 1 });
    expect(h.last(1, 'match_start')?.royale?.v).toBe('respawn');
  });

  it('refuses a game that is not open, and every game at capacity', () => {
    const closed = thornfrayHarness({ games: FRAY_GAMES.filter((g) => g.id !== 'hunt') });
    closed.enter(closed.connect(1, 'ash'), 'hunt');
    expect(closed.last(1, 'error')?.message).toBe('This game is not open.');
    expect(closed.service.presence().gathering).toBe(0);
    const full = thornfrayHarness({ capacity: 0 });
    full.enter(full.connect(1, 'ash'));
    expect(full.last(1, 'error')?.message).toMatch(/capacity/);
  });
});

describe('the rounds', () => {
  it('chains its rounds to one result, moving every person onto each new sim', () => {
    const h = thornfrayHarness();
    const a = h.connect(1, 'ash');
    h.enter(a);
    h.say(a, { t: 'thornfray_start' });
    expect(a.matchId).not.toBeNull();
    playOut(h, 0, () => h.say(a, { t: 'move', x: 1, y: 80, z: 0 }));
    const starts = h.to(1, 'match_start');
    expect(starts.map((s) => s.royale?.tf?.b)).toEqual([0, 1, 2]);
    // Each round its own sim, the same game, the same seat 0.
    expect(h.fake.sims).toHaveLength(ROUNDS);
    for (const s of starts) {
      expect(s.royale?.v).toBe('one_life');
      expect(s.royale?.tf).toMatchObject({ g: 'last_standing', n: ROUNDS, s: 0 });
      expect(s.royale?.tf?.t).toHaveLength(BOUT_SEATS);
    }
    // The points over the rounds before: seven for each round it won.
    expect(starts.map((s) => s.royale?.tf?.t[0]?.[5])).toEqual([0, 7, 14]);
    expect(h.fake.bouts.map((b) => b?.index)).toEqual([0, 1, 2]);
    // No round's end sends a royale_result: only the match's result.
    expect(h.to(1, 'royale_result')).toEqual([]);
    const result = h.last(1, 'thornfray_result')!;
    expect(result).toMatchObject({
      g: 'last_standing',
      won: true,
      place: 1,
      of: BOUT_SEATS,
      seat: 0,
    });
    expect(result).not.toHaveProperty('ss');
    expect(result.table).toHaveLength(BOUT_SEATS);
    expect(result.table[0]).toEqual([0, 'ash', 'fenn', 0, null, 21, 0, 0]);
    // The first's end on the ladder, the one person alone: 40.
    expect(h.to(1, 'points').filter((p) => p.reason === 'thornfray_first')).toEqual([
      { t: 'points', delta: 40, total: expect.any(Number), reason: 'thornfray_first' },
    ]);
    expect(result.points).toBe(h.banked.get(1));
    expect(h.last(1, 'match_end')).toBeDefined();
    expect(a.matchId).toBeNull();
    expect(h.service.entries.size).toBe(0);
  });

  it('banks a takedown up to the tick that decides the round, and none while its result stands', () => {
    expect(FAKE_RESULT_S).toBe(RESULT_S);
    const h = thornfrayHarness();
    const a = h.connect(1, 'ash');
    h.enter(a, 'team_takedowns');
    h.say(a, { t: 'thornfray_start' });
    h.land();
    const self = h.sim().units.get(h.last(1, 'match_start')!.selfUnitId)!;
    self.kills += 1;
    h.step(1);
    expect(h.banked.get(1)).toBe(10);
    // The round is decided at its clock; the result stands.
    while (!h.sim().royale.bout!.ranking) h.step(1);
    expect(h.last(1, 'snap')?.royale?.tf?.o).toEqual({ sd: 0 });
    self.kills += 1;
    h.step(2);
    expect(h.banked.get(1)).toBe(10);
    expect(h.to(1, 'thornfray_result')).toEqual([]);
    h.step(Math.round(RESULT_S / DT) + 1);
    expect(h.last(1, 'thornfray_result')).toMatchObject({ g: 'team_takedowns', place: 1 });
    // The seat's own line counts what the round counted.
    expect(h.seats[0]).toMatchObject({ kills: 1 });
  });

  it('plays Team Takedowns on two sides, two people against each other', () => {
    const h = thornfrayHarness();
    const a = h.connect(1, 'ash');
    const b = h.connect(2, 'birch');
    h.enter(a, 'team_takedowns');
    h.enter(b, 'team_takedowns');
    h.say(a, { t: 'thornfray_start' });
    const start = h.last(1, 'match_start')!;
    expect(start).toMatchObject({ team: 0, teams: 2 });
    expect(h.last(2, 'match_start')).toMatchObject({ team: 1, teams: 2 });
    expect(start.royale?.tf?.t.map((r) => r[4])).toEqual([0, 1, 0, 1, 0, 1, 0, 1]);
    h.land();
    h.say(a, { t: 'stop' });
    h.say(b, { t: 'stop' });
    h.counts([9, 2, 5, 6, 0, 3, 1, 1]);
    h.scores(22, 30);
    h.step(1);
    expect(h.last(1, 'snap')?.royale?.tf).toMatchObject({ ss: [22, 30], pl: 5 });
    while (!h.sim().royale.bout!.ranking) h.step(1);
    expect(h.last(1, 'snap')?.royale?.tf?.o).toEqual({ sd: 1 });
    h.nextBout();
    const lost = h.last(1, 'thornfray_result')!;
    const won = h.last(2, 'thornfray_result')!;
    expect(lost).toMatchObject({ g: 'team_takedowns', won: false, ss: [22, 30], seat: 0 });
    expect(won).toMatchObject({ won: true, ss: [22, 30], seat: 1 });
    // What each has played is kept under the game's own name.
    expect(h.finishes).toMatchObject([
      { owner: 1, mode: 'thornfray', game: 'team_takedowns', won: false },
      { owner: 2, mode: 'thornfray', game: 'team_takedowns', won: true },
    ]);
    // The winning side's seats first, the counts beside them.
    expect(won.table.map((r) => r[4])).toEqual([1, 1, 1, 1, 0, 0, 0, 0]);
    expect(won.table[0]!.slice(0, 6)).toEqual([3, expect.any(String), expect.any(String), 1, 1, 6]);
    // The end pays the winning side's person, an opponent in the match.
    const ends = (id: number) => h.to(id, 'points').filter((p) => p.reason === 'thornfray_first');
    expect(ends(1)).toEqual([]);
    expect(ends(2).map((p) => p.delta)).toEqual([80]);
  });

  it('takes no landing pick, no return pick and no Graft', () => {
    const h = thornfrayHarness();
    const a = h.connect(1, 'ash');
    h.enter(a);
    h.say(a, { t: 'thornfray_start' });
    expect(h.say(a, { t: 'drop', x: 0, y: 80, z: 0 })).toBe(true);
    expect(h.say(a, { t: 'graft', pick: 0 })).toBe(true);
    expect(h.sim().royale.drops.size).toBe(0);
    expect(h.sim().orders).toEqual([]);
  });

  it('records a bout once when its end fails midway and is tried again', () => {
    const h = thornfrayHarness();
    const a = h.connect(1, 'ash');
    h.enter(a);
    h.say(a, { t: 'thornfray_start' });
    // The first bout's end throws once, after its result went to the ledger.
    const first = h.sim();
    const entry = [...h.service.entries.values()][0]!;
    const push = h.logs.push.bind(h.logs);
    let thrown = false;
    h.logs.push = (...lines: string[]) => {
      if (!thrown && lines.some((l) => l.includes(': round 1 '))) {
        thrown = true;
        throw new Error('log failed');
      }
      return push(...lines);
    };
    h.counts(Array.from({ length: BOUT_SEATS }, (_, s) => (s === 0 ? 9 : 0)));
    h.nextBout();
    expect(thrown).toBe(true);
    expect(h.logs.filter((l) => l.includes('tick failed'))).toHaveLength(1);
    // One result, one replay, the second bout built once and told once.
    expect(entry.m.ledger.results).toHaveLength(1);
    expect(entry.replayIds).toHaveLength(1);
    expect(entry.index).toBe(1);
    // The clock counts the bout once (the retry stepped its sim once more).
    expect(entry.ticksBefore).toBe(first.tickCount - 1);
    expect(h.fake.sims).toHaveLength(2);
    expect(h.to(1, 'match_start').map((s) => s.royale?.tf?.b)).toEqual([0, 1]);
    playOut(h, 0);
    expect(h.last(1, 'thornfray_result')?.replays).toHaveLength(ROUNDS);
  });

  it('goes on to the next bout when one person stint cannot be folded', () => {
    const h = thornfrayHarness();
    const a = h.connect(1, 'ash');
    h.enter(a);
    h.say(a, { t: 'thornfray_start' });
    const entry = [...h.service.entries.values()][0]!;
    const tally = entry.holders.get(0)!.tally;
    Object.defineProperty(tally, 'unit', {
      get: () => {
        throw new Error('fold failed');
      },
      set: () => undefined,
    });
    h.nextBout();
    expect(h.logs.some((l) => l.includes('stint fold failed'))).toBe(true);
    expect(h.logs.filter((l) => l.includes('tick failed'))).toHaveLength(0);
    expect(entry.m.ledger.results).toHaveLength(1);
    expect(h.to(1, 'match_start').map((s) => s.royale?.tf?.b)).toEqual([0, 1]);
  });

  it('goes on to the next bout when a bout replay cannot be made', () => {
    const h = thornfrayHarness();
    const a = h.connect(1, 'ash');
    h.enter(a);
    h.say(a, { t: 'thornfray_start' });
    const entry = [...h.service.entries.values()][0]!;
    entry.match.replayRecord = () => {
      throw new Error('replay failed');
    };
    h.nextBout();
    expect(h.logs.some((l) => l.includes('replay save failed'))).toBe(true);
    expect(h.logs.filter((l) => l.includes('tick failed'))).toHaveLength(0);
    expect(entry.m.ledger.results).toHaveLength(1);
    expect(entry.replayIds).toEqual([]);
    expect(h.to(1, 'match_start').map((s) => s.royale?.tf?.b)).toEqual([0, 1]);
  });

  it("tells every person the next bout's start when one person's start fails", () => {
    const h = thornfrayHarness();
    const a = h.connect(1, 'ash');
    const b = h.connect(2, 'bryn');
    h.enter(a);
    h.enter(b);
    h.say(a, { t: 'thornfray_start' });
    const entry = [...h.service.entries.values()][0]!;
    expect(h.to(2, 'match_start').map((s) => s.royale?.tf?.b)).toEqual([0]);
    // The first person is told first, so the second comes after the failure.
    const order = [...entry.holders.values()].map((x) => x.clientId).filter((c) => c !== null);
    expect(order).toEqual([1, 2]);
    // The second bout's start to the first person throws.
    const send = h.service['deps'].send;
    h.service['deps'].send = (to, msg) => {
      if (to === 1 && msg.t === 'match_start' && msg.royale?.tf?.b === 1) {
        throw new Error('send failed');
      }
      send(to, msg);
    };
    h.nextBout();
    expect(entry.index).toBe(1);
    expect(h.logs.some((l) => l.includes('bout start failed'))).toBe(true);
    expect(h.logs.filter((l) => l.includes('tick failed'))).toHaveLength(0);
    // The other person is told and begins their stint on the new bout.
    expect(h.to(2, 'match_start').map((s) => s.royale?.tf?.b)).toEqual([0, 1]);
    const held = [...entry.holders.values()].find((x) => x.clientId === 2)!;
    expect(held.stintFrom).not.toBeNull();
    expect(h.fake.sims).toHaveLength(2);
  });

  it('frees the seat of a person whose own bout start fails, so entering takes it back', () => {
    const h = thornfrayHarness();
    const a = h.connect(1, 'ash');
    const b = h.connect(2, 'bryn');
    h.enter(a);
    h.enter(b);
    h.say(a, { t: 'thornfray_start' });
    const entry = [...h.service.entries.values()][0]!;
    const send = h.service['deps'].send;
    let fail = true;
    h.service['deps'].send = (to, msg) => {
      if (fail && to === 1 && msg.t === 'match_start' && msg.royale?.tf?.b === 1) {
        throw new Error('send failed');
      }
      send(to, msg);
    };
    h.nextBout();
    expect(entry.index).toBe(1);
    // The seat is left like a closed socket: its bot plays on, the person is free.
    expect(a.matchId).toBeNull();
    expect(entry.match.players.has(1)).toBe(false);
    const seat = [...entry.holders.values()].find((x) => x.name === 'ash')!;
    expect(seat.clientId).toBeNull();
    // The other person still plays and hears the seat change after their start.
    expect(entry.match.players.has(2)).toBe(true);
    expect(h.to(2, 'match_start').map((s) => s.royale?.tf?.b)).toEqual([0, 1]);
    // Entering again takes the seat back on the bout being played.
    fail = false;
    h.enter(a);
    expect(a.matchId).toBe(entry.id);
    expect(seat.clientId).toBe(1);
    expect(h.to(1, 'match_start').map((s) => s.royale?.tf?.b)).toEqual([0, 1]);
    // Told why, and no seat report yet: the seat is not over.
    expect(h.last(1, 'error')?.message).toMatch(/take your seat back/);
    expect(h.seats).toHaveLength(0);
    // The seat's one report is the match's end, after coming back.
    for (let i = entry.index; i < ROUNDS; i++) h.nextBout();
    h.step(1);
    expect(h.service.entries.size).toBe(0);
    expect(h.seats.filter((s) => s.how === 'ended')).toHaveLength(2);
  });

  it('starts the Thornfray for every person when one first start fails', () => {
    const h = thornfrayHarness();
    const a = h.connect(1, 'ash');
    const b = h.connect(2, 'bryn');
    h.enter(a);
    h.enter(b);
    const send = h.service['deps'].send;
    h.service['deps'].send = (to, msg) => {
      if (to === 1 && msg.t === 'match_start') throw new Error('send failed');
      send(to, msg);
    };
    h.say(a, { t: 'thornfray_start' });
    expect(h.to(2, 'match_start').map((s) => s.royale?.tf?.b)).toEqual([0]);
    expect(h.logs.some((l) => l.includes('started with 2 person(s)'))).toBe(true);
  });

  it('ends a match once when its end fails midway, and lets everyone go', () => {
    const h = thornfrayHarness();
    const a = h.connect(1, 'ash');
    h.enter(a);
    h.say(a, { t: 'thornfray_start' });
    const entry = [...h.service.entries.values()][0]!;
    // Every round but the last played out.
    for (let i = 0; i < ROUNDS - 1; i++) h.nextBout();
    expect(entry.index).toBe(ROUNDS - 1);
    // The match's end throws once, after the result was sent.
    const send = h.service['deps'].send;
    let thrown = false;
    h.service['deps'].send = (to, msg) => {
      send(to, msg);
      if (msg.t === 'thornfray_result' && !thrown) {
        thrown = true;
        throw new Error('send failed');
      }
    };
    h.nextBout();
    h.step(1);
    expect(thrown).toBe(true);
    expect(entry.m.ledger.results).toHaveLength(ROUNDS);
    expect(h.to(1, 'thornfray_result')).toHaveLength(1);
    expect(h.service.entries.size).toBe(0);
    expect(h.last(1, 'match_end')).toBeDefined();
    expect(a.matchId).toBeNull();
  });

  it('saves each bout under its own numeric id, held from the prune while it runs', () => {
    const h = thornfrayHarness();
    const a = h.connect(1, 'ash');
    h.enter(a);
    h.say(a, { t: 'thornfray_start' });
    h.nextBout();
    h.nextBout();
    const held = h.service.heldReplayIds();
    expect(held).toHaveLength(2);
    expect([...h.replays.keys()]).toEqual(held);
    expect(held).not.toContain(a.matchId);
    playOut(h);
    const result = h.last(1, 'thornfray_result')!;
    expect(result.replays).toHaveLength(ROUNDS);
    expect(result.replays.every((r) => Number.isInteger(r))).toBe(true);
    expect(new Set(result.replays).size).toBe(ROUNDS);
    expect([...h.replays.keys()]).toEqual(result.replays);
    // Each record is the bout's: its seed and its picks.
    for (const [i, r] of result.replays.entries()) {
      expect(h.replays.get(r)?.seed).toBe(h.fake.seeds[i]);
    }
    expect(h.service.heldReplayIds()).toEqual([]);
    // One seat report, the Thornfray's, with its bouts.
    expect(h.seats).toHaveLength(1);
    expect(h.seats[0]).toMatchObject({
      queue: 'thornfray',
      game: result.g,
      how: 'ended',
      replays: result.replays,
    });
  });

  it('pays no end inside a bout, and the match end only to a seat still playing', () => {
    const h = thornfrayHarness();
    const a = h.connect(1, 'ash');
    h.enter(a);
    h.say(a, { t: 'thornfray_start' });
    // Never an order: first in every bout, and nothing for the end.
    playOut(h, 0);
    const reasons = h.to(1, 'points').map((p) => p.reason);
    expect(reasons).not.toContain('thornfray_first');
    expect(reasons).not.toContain('last_standing');
    expect(reasons).not.toContain('best_score');
    expect(h.last(1, 'thornfray_result')?.place).toBe(1);
  });
});

describe('the seats over the rounds', () => {
  it('gives a rejoin the whole table, during a round and during a countdown', () => {
    const h = thornfrayHarness();
    const a = h.connect(1, 'ash', 7);
    const b = h.connect(2, 'birch', 8);
    h.enter(a);
    h.enter(b);
    h.say(a, { t: 'thornfray_start' });
    h.land();
    // A dropped connection during the play: the bot plays the seat.
    h.close(a);
    const unit = h.sim().units.get(h.last(1, 'match_start')!.selfUnitId)!;
    expect(h.sim().policies.has(unit.id)).toBe(true);
    expect(h.last(2, 'player_left')).toMatchObject({ name: 'ash' });
    const back = h.connect(3, 'ash', 7);
    h.enter(back);
    expect(back.matchId).toBe(b.matchId);
    const during = h.last(3, 'match_start')!;
    expect(during.selfUnitId).toBe(unit.id);
    expect(during.royale?.tf).toMatchObject({ b: 0, s: 0 });
    expect(during.royale?.tf?.t).toHaveLength(BOUT_SEATS);
    expect(h.sim().policies.has(unit.id)).toBe(false);
    // Away across the bout's end: the next bout seats its bot, held.
    h.counts([0, 9]);
    h.close(back);
    h.nextBout();
    expect(h.fake.picks.at(-1)![0]!.bot).toBeDefined();
    expect(h.sim().royale.stage).toBe('drop');
    const again = h.connect(4, 'ash', 7);
    h.enter(again);
    const next = h.last(4, 'match_start')!;
    expect(next.royale?.tf).toMatchObject({ b: 1, s: 0 });
    // The seats in their order, birch's round won before this one.
    const rows = next.royale!.tf!.t;
    expect(rows).toHaveLength(BOUT_SEATS);
    expect(rows[1]).toEqual([
      h.to(2, 'match_start').at(-1)!.selfUnitId,
      'birch',
      'fenn',
      0,
      null,
      7,
    ]);
    expect(again.matchId).toBe(b.matchId);
  });

  it('plays a leave by the seat bot until its person enters again', () => {
    const h = thornfrayHarness();
    const a = h.connect(1, 'ash');
    h.enter(a);
    h.say(a, { t: 'thornfray_start' });
    h.land();
    const unit = h.last(1, 'match_start')!.selfUnitId;
    h.say(a, { t: 'leave' });
    expect(a.matchId).toBeNull();
    expect(h.sim().policies.has(unit)).toBe(true);
    // Reported once, from the menu.
    expect(h.seats.map((s) => s.how)).toEqual(['menu']);
    h.nextBout();
    expect(h.fake.picks.at(-1)![0]).toMatchObject({ name: 'ash', bot: { softened: false } });
    // Entering again takes the seat back.
    h.enter(a);
    expect(a.matchId).not.toBeNull();
    expect(h.last(1, 'match_start')?.royale?.tf).toMatchObject({ b: 1, s: 0 });
  });

  it("never gives a held seat back on a socket's hello: only entering again does", () => {
    // Every flow's socket says hello on opening (the 5v5, the battle
    // royale, a spectate): taken back on it, the seat's bout went to a
    // client that never asked for a Thornfray.
    const h = thornfrayHarness();
    const a = h.connect(1, 'ash', 7);
    h.enter(a);
    h.say(a, { t: 'thornfray_start' });
    h.land();
    const unit = h.last(1, 'match_start')!.selfUnitId;
    h.close(a);
    const back = h.connect(2, 'ash', 7);
    expect(h.say(back, { t: 'hello' })).toBe(false);
    expect(back.matchId).toBeNull();
    expect(h.to(2, 'match_start')).toEqual([]);
    expect(h.sim().policies.has(unit)).toBe(true);
    h.enter(back);
    expect(back.matchId).not.toBeNull();
    expect(h.last(2, 'match_start')?.selfUnitId).toBe(unit);
    expect(h.sim().policies.has(unit)).toBe(false);
  });

  it('holds one account to one Thornfray: a second tab is told, not seated again', () => {
    const h = thornfrayHarness();
    const a = h.connect(1, 'ash', 7);
    h.enter(a);
    h.say(a, { t: 'thornfray_start' });
    const id = a.matchId;
    // A second tab of the same account while the first one plays.
    const b = h.connect(2, 'ash', 7);
    h.enter(b);
    expect(b.matchId).toBeNull();
    expect(h.to(2, 'thornfray_gather')).toEqual([]);
    expect(h.last(2, 'error')?.message).toBe('You are already in a Thornfray.');
    // Once the first tab leaves, the second takes its seat back.
    h.say(a, { t: 'leave' });
    h.enter(b);
    expect(b.matchId).toBe(id);
  });

  it('lets a seat left in one game go when its person enters another', () => {
    const h = thornfrayHarness();
    const a = h.connect(1, 'ash');
    const b = h.connect(2, 'birch');
    h.enter(a);
    h.enter(b);
    h.say(a, { t: 'thornfray_start' });
    const first = a.matchId;
    h.say(a, { t: 'leave' });
    h.enter(a, 'team_takedowns');
    expect(h.last(1, 'thornfray_gather')).toMatchObject({ game: 'team_takedowns', people: 1 });
    // The seat is a bot's for good: entering that game again gathers anew.
    h.say(a, { t: 'leave' });
    h.enter(a);
    expect(a.matchId).toBeNull();
    expect(h.last(1, 'thornfray_gather')).toMatchObject({ game: 'last_standing' });
    expect(b.matchId).toBe(first);
  });

  it('reaps a Thornfray nobody came back to', () => {
    const h = thornfrayHarness();
    const a = h.connect(1, 'ash');
    h.enter(a);
    h.say(a, { t: 'thornfray_start' });
    h.close(a);
    expect(h.service.entries.size).toBe(1);
    h.advance(61_000);
    h.step(1);
    expect(h.service.entries.size).toBe(0);
  });

  it('closes a Thornfray whose round keeps failing, and lets every person in it go', () => {
    const h = thornfrayHarness();
    const a = h.connect(1, 'ash');
    const b = h.connect(2, 'birch');
    h.enter(a);
    h.enter(b);
    h.say(a, { t: 'thornfray_start' });
    expect(a.matchId).not.toBeNull();
    h.sim().tick = () => {
      throw new Error('broken round');
    };
    h.step(ROYALE_MAX_FAILURES);
    expect(h.service.entries.size).toBe(1);
    h.step(1);
    expect(h.service.entries.size).toBe(0);
    expect(h.logs.some((l) => l.includes('force-closed'))).toBe(true);
    for (const c of [a, b]) {
      expect(h.last(c.id, 'match_end')).toBeDefined();
      expect(c.matchId).toBeNull();
    }
    expect(h.service.presence()).toEqual({ playing: 0, gathering: 0 });
    // Free to play again: entering opens a new gathering.
    expect(h.enter(a)).toBe(true);
    expect(h.last(1, 'thornfray_gather')).toMatchObject({ people: 1, opener: true });
  });
});
