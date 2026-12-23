// What the Commons shows (CONTEXT.md): the rows of its one list, from what
// the server answered. Pure, no DOM: which rows there are and in what order,
// what each says, what folds into one, and what can be joined.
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

function resultWords(r: ChatRow): { rank: number; text: string }[] {
  const place = r.place ?? 'classic';
  if (r.kind === 'started') return [{ rank: 6, text: `started ${inA(place)}` }];
  if (r.mark === 'first') return [{ rank: 0, text: `first victory in ${inA(place)}` }];
  const out: { rank: number; text: string }[] = [];
  if (r.kind === 'won') out.push({ rank: 3, text: `won ${inA(place)}` });
  if (r.mark === 'best') {
    const champion = CHAMPIONS[r.champion ?? '']?.name.split(',')[0];
    out.push({ rank: 1, text: `new best: ${r.n ?? 0}${champion ? ` with ${champion}` : ''}` });
  } else if (r.mark) out.push({ rank: 2, text: `earned ${r.mark}` });
  if (out.length === 0) out.push({ rank: 5, text: `played ${inA(place)}` });
  return out;
}

// What a run of one person's actions says, the rarest first, two at most.
function runWords(run: readonly ChatRow[]): string {
  const said = new Map<string, { rank: number; place: Place; times: number }>();
  for (const r of run) {
    for (const w of r.kind === 'lobby' ? [{ rank: 4, text: 'opened a lobby' }] : resultWords(r)) {
      const before = said.get(w.text);
      // The last best is the best one: an older one says nothing more.
      if (w.rank === 1) for (const [text, s] of said) if (s.rank === 1) said.delete(text);
      said.set(w.text, {
        rank: w.rank,
        place: r.place ?? 'classic',
        times: (before?.times ?? 0) + 1,
      });
    }
  }
  let all = [...said].map(([text, s]) => ({ text, ...s }));
  // How it went says more than that it began.
  if (all.some((w) => w.rank < 6)) all = all.filter((w) => w.rank < 6);
  // A run of wins, or of matches, is counted rather than listed.
  for (const [rank, many] of [
    [3, 'won'],
    [5, 'played'],
    [6, 'started'],
  ] as const) {
    const same = all.filter((w) => w.rank === rank);
    const times = same.reduce((n, w) => n + w.times, 0);
    if (times < 2) continue;
    const where = new Set(same.map((w) => w.place));
    const text = `${many} ${times} matches${where.size === 1 ? ` in ${placeName(same[0]!.place)}` : ''}`;
    all.splice(0, all.length, ...all.filter((w) => w.rank !== rank), {
      text,
      place: same[0]!.place,
      rank,
      times: 1,
    });
  }
  all.sort((a, b) => a.rank - b.rank);
  // Something to tell leaves the matches merely played out.
  const best = all.filter((w) => w.rank < 5);
  return (best.length > 0 ? best : all)
    .slice(0, 2)
    .map((w) => w.text)
    .join(', ');
}

function liveWords(r: LiveRow): string {
  if (r.duel) return 'is looking for a 5v5';
  if (r.playing) return `is playing ${inA(r.place)}`;
  return r.place === 'classic' ? 'is waiting for a 5v5' : `is waiting in ${placeName(r.place)}`;
}

const isAction = (r: ChatRow): boolean =>
  r.kind === 'started' || r.kind === 'won' || r.kind === 'played' || r.kind === 'lobby';

// The list at one moment, oldest first.
export function shownRows(state: CommonsState, now: number): ShownRow[] {
  const out: ShownRow[] = [];
  const live = [...state.live];
  type Item = { at: number; row?: ChatRow; live?: LiveRow };
  const items: Item[] = [
    ...state.rows.map((row) => ({ at: row.at, row })),
    ...live.map((l) => ({ at: l.at, live: l })),
  ].sort((a, b) => a.at - b.at);
  let run: ChatRow[] = [];
  const close = (): void => {
    const last = run.at(-1);
    if (last)
      out.push({
        key: `a${run[0]!.id}`,
        face: last,
        at: last.at,
        bright: false,
        text: runWords(run),
      });
    run = [];
  };
  for (const { row, live: l } of items) {
    const ref = (row ?? l)!.ref;
    if (run.length > 0 && (run[0]!.ref !== ref || !row || !isAction(row))) {
      // What somebody does now says more than what they did just before.
      if (l && run[0]!.ref === ref) run = [];
      else close();
    }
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
      run.push(row);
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
  close();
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
