// The Commons (CONTEXT.md): the public chat of the landing and the home,
// what people write and what they do in one list. The wire between
// server/commons.ts and the panel (src/ui/commons_panel.ts).

import { FRAY_GAME_IDS, type FrayGameId } from '../sim/content/bouts/games';

export const COMMONS_ROUTE = '/api/commons';
export const MESSAGE_MAX = 160;
// How long a call to play can be joined, and an answer to one.
export const CALL_MS = 10 * 60_000;
export const ANSWER_MS = 2 * 60_000;
// The rows a page holds, and how many of them stay messages however much
// is played after them.
export const ROWS_KEPT = 60;
export const MESSAGES_KEPT = 20;

// Where a match is played: the 5v5, the battle royale's two rule sets, or
// one of the Thornfray's games ('thornfray' alone on results kept before
// they named their game).
export const PLACES = [
  'classic',
  'respawn',
  'one_life',
  'thornfray',
  ...FRAY_GAME_IDS,
] as const satisfies readonly (string | FrayGameId)[];
export type Place = (typeof PLACES)[number];

export type LineKind =
  // Written: a message, and a call to play somewhere.
  | 'say'
  | 'call'
  // Someone pressed Join on a call.
  | 'answer'
  // Done: a match entered, one won or played to its end, a private lobby
  // opened.
  | 'started'
  | 'won'
  | 'played'
  | 'lobby';

// Who a row is about, and the picture beside them: a champion's portrait,
// else the profile's mark.
export interface Face {
  ref: string;
  name: string;
  champion?: string;
  avatar?: string;
  mine?: true;
}

export interface ChatRow extends Face {
  id: number;
  at: number;
  kind: LineKind;
  text?: string;
  place?: Place;
  // A result's own: 'first' (first victory), 'best' (personal best), or the
  // event badge it earned; n is the takedowns of a best.
  mark?: string;
  n?: number;
  // A call and its answer: until when they can be joined.
  until?: number;
  // An answer: whose call it answers, 'you' when it is the reader's.
  to?: string;
}

// Somebody in a place a newcomer may enter right now. Never how many.
export interface LiveRow extends Face {
  at: number;
  place: Place;
  // Open to a 5v5 challenge, rather than in a queue, a gathering or a match.
  duel?: true;
  // In a match under way that still takes people.
  playing?: true;
}

export interface CommonsView {
  // Handed back as `since`: the server answers nothing while it still holds.
  cursor: string;
  // The rows replace what the page holds, instead of adding to it.
  full?: true;
  rows: ChatRow[];
  live: LiveRow[];
  // Whether anyone may write here at all.
  writing: boolean;
  // Until when the reader may not write.
  mutedUntil?: number;
}

export type CommonsRequest =
  | { do: 'say'; text: string }
  | { do: 'call'; place: Place }
  | { do: 'answer' | 'report'; id: number };

export const written = (r: { kind: LineKind }): boolean => r.kind === 'say' || r.kind === 'call';

// The rows a list keeps, oldest first: the newest ones, and among them the
// last messages even when a busy evening of matches came after.
export function keepRows<T extends { id: number; kind: LineKind }>(rows: readonly T[]): T[] {
  const sorted = [...rows].sort((a, b) => a.id - b.id);
  if (sorted.length <= ROWS_KEPT) return sorted;
  const kept = new Set(sorted.filter(written).slice(-MESSAGES_KEPT));
  for (let i = sorted.length - 1; i >= 0 && kept.size < ROWS_KEPT; i--) kept.add(sorted[i]!);
  return sorted.filter((r) => kept.has(r));
}
