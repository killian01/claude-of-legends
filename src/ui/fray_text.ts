// The words of a Thornfray's games (docs/design/thornfray.md, What the
// screen says): the mode's name and its one line on the menu, the goal of a
// round as the top panel says it, and the count of words the screen is held
// to. A game's own title and line are its data (sim/content/bouts/games.ts).
// Pure.

import type { FrayGame } from '../sim/content/bouts/games';

export const FRAY_TITLE = 'Thornfray';
export const FRAY_LINE = '8 players, about 5 minutes';
// The planet every game is played on, over the game's title on the pick.
export const FRAY_LABEL = 'Thornfray';

// "Round 2 of 3", counted from one.
export function roundText(round: number, rounds: number): string {
  return `Round ${round + 1} of ${rounds}`;
}

// The goal under the numbers: what ends the round, "First to 30"; the round
// itself in a game of several, since nobody counts points inside it.
export function goalText(
  game: Pick<FrayGame, 'rounds'>,
  round: number,
  scoreTo: number | null,
): string {
  if (game.rounds > 1) return roundText(round, game.rounds);
  return scoreTo !== null ? `First to ${scoreTo}` : '';
}

// Level at the clock, the round plays on until one side leads: said in the
// title's place, for as long as it lasts.
export function overtimeText(game: Pick<FrayGame, 'id'>): string {
  return game.id === 'team_takedowns' ? 'Next takedown wins' : 'Next point wins';
}

// Words, as the page counts them: a token with a letter in it. A number, a
// clock ("2:41") and a distance ("24 m") are read as numbers, not as words.
export function wordsIn(text: string): number {
  const read = text.replace(/\d[\d:.,]*\s?m\b/g, ' ');
  return read.split(/\s+/).filter((t) => /\p{L}/u.test(t)).length;
}

// The most words a screen of play may hold at once, outside the champion's
// bar, the kill feed and the names over champions.
export const WORDS_MAX = 12;
