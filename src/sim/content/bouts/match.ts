// What every round of a Thornfray shares and no kind declares (CONTEXT.md:
// Thornfray, Bout; docs/design/thornfray.md, Rules every game shares): the
// seats, the level and the build everyone lands with, the times around a
// round, and the engine's version. Planet rules, out of the content
// fingerprint.

// Seats in a Thornfray, house bots on every seat no person takes.
export const BOUT_SEATS = 8;
// Every seat lands every round at this level, its points spent by the usual
// rule, with this many pieces of its own planet build, and keeps both:
// nothing is learned nor found while a round plays.
export const FLAT_LEVEL = 11;
export const FLAT_PIECES = 8;
// The countdown over the yard before a round, seconds: the first of a
// match, and every other.
export const FIRST_COUNTDOWN_S = 6;
export const COUNTDOWN_S = 4;
// How long a round's result stands, seconds: the sim plays on and nothing
// counts any more.
export const RESULT_S = 3;
// Level at the clock, two sides, or two seats where each plays for itself and
// the fallen come back, play on until one leads, this long at most.
export const OVERTIME_S = 60;
// The engine every round runs on (the seams, the ledger, the shared
// scorers, the brain's bout branch), recorded with each round: a change to
// any of it moves this, and a round recorded under another is refused.
// 2: one game per match, a flat arc, no caches, Seedfalls, Grafts nor
// picks, a yard that may stand still, a round that ends on its count.
// 3: sides, four against four, and the house bots playing as one.
// 4: goals a side holds, and the house bots sharing out over them.
// 5: the bots of a side dealt with its people counted, their skill fixed for
// the match.
// 6: a hunter against all the others, the role passing from one champion to
// the next, and the house bots playing both sides of it.
// 7: a hunter that is hard to hold, named three seconds before it hunts, and
// the hunted running from it before they turn on it.
// 8: a round each plays for itself goes on while two are level, a walk keeps
// inside a ring that never moves, and the last hit alone makes the hunter,
// who starts stronger still.
// What a takedown makes of a champion (stature.ts) moved each kind's own
// version and not this one: a kind that names none plays as it did.
export const BOUT_ENGINE_VERSION = 8;

export function countdownS(index: number): number {
  return index === 0 ? FIRST_COUNTDOWN_S : COUNTDOWN_S;
}
