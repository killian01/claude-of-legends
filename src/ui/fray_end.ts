// A Thornfray's end screen, decided (docs/design/thornfray.md, The end): the
// result, the eight champions with their takedowns and falls (by side when
// there are sides, the viewer's first), and three ways on: the same game
// again, another one, home. Pure; ui/fray_end_view.ts draws it.

import type { FrayEndRow, FrayResult, FraySide } from '../net/fray_wire';
import { boutKindOf } from '../sim/content/bouts';
import { frayGameOf } from '../sim/content/bouts/games';
import { placeText } from './royale_text';

export interface FrayEndSeat {
  place: number;
  name: string;
  championId: string;
  bot: boolean;
  self: boolean;
  // The points that ranked them, where they are not the takedowns: over the
  // rounds of a game of several, and in The Hunt.
  points: number | null;
  takedowns: number;
  falls: number;
}

export interface FrayEndGroup {
  tone: 'mine' | 'theirs' | 'none';
  // The side's score over its four champions.
  score: number | null;
  seats: FrayEndSeat[];
}

export interface FrayEndModel {
  title: string;
  text: string;
  won: boolean;
  // The two sides' scores ("300 to 212"), or the viewer's place ("3rd of 8").
  line: string;
  championId: string | null;
  groups: FrayEndGroup[];
}

export const END_WAYS = { again: 'Play again', other: 'Another game', menu: 'Home' } as const;

export function frayEndModel(r: FrayResult): FrayEndModel {
  const game = frayGameOf(r.g);
  const counted = (game?.rounds ?? 1) > 1 || boutKindOf(game?.kind ?? '')?.sides === 'hunter';
  const seat = (row: FrayEndRow, i: number): FrayEndSeat => ({
    place: i + 1,
    name: row[1],
    championId: row[2],
    bot: row[3] === 1,
    self: row[0] === r.seat,
    points: counted ? row[5] : null,
    takedowns: row[6],
    falls: row[7],
  });
  const seats = r.table.map(seat);
  const own = r.table.find((row) => row[0] === r.seat);
  const side = own?.[4] ?? null;
  const ss = r.ss;
  const base = {
    title: game?.title ?? '',
    won: r.won,
    championId: own?.[2] ?? null,
  };
  if (ss && side !== null) {
    const other: FraySide = side === 0 ? 1 : 0;
    const of = (s: FraySide) => seats.filter((_, i) => r.table[i]?.[4] === s);
    return {
      ...base,
      text: r.won ? 'Victory' : 'Defeat',
      line: `${ss[side]} to ${ss[other]}`,
      groups: [
        { tone: 'mine', score: ss[side], seats: of(side) },
        { tone: 'theirs', score: ss[other], seats: of(other) },
      ],
    };
  }
  const first = seats[0]?.name ?? 'A rival';
  return {
    ...base,
    text: r.won ? 'Victory' : `${first} wins`,
    line: placeText(r.place, r.of),
    groups: [{ tone: 'none', score: null, seats }],
  };
}
