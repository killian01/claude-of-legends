// What the Commons shows (CONTEXT.md): the rows of its one list, from what
// the server answered. Pure, no DOM: which rows there are and in what order,
// what each says, which gives way to another, and what can be joined.
// ui/commons_panel.ts draws them.

import {
  type ChatRow,
  type CommonsView,
  type Face,
  keepRows,
  type LiveRow,
  type Place,
  written,
} from '../net/commons';
import { FRAY_GAMES } from '../sim/content/bouts/games';
import { CHAMPIONS } from '../sim/content/champions';

const NAMES: Partial<Record<Place, string>> = {
  classic: '5v5',
  respawn: 'Battle Royale',
  one_life: 'One Life',
  thornfray: 'Thornfray',
};
export function placeName(place: Place): string {
  return NAMES[place] ?? FRAY_GAMES.find((g) => g.id === place)?.title ?? 'a match';
}
// "a 5v5", and every other game by its name.
const inA = (place: Place): string => (place === 'classic' ? 'a 5v5' : placeName(place));

export interface CommonsState {
  rows: ChatRow[];
  live: LiveRow[];
  cursor: string | null;
  writing: boolean;
  mutedUntil?: number;
}
export const EMPTY: CommonsState = { rows: [], live: [], cursor: null, writing: true };

// What the page holds after an answer: added to, or started over.
export function afterRead(state: CommonsState, view: CommonsView): CommonsState {
  const rows = new Map((view.full ? [] : state.rows).map((r) => [r.id, r]));
  for (const r of view.rows) rows.set(r.id, r);
  return {
    rows: keepRows([...rows.values()]),
    live: view.live,
    cursor: view.cursor,
    writing: view.writing,
    ...(view.mutedUntil !== undefined ? { mutedUntil: view.mutedUntil } : {}),
  };
}

// How long until the page reads again: soon while people talk or the reader
// writes, less often while nobody does, seldom while it is out of sight.
export const TALK_MS = 4000;
export const CALM_MS = 10_000;
export const AWAY_MS = 30_000;
const TALK_LASTS_MS = 5 * 60_000;
export function readEvery(
  state: CommonsState,
  seen: boolean,
  typing: boolean,
  now: number,
): number {
  if (!seen) return AWAY_MS;
  const talk = state.rows.some((r) => isTalk(r) && now - r.at < TALK_LASTS_MS);
  return typing || talk ? TALK_MS : CALM_MS;
}
const isTalk = (r: ChatRow): boolean => written(r) || r.kind === 'answer';

// What Join does: opens a place, for whoever presses it, or asks somebody
// open to it for a 5v5.
export interface Join {
  place: Place;
  duel?: true;
  // The call it answers.
  call?: number;
}

export interface ShownRow {
  // The same row from one draw to the next.
  key: string;
  face: Face;
  at: number;
  // Written by somebody, against done by somebody.
  bright: boolean;
  text: string;
  join?: Join;
  // A message or a call of somebody else: its number, to report it.
  line?: number;
}

// What one action says: how a match went, with what stands out in it first.
function actionWords(r: ChatRow): string {
  const place = r.place ?? 'classic';
  if (r.kind === 'lobby') return 'opened a lobby';
  if (r.kind === 'started') return `started ${inA(place)}`;
  if (r.mark === 'first') return `first victory in ${inA(place)}`;
  const went = `${r.kind === 'won' ? 'won' : 'played'} ${inA(place)}`;
  if (!r.mark) return went;
  if (r.mark !== 'best') return `earned ${r.mark}, ${went}`;
  const champion = CHAMPIONS[r.champion ?? '']?.name.split(',')[0];
  return `new best: ${r.n ?? 0}${champion ? ` with ${champion}` : ''}, ${went}`;
}

function liveWords(r: LiveRow): string {
  if (r.duel) return 'is looking for a 5v5';
  if (r.playing) return `is playing ${inA(r.place)}`;
  return r.place === 'classic' ? 'is waiting for a 5v5' : `is waiting in ${placeName(r.place)}`;
}

const isAction = (r: ChatRow): boolean =>
  r.kind === 'started' || r.kind === 'won' || r.kind === 'played' || r.kind === 'lobby';

// The starts that say nothing any more: the match has its own row since, how
// it went or that it is on right now, or the same person started the same
// game again with nobody in between.
function staleStarts(rows: readonly ChatRow[], live: readonly LiveRow[]): Set<ChatRow> {
  const stale = new Set<ChatRow>();
  const standing = new Map<string, ChatRow>();
  let before: ChatRow | undefined;
  for (const r of rows) {
    const match = `${r.ref} ${r.place}`;
    if (r.kind === 'started') {
      if (before?.kind === 'started' && `${before.ref} ${before.place}` === match)
        stale.add(before);
      standing.set(match, r);
    } else if (r.kind === 'won' || r.kind === 'played') {
      const start = standing.get(match);
      if (start) stale.add(start);
      standing.delete(match);
    }
    before = r;
  }
  for (const l of live) {
    const start = l.duel ? undefined : standing.get(`${l.ref} ${l.place}`);
    if (start) stale.add(start);
  }
  return stale;
}

// The list at one moment, oldest first: a row for each thing written and for
// each match, so that a match merely played is seen as well as one won.
export function shownRows(state: CommonsState, now: number): ShownRow[] {
  const out: ShownRow[] = [];
  const stale = staleStarts(state.rows, state.live);
  type Item = { at: number; row?: ChatRow; live?: LiveRow };
  const items: Item[] = [
    ...state.rows.filter((r) => !stale.has(r)).map((row) => ({ at: row.at, row })),
    ...state.live.map((l) => ({ at: l.at, live: l })),
  ].sort((a, b) => a.at - b.at);
  for (const { row, live: l } of items) {
    if (l) {
      out.push({
        key: `l${l.ref}${l.place}`,
        face: l,
        at: l.at,
        bright: false,
        text: liveWords(l),
        ...(l.mine ? {} : { join: { place: l.place, ...(l.duel ? { duel: true as const } : {}) } }),
      });
      continue;
    }
    if (!row) continue;
    if (isAction(row)) {
      out.push({
        key: `a${row.id}`,
        face: row,
        at: row.at,
        bright: false,
        text: actionWords(row),
      });
      continue;
    }
    const joins = row.place !== undefined && (row.until ?? 0) > now;
    const text =
      row.kind === 'say'
        ? (row.text ?? '')
        : row.kind === 'call'
          ? `wants to play ${placeName(row.place ?? 'classic')}`
          : `joins ${row.to ?? 'in'}`;
    out.push({
      key: `m${row.id}`,
      face: row,
      at: row.at,
      bright: row.kind !== 'answer' || row.to === 'you',
      text,
      ...(joins
        ? {
            join: {
              place: row.place!,
              ...(row.kind === 'call' && !row.mine ? { call: row.id } : {}),
            },
          }
        : {}),
      ...(row.kind !== 'answer' && !row.mine ? { line: row.id } : {}),
    });
  }
  return out;
}

// Until when somebody muted may not write, in the reader's own time.
export function mutedWords(until: number, now: number): string {
  const at = new Date(until);
  const time = at.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  const today = new Date(now).toDateString() === at.toDateString();
  const day = today ? '' : `${at.toLocaleDateString(undefined, { weekday: 'long' })}, `;
  return `You cannot write until ${day}${time}.`;
}
