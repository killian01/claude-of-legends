// A Thornfray's match as the server keeps it (CONTEXT.md: Thornfray, Bout;
// ADR 0035): the game it plays from its start to its end, the eight seats
// dealt once for the whole match from its seed (royaleSeats: the house
// bots' names, champions, skins and sigils; buildBoutSim deals the bots'
// skills from the same seed), the ledger that draws the rounds' yards and
// keeps the points over them, and who owns each seat (the reservations, by
// seat index: a person who leaves keeps their seat for the match, played by
// its bot until they come back). Pure: the service
// (server/thornfray_service.ts) builds each round from what this answers.

import type { FrayEndRow, FraySeatRow } from '../src/net/fray_wire';
import { BOUT_KINDS, boutKindOf } from '../src/sim/content/bouts';
import type { FrayGame } from '../src/sim/content/bouts/games';
import { BOUT_SEATS } from '../src/sim/content/bouts/match';
import type { BoutKind } from '../src/sim/content/bouts/types';
import {
  type Ledger,
  matchCounts,
  matchFalls,
  matchHunt,
  matchTakedowns,
  newLedger,
  nextBout,
  roundPoints,
  standings,
} from '../src/sim/royale/bouts/ledger';
import { type Side, sideOfSeat, teamOfSeat } from '../src/sim/royale/bouts/sides';
import { type RoyalePerson, type RoyaleSeat, royaleSeats } from './royale_seats';
import type { RoyaleBoutArgs } from './royale_sim';

export interface ThornfrayMatch {
  matchSeed: number;
  game: FrayGame;
  kind: BoutKind;
  ledger: Ledger;
  // The seats as dealt, in seat order.
  seats: RoyaleSeat[];
  // Who owns each seat (an account, or a Guest's negative id), null for a
  // house bot's: a person's seat is theirs for the match, whether they are
  // in it now or not.
  owners: (number | null)[];
  // Only Guests among the people it started with: its bots play softer,
  // every round alike.
  guestsOnly: boolean;
}

// A new match of a game: its seats dealt from its seed, the people first,
// each on its side's team when the game has sides (bouts/sides.ts: in halves
// dealt in turn, those who have played before the newcomers, so both sides
// get as many of each).
// Throws on a game whose kind is not among `kinds`.
export function dealThornfray(
  people: readonly RoyalePerson[],
  matchSeed: number,
  game: FrayGame,
  kinds: readonly BoutKind[] = BOUT_KINDS,
  seatCount = BOUT_SEATS,
): ThornfrayMatch {
  const kind = boutKindOf(game.kind, kinds);
  if (!kind) throw new Error(`no bout kind ${game.kind}`);
  const fresh = (p: RoyalePerson): number => (p.newcomer === true ? 1 : 0);
  const order = kind.sides === 'halves' ? [...people].sort((a, b) => fresh(a) - fresh(b)) : people;
  const seats = royaleSeats(order, matchSeed, seatCount).map((s, i) => ({
    ...s,
    team: teamOfSeat(kind, i),
  }));
  return {
    matchSeed,
    game,
    kind,
    ledger: newLedger(matchSeed, kind, game.rounds, seatCount),
    seats,
    owners: seats.map((s) => people.find((p) => p.clientId === s.clientId)?.owner ?? null),
    guestsOnly: people.length > 0 && people.every((p) => p.guest),
  };
}

// The seat an owner holds in this match, null for none.
export function seatOfOwner(m: ThornfrayMatch, owner: number): number | null {
  const seat = m.owners.indexOf(owner);
  return seat >= 0 ? seat : null;
}

// What the next round is built from, null once the last is played: its
// index and seed, the seats as they stand (a person's while they are in
// it, `clientOf` answering their connection, else the seat's bot, with its
// softening), and the factory's bout.
export interface BoutBuild {
  index: number;
  seed: number;
  kind: BoutKind;
  seats: RoyaleSeat[];
  bout: RoyaleBoutArgs;
}

export function nextBoutBuild(
  m: ThornfrayMatch,
  clientOf: (owner: number) => number | null,
): BoutBuild | null {
  const next = nextBout(m.ledger);
  if (!next) return null;
  const seats = m.seats.map((s, i): RoyaleSeat => {
    const owner = m.owners[i] ?? null;
    const clientId = owner === null ? null : clientOf(owner);
    const { bot: _bot, clientId: _dealt, newcomer, ...pick } = s;
    return clientId === null
      ? { ...pick, clientId: null, bot: { softened: m.guestsOnly } }
      : { ...pick, clientId, ...(newcomer ? { newcomer } : {}) };
  });
  return {
    index: next.index,
    seed: next.seed,
    kind: m.kind,
    seats,
    bout: {
      matchSeed: m.matchSeed,
      index: next.index,
      kind: next.kind,
      region: next.region,
      guestsOnly: m.guestsOnly,
    },
  };
}

// Every seat's place in the match as it stands (1 the first), by seat.
export function matchPlaces(m: ThornfrayMatch): number[] {
  const out = new Array<number>(m.seats.length).fill(0);
  standings(m.ledger).forEach((seat, i) => {
    out[seat] = i + 1;
  });
  return out;
}

// The sides' scores of the round just played, and the side ahead at its
// end; null in a game where each plays alone.
export function sideResult(m: ThornfrayMatch): { ss: [number, number]; won: Side } | null {
  const last = m.ledger.results.at(-1);
  const won = last ? sideOfSeat(m.kind, last.ranking[0] ?? 0) : null;
  return last?.scores && won !== null ? { ss: last.scores, won } : null;
}

// Who holds a seat now, as the tables show it.
export interface SeatShown {
  name: string;
  bot: boolean;
  // The side it is on now, where a seat's side moves (The Hunt).
  side?: Side;
}

// The table a round starts with, in seat order: each seat's unit in this
// round, its name, champion, bot mark, side, and the points it holds over
// the rounds before.
export function startRows(
  m: ThornfrayMatch,
  unitIds: readonly number[],
  shown: (seat: number) => SeatShown,
): FraySeatRow[] {
  const points = roundPoints(m.ledger);
  return m.seats.map((s, seat): FraySeatRow => {
    const who = shown(seat);
    return [
      unitIds[seat] ?? 0,
      who.name,
      s.championId,
      who.bot ? 1 : 0,
      who.side ?? sideOfSeat(m.kind, seat),
      points[seat] ?? 0,
    ];
  });
}

// The table at the match's end, best first.
export function endRows(m: ThornfrayMatch, shown: (seat: number) => SeatShown): FrayEndRow[] {
  const counts = matchCounts(m.ledger);
  const takedowns = matchTakedowns(m.ledger);
  const falls = matchFalls(m.ledger);
  const hunt = matchHunt(m.ledger);
  return standings(m.ledger).map((seat): FrayEndRow => {
    const who = shown(seat);
    const row: FrayEndRow = [
      seat,
      who.name,
      m.seats[seat]?.championId ?? '',
      who.bot ? 1 : 0,
      sideOfSeat(m.kind, seat),
      counts[seat] ?? 0,
      takedowns[seat] ?? 0,
      falls[seat] ?? 0,
    ];
    const done = hunt?.[seat];
    if (done) row[8] = done;
    return row;
  });
}
