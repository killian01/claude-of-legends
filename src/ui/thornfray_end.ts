// A Thornfray's end screen, decided (docs/design/thornfray.md, The end):
// built from the result the server sends each person still in after the last
// round (net/fray_wire.ts FrayResult). The result, the ladder points the
// match banked, and the table: every seat's place, champion, name with a
// bot mark, its count, its takedowns and its falls. Its three ways on: Play
// again (a new gathering with the same pick), Battle royale (the Respawn
// quick pick), Home. Pure; ui/royale_hud.ts draws it on the battle royale's
// end screen (ui/end_screen.ts, the 'royale' card of ui/end_layout.ts).

import type { FrayResult } from '../net/fray_wire';
import { frayTitle } from './bout_text';

export interface ThornfrayEndRow {
  place: number;
  name: string;
  championId: string;
  count: number;
  takedowns: number;
  falls: number;
  bot: boolean;
  self: boolean;
}

export interface ThornfrayEndModel {
  kicker: string;
  title: string;
  won: boolean;
  lines: string[];
  heading: string;
  rows: ThornfrayEndRow[];
  again: string;
  other: string;
  home: string;
}

export function thornfrayEnd(r: FrayResult): ThornfrayEndModel {
  const rows: ThornfrayEndRow[] = r.table.map((row, i) => ({
    place: i + 1,
    name: row[1],
    championId: row[2],
    bot: row[3] === 1,
    count: row[5],
    takedowns: row[6],
    falls: row[7],
    self: row[0] === r.seat,
  }));
  const first = rows[0];
  const lines = !r.won && first ? [`${first.name} wins`] : [];
  if (r.points > 0) lines.push(`+${r.points} ladder points this match`);
  return {
    kicker: frayTitle(r),
    title: r.won ? 'Victory' : 'Defeat',
    won: r.won,
    lines,
    heading: 'The table',
    rows,
    again: 'Play again',
    other: 'Battle royale',
    home: 'Back home',
  };
}
