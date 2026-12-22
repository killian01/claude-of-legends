// The wire of a Thornfray's games (docs/design/thornfray.md, The contract
// in code). A side is a unit's team, 0 or 1; `null` where there are none.

import type { FrayGameId } from '../sim/content/bouts/games';
import type { SnapGoal } from './royale_wire';

export type FraySide = 0 | 1;

// Entering a game: the menu's choice and the champion pick.
export type FrayClientMsg =
  | {
      t: 'thornfray';
      game: FrayGameId;
      championId: string;
      sigils: [string, string];
      skin?: number;
    }
  | { t: 'thornfray_start' };

// The gathering of one game, to the people in it.
export interface FrayGather {
  t: 'thornfray_gather';
  game: FrayGameId;
  people: number;
  of: number;
  startsIn: number;
  opener: boolean;
}

// One seat of a round, in seat order: its unit in this round, the name it
// plays under, its champion, a bot (1) or a person (0), its side, and the
// points it holds over the rounds before (Last One Standing).
export type FraySeatRow = [number, string, string, 0 | 1, FraySide | null, number];

// match_start's royale.tf: at every round's start and again on a rejoin.
export interface FrayStart {
  g: FrayGameId;
  // The round, 0 the first, of how many.
  b: number;
  n: number;
  // The recipient's seat.
  s: number;
  t: FraySeatRow[];
}

// Who holds a goal and who is taking it, in the order of `g`: the side that
// holds it, the side taking it, how far (0 to 1), and whether both sides
// stand in it.
export type SnapClaim = [FraySide | null, FraySide | null, number, 0 | 1];

// The snapshot's royale.tf, sent when it changes.
export interface FraySnap {
  // Every seat's count, whole, by seat index, and the recipient's place.
  cs: number[];
  pl: number;
  // The sides' scores, with sides.
  ss?: [number, number];
  g?: SnapGoal[];
  gp?: SnapClaim[];
  // The Hunt: the seat that hunts and since when, or, while `at` is still to
  // come, the seat about to and from when. `w`: it has caught nobody for too
  // long, and its health burns until it does. Absent while nobody hunts. The
  // hunter's champion is the holder of the one goal in `g`, a 'target' until
  // it hunts and a 'carrier' from then on.
  hu?: { s: number; at: number; w?: 1 };
  // To the one that hunts, or is about to, alone: where the nearest of the
  // others stands, in its sight or not, looked for every half second.
  pr?: [number, number, number];
  // To one of the hunted: the hunter is after it.
  ch?: 1;
  // The round is over and its result stands for 3 seconds: the winning
  // seat, or the winning side.
  o?: { w: number } | { sd: FraySide };
}

// One seat at the end, best first: seat, name, champion, bot, side, its
// count (or its points over the rounds), its takedowns and its falls; in The
// Hunt also what its count was made of: champions caught, giants brought
// down, giants it helped bring down.
export type FrayEndRow = [
  number,
  string,
  string,
  0 | 1,
  FraySide | null,
  number,
  number,
  number,
  [number, number, number]?,
];

export interface FrayResult {
  t: 'thornfray_result';
  g: FrayGameId;
  // Whether the recipient, or their side, won; their place and seat.
  won: boolean;
  place: number;
  of: number;
  seat: number;
  // The sides' scores at the end, with sides.
  ss?: [number, number];
  // The ladder points banked over the match.
  points: number;
  table: FrayEndRow[];
  replays: number[];
}
