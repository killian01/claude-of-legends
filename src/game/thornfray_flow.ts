// A Thornfray's flow on the page (docs/design/thornfray.md), decided: what
// each round's match_start does to the screen, and what comes after the end
// screen. Pure, so the loop in src/main.ts (thornfrayLoop) is testable.
//
// One match layer across a match's rounds: the first start opens it on its
// first snapshot, as the battle royale does; every later start (the next
// round, a rejoin's) starts the screen's layer over (Presentation.setFray)
// and keeps the match on screen, the renderer and its loaded planet
// included. A seat keeps its unit id from one round to the next
// (src/net/replay.ts buildBoutSim seats the eight in seat order), so the
// screen follows the same champion; should a start ever name another, the
// screen is built again on it rather than following a unit that is not the
// person's.

import type { PostMatchAction } from './flow';

export type RoundArrival = 'open' | 'switch' | 'rebuild';

// What a round's start does: `shownSelf` is the unit id the match on screen
// follows (null before it opened), `selfUnitId` the start's.
export function roundArrival(shownSelf: number | null, selfUnitId: number): RoundArrival {
  if (shownSelf === null) return 'open';
  return shownSelf === selfUnitId ? 'switch' : 'rebuild';
}

// After the end screen: Play again gathers for the same game with the same
// pick, Another game goes back to the choice of games, and everything else
// leaves for the page it came from.
export type ThornfrayNext = 'again' | 'choice' | 'home';

export function thornfrayNext(action: PostMatchAction): ThornfrayNext {
  if (action === 'again') return 'again';
  if (action === 'other') return 'choice';
  return 'home';
}
