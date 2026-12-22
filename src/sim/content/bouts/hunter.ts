// What a champion carries while it is the hunter of The Hunt, and what the
// falls are worth (types.ts BoutHunter), kept apart from the round's kind
// (hunt.ts) so the house bots weigh the hunter by the same numbers
// (royale/bot/fight.ts).
//
// Tuned over eight house bots (scripts/thornfray_report.mjs --game hunt). At
// four times the health and half again the damage a hunter caught one
// champion every three turns, and a round was decided by who had struck it;
// at five and twice it catches about one a turn. A catch gives back a tenth:
// at a fifth some rounds had only three or four hunters.

import type { BoutHunter } from './types';

export const HUNTER: BoutHunter = {
  health: 5,
  damage: 2,
  speed: 0.15,
  body: 1.4,
  warnS: 3,
  heal: 0.1,
  strikeS: 10,
  points: { caught: 1, felled: 3, struck: 1 },
  staleS: 25,
  burn: 0.015,
};
