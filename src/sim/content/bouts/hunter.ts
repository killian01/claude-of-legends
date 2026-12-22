// What a champion carries while it is the hunter of The Hunt, and what the
// falls are worth (types.ts BoutHunter), kept apart from the round's kind
// (hunt.ts) so the house bots weigh the hunter by the same numbers
// (royale/bot/fight.ts).
//
// Tuned over eight house bots (scripts/thornfray_report.mjs --game hunt), so
// that a turn is a chase and then a fight: it catches between two and three
// before it falls. A hunter hits harder than it lasts: with more health and
// the same blows one of them went on to win the round alone.

import type { BoutHunter } from './types';

export const HUNTER: BoutHunter = {
  health: 4,
  damage: 2,
  speed: 0.35,
  bite: 0.05,
  body: 1.4,
  rush: { s: 8, speed: 0.45, damage: 1.6 },
  warnS: 3,
  guardS: 2,
  steady: { lasts: 0.35, freeS: 1.5, pushed: 0.5 },
  heal: 0.25,
  tiresS: 32,
  strikeS: 10,
  points: { caught: 1, felled: 3, struck: 1 },
  staleS: 25,
  burn: 0.015,
};
