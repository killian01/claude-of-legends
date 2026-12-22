// A Thornfray's end screen, decided (docs/design/thornfray.md, The end): the
// result, the eight champions with their takedowns and falls (by side when
// there are sides, the viewer's first), and three ways on: the same game
// again, another one, home. Pure; ui/fray_end_view.ts draws it.

import type { FrayEndRow, FrayResult, FraySide } from '../net/fray_wire';
import { boutKindOf } from '../sim/content/bouts';
import { frayGameOf } from '../sim/content/bouts/games';
import type { HuntTally } from './fray_tally';
import { placeText } from './royale_text';

export interface FrayEndSeat {
  place: number;
  name: string;
  championId: string;
  bot: boolean;
  self: boolean;
  // One number for each of the table's columns.
  cells: number[];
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
  // Who is pictured: the viewer's champion, or the winner's where one of the
  // others won alone; the seat it plays, and whether it stands as a winner.
  hero: { championId: string; seat: number; won: boolean } | null;
  columns: string[];
  groups: FrayEndGroup[];
}

export const END_WAYS = { again: 'Play again', other: 'Another game', menu: 'Home' } as const;

// What the table counts. In The Hunt the points come from two things, the
// catches and the giants brought down, told apart when the page saw them all
// (ui/fray_tally.ts), by seat.
function columnsOf(
  r: FrayResult,
  tally: readonly HuntTally[] | null,
): [string, (row: FrayEndRow) => number][] {
  const game = frayGameOf(r.g);
  const points: [string, (row: FrayEndRow) => number] = ['Points', (row) => row[5]];
  const takedowns: [string, (row: FrayEndRow) => number] = ['Takedowns', (row) => row[6]];
  if (boutKindOf(game?.kind ?? '')?.sides === 'hunter') {
    if (!tally) return [points, takedowns];
    return [
      points,
      ['Catches', (row) => tally[row[0]]?.catches ?? 0],
      ['Giants felled', (row) => tally[row[0]]?.felled ?? 0],
    ];
  }
  const falls: [string, (row: FrayEndRow) => number] = ['Falls', (row) => row[7]];
  return (game?.rounds ?? 1) > 1 ? [points, takedowns, falls] : [takedowns, falls];
}

export function frayEndModel(
  r: FrayResult,
  tally: readonly HuntTally[] | null = null,
): FrayEndModel {
  const game = frayGameOf(r.g);
  const columns = columnsOf(r, tally);
  const seat = (row: FrayEndRow, i: number): FrayEndSeat => ({
    place: i + 1,
    name: row[1],
    championId: row[2],
    bot: row[3] === 1,
    self: row[0] === r.seat,
    cells: columns.map(([, of]) => of(row)),
  });
  const seats = r.table.map(seat);
  const own = r.table.find((row) => row[0] === r.seat);
  const side = own?.[4] ?? null;
  const ss = r.ss;
  const pictured = (row: FrayEndRow | undefined, won: boolean): FrayEndModel['hero'] =>
    row ? { championId: row[2], seat: row[0], won } : null;
  const base = { title: game?.title ?? '', won: r.won, columns: columns.map(([name]) => name) };
  if (ss && side !== null) {
    const other: FraySide = side === 0 ? 1 : 0;
    const of = (s: FraySide) => seats.filter((_, i) => r.table[i]?.[4] === s);
    return {
      ...base,
      text: r.won ? 'Victory' : 'Defeat',
      line: `${ss[side]} to ${ss[other]}`,
      hero: pictured(own, r.won),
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
    hero: r.won ? pictured(own, true) : pictured(r.table[0], true),
    groups: [{ tone: 'none', score: null, seats }],
  };
}
