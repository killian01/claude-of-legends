// A Thornfray's match on the server (server/thornfray_match.ts, ADR 0035):
// one game from its start to its end, the eight seats dealt once, each round
// built over them as they stand, the ledger chaining the rounds on real sims
// (server/royale_build.ts over buildBoutSim on the shipped Wanderseed), the
// same seats in every round, and the tables a round starts with and the
// match ends on.

import { describe, expect, it } from 'vitest';
import { royaleFactory } from '../server/royale_build';
import { RoyaleMatch } from '../server/royale_match';
import type { RoyalePerson } from '../server/royale_seats';
import {
  type BoutBuild,
  dealThornfray,
  endRows,
  matchPlaces,
  nextBoutBuild,
  seatOfOwner,
  startRows,
  type ThornfrayMatch,
} from '../server/thornfray_match';
import { royaleReplayPlayable } from '../src/net/replay';
import { frayGameOf } from '../src/sim/content/bouts/games';
import { BOUT_SEATS } from '../src/sim/content/bouts/match';
import {
  type BoutResult,
  boutSeed,
  matchOver,
  matchWinner,
  recordBout,
} from '../src/sim/royale/bouts/ledger';
import type { Sim } from '../src/sim/sim';
import { loadPlanet } from './royale_planet';

const factory = royaleFactory(loadPlanet);
const STANDING = frayGameOf('last_standing')!;
const TEAMS = frayGameOf('team_takedowns')!;

const pick = { championId: 'dain', sigils: ['riftstep', 'mend'] as [string, string], skin: 1 };
const person = (clientId: number, owner: number, guest = false): RoyalePerson => ({
  clientId,
  owner,
  name: `p${owner}`,
  guest,
  pick,
});

// A round's match built as the service builds one: the people connected on
// their seats, the rest on their bots.
function roundMatch(
  m: ThornfrayMatch,
  people: readonly RoyalePerson[],
  id = 1,
): { match: RoyaleMatch; build: BoutBuild } {
  const clientOf = (owner: number): number | null =>
    people.find((p) => p.owner === owner)?.clientId ?? null;
  const build = nextBoutBuild(m, clientOf)!;
  const match = new RoyaleMatch(id, build.seed, build.kind.base, people, factory, BOUT_SEATS, 1, {
    seats: build.seats,
    bout: build.bout,
  });
  return { match, build };
}

const modeOf = (match: RoyaleMatch) => (match.sim as unknown as Sim).royaleMode!;

// A round's result written by hand: `first` the winner, the rest in seat
// order, one takedown its own.
function handResult(m: ThornfrayMatch, first: number): BoutResult {
  const seats = Array.from({ length: BOUT_SEATS }, (_, s) => s);
  return {
    kind: m.kind.id,
    ranking: [first, ...seats.filter((s) => s !== first)],
    counts: seats.map((s) => (s === first ? 9 : 0)),
    takedowns: seats.map((s) => (s === first ? 1 : 0)),
    falls: seats.map((s) => (s === first ? 0 : 1)),
  };
}

describe('the seats', () => {
  it('are dealt once, the people first, each owned by its person', () => {
    const m = dealThornfray([person(1, 70), person(2, -71, true)], 9, STANDING);
    expect(m.game).toBe(STANDING);
    expect(m.kind.id).toBe('last_standing');
    expect(m.seats).toHaveLength(BOUT_SEATS);
    expect(m.seats.slice(0, 2).map((s) => s.name)).toEqual(['p70', 'p-71']);
    expect(m.owners).toEqual([70, -71, null, null, null, null, null, null]);
    expect(m.guestsOnly).toBe(false);
    expect(m.seats.slice(2).every((s) => s.bot?.softened === false)).toBe(true);
    expect(seatOfOwner(m, -71)).toBe(1);
    expect(seatOfOwner(m, 5)).toBeNull();
    expect(m.ledger.regions).toHaveLength(STANDING.rounds);
    const guests = dealThornfray([person(1, -70, true)], 9, STANDING);
    expect(guests.guestsOnly).toBe(true);
    expect(guests.seats.slice(1).every((s) => s.bot?.softened === true)).toBe(true);
    // A game whose kind is not registered is never dealt.
    expect(() => dealThornfray([], 9, { ...STANDING, kind: 'nothing' })).toThrow(/no bout kind/);
  });

  it('deal the newcomers to the two sides in turn, after those who have played', () => {
    const fresh = (id: number): RoyalePerson => ({ ...person(id, 70 + id), newcomer: true });
    const m = dealThornfray([fresh(1), person(2, 72), fresh(3), person(4, 74)], 9, TEAMS);
    expect(m.seats.map((s) => s.team)).toEqual([0, 1, 0, 1, 0, 1, 0, 1]);
    expect(m.owners.slice(0, 4)).toEqual([72, 74, 71, 73]);
    expect(m.seats.slice(0, 4).map((s) => s.newcomer === true)).toEqual([false, false, true, true]);
    // Each alone keeps the order they came in.
    const alone = dealThornfray([fresh(1), person(2, 72)], 9, STANDING);
    expect(alone.owners.slice(0, 2)).toEqual([71, 72]);
  });

  it('build each round over the seats as they stand: a person away is the seat bot', () => {
    const m = dealThornfray([person(1, 70), person(2, 71)], 9, STANDING);
    const build = nextBoutBuild(m, (owner) => (owner === 70 ? 5 : null))!;
    expect(build.seats[0]).toMatchObject({ clientId: 5, name: 'p70' });
    expect(build.seats[0]!.bot).toBeUndefined();
    expect(build.seats[1]).toMatchObject({ clientId: null, name: 'p71', bot: { softened: false } });
    expect(build.bout).toEqual({
      matchSeed: 9,
      index: 0,
      kind: 'last_standing',
      region: m.ledger.regions[0],
      guestsOnly: false,
    });
    expect(build.seed).toBe(boutSeed(9, 0));
  });

  it('match in rounds 1 and 2 on every seat name, champion, sigils, skin and skill', () => {
    const m = dealThornfray([person(1, 70)], 4, STANDING);
    const first = roundMatch(m, [person(1, 70)]);
    recordBout(m.ledger, handResult(m, 3));
    // Away in the second: the bot plays the seat, its skill the same.
    const second = roundMatch(m, []);
    expect(second.build.index).toBe(1);
    const seatOf = (match: RoyaleMatch, i: number) => {
      const u = match.sim.units.get(match.unitIds[i]!)!;
      return {
        name: match.seatLabel(u.id)?.name,
        championId: u.championId,
        sigils: [...u.sigils],
        skin: u.skin,
        skill: modeOf(match).skillOf(u.id),
      };
    };
    for (let i = 0; i < BOUT_SEATS; i++) {
      expect(seatOf(second.match, i)).toEqual(seatOf(first.match, i));
    }
    // The records alike, but the seat whose person was away: its bot's.
    const kit = (match: RoyaleMatch) =>
      match.replayRecord()!.picks.map((p) => [p.name, p.championId, p.sigils, p.skin]);
    expect(kit(second.match)).toEqual(kit(first.match));
    expect(second.match.replayRecord()!.picks[0]!.bot).toBeDefined();
    expect(first.match.replayRecord()!.picks[0]!.bot).toBeUndefined();
  });
});

describe('the chain', () => {
  for (const game of [STANDING, TEAMS]) {
    it(`plays ${game.id}: ${game.rounds} round(s), each its own sim, seed and record`, () => {
      const m = dealThornfray([], 3, game);
      const seeds: number[] = [];
      for (let index = 0; index < game.rounds; index++) {
        const { match, build } = roundMatch(m, [], 10 + index);
        expect(build.index).toBe(index);
        expect(build.kind.id).toBe(game.kind);
        seeds.push(build.seed);
        while (!match.over) match.tick();
        const record = match.replayRecord()!;
        expect(record.royale.bout).toMatchObject({ matchSeed: 3, index, kind: game.kind });
        expect(royaleReplayPlayable(record)).toBe(true);
        recordBout(m.ledger, match.bout!.result());
      }
      expect(new Set(seeds).size).toBe(game.rounds);
      expect(matchOver(m.ledger)).toBe(true);
      expect(nextBoutBuild(m, () => null)).toBeNull();
      const winner = matchWinner(m.ledger)!;
      expect(matchPlaces(m)[winner]).toBe(1);
      expect([...matchPlaces(m)].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
      expect(endRows(m, () => ({ name: 'x', bot: true }))[0]![0]).toBe(winner);
    });
  }
});

describe('the tables', () => {
  const shown = (seat: number) => ({ name: `s${seat}`, bot: seat !== 0 });

  it('start a round in seat order, with the points of the rounds before', () => {
    const m = dealThornfray([person(1, 70)], 2, STANDING);
    const units = [11, 12, 13, 14, 15, 16, 17, 18];
    expect(startRows(m, units, shown)[0]).toEqual([11, 's0', 'dain', 0, null, 0]);
    recordBout(m.ledger, handResult(m, 6));
    const rows = startRows(m, units, shown);
    expect(rows.map((r) => r[0])).toEqual(units);
    expect(rows.map((r) => r[3])).toEqual([0, 1, 1, 1, 1, 1, 1, 1]);
    expect(rows.map((r) => r[5])).toEqual([6, 5, 4, 3, 2, 1, 7, 0]);
  });

  it('end the match best first, with takedowns and falls', () => {
    const m = dealThornfray([person(1, 70)], 2, STANDING);
    for (let i = 0; i < 3; i++) recordBout(m.ledger, handResult(m, 6));
    const rows = endRows(m, shown);
    expect(rows.map((r) => r[0])).toEqual([6, 0, 1, 2, 3, 4, 5, 7]);
    expect(rows[0]!.slice(5)).toEqual([21, 3, 0]);
    expect(rows[1]).toEqual([0, 's0', 'dain', 0, null, 18, 0, 3]);
    // A game of one round shows the round's own count.
    const one = dealThornfray([], 2, TEAMS);
    recordBout(one.ledger, handResult(one, 6));
    expect(endRows(one, shown)[0]!.slice(5)).toEqual([9, 1, 0]);
  });
});
