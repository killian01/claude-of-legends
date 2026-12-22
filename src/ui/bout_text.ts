// What a Thornfray's HUD says over a round (docs/design/thornfray.md): the
// top line (the game, its clock, the count), the line under it (the game's
// own), the words over a champion out of a round, and those of the
// gathering and the quick pick. Pure: the HUD hands in the round's start
// (net/fray_wire.ts FrayStart) and the snapshot's mode block.

import type { FrayStart } from '../net/fray_wire';
import type { SnapRoyale } from '../net/royale_wire';
import { frayGameOf } from '../sim/content/bouts/games';
import { BOUT_SEATS } from '../sim/content/bouts/match';
import { clockText, ordinal } from './royale_text';

// The mode's name and what it is, for the quick pick and the gathering,
// under the planet it is played on.
export const THORNFRAY_LABEL = 'Wanderseed';
export const THORNFRAY_TITLE = 'Thornfray';
export const THORNFRAY_LINE =
  'Eight champions, six short bouts, each to a rule of its own. Places pay bushels; the Final ' +
  'pays double, and the most bushels wins.';
// What its button says where it has one of its own: the landing's way in
// and the home's tile (ui/landing_modes.ts, ui/royale_tiles.ts).
export const THORNFRAY_CALL = 'Play Thornfray';

export function frayTitle(start: Pick<FrayStart, 'g'>): string {
  return frayGameOf(start.g)?.title ?? THORNFRAY_TITLE;
}

// The round of how many, "Round 2 of 3"; null in a game of one.
export function roundText(start: Pick<FrayStart, 'b' | 'n'>): string | null {
  return start.n > 1 ? `Round ${start.b + 1} of ${start.n}` : null;
}

// The seat's own count, or in a round of One life those still standing.
export function boutCount(
  start: Pick<FrayStart, 's'>,
  r: Pick<SnapRoyale, 'v' | 'alive' | 'tf'>,
): string {
  if (r.v === 'one_life') return `${r.alive} left`;
  return String(r.tf?.cs[start.s] ?? 0);
}

// The top line: the title and the round over the countdown, then the clock
// and the count.
export function boutTopLine(
  start: Pick<FrayStart, 'g' | 'b' | 'n' | 's'>,
  r: Pick<SnapRoyale, 'v' | 'st' | 'end' | 'alive' | 'tf'>,
  time: number,
  compact = false,
): string {
  const title = frayTitle(start);
  if (r.st === 'drop') return [title, roundText(start)].filter((t) => t !== null).join(' · ');
  const line = `${clockText(Math.max(0, r.end - time))} · ${boutCount(start, r)}`;
  return compact ? line : `${title} · ${line}`;
}

// The line under it: the game's own.
export function boutWinLine(start: Pick<FrayStart, 'g'>, r: Pick<SnapRoyale, 'st'>): string | null {
  return r.st === 'play' ? (frayGameOf(start.g)?.line ?? null) : null;
}

// The wash over a champion out of a round of One life.
export function boutOutLine(place: number | undefined): string {
  return place ? `${ordinal(place)} of ${BOUT_SEATS}` : 'Out of the round';
}

// The gathering's card: "2 of 8 people · starts in 14 s".
export function gatherLine(people: number, of: number, startsIn: number): string {
  const who = people === 1 ? `1 of ${of} people` : `${people} of ${of} people`;
  return `${who} · starts in ${Math.max(0, Math.ceil(startsIn))} s`;
}

// What the gathering's card says under its line: bots fill the seats.
export const GATHER_FILL = 'House bots take the seats nobody does.';
