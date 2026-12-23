// The screen of a Thornfray's game, decided (docs/design/thornfray.md, What
// the screen says): from the round as the page knows it, everything the
// screen says at this moment, and nothing it does not. One panel at the top
// with the only clock; the start's call in its place while the round is
// about to begin; one line at a time in the middle; who took the champion
// down and when it is back; the result while it stands. The labels over the
// goals are ui/fray_goals.ts. Pure, so a test counts the words of every game
// at every moment (tests/fray_words.test.ts); ui/fray_hud.ts draws it.

import type { FraySide, FrayStart } from '../net/fray_wire';
import type { BoutLine } from '../net/thornfray_client';
import type { FrayGame } from '../sim/content/bouts/games';
import type { RoyaleStage } from '../sim/royale/types';
import type { FrayGoal, FrayTone } from './fray_goals';
import { goalText, overtimeText, roundText } from './fray_text';
import type { FrayTold } from './fray_told';
import { clockText, ordinal } from './royale_text';

// The start's call stands this long, ending with the countdown.
export const CALL_S = 3;
// A page that draws its first picture later than this into a round has
// missed the start: no call, the panel at once.
export const CALL_LATE_S = 6;
export const COUNT_LAST_S = 5;
export const HURRY_S = 10;

export interface FrayPanel {
  title: string;
  // The two numbers, or how many are left in their place.
  numbers: {
    mine: string;
    theirs: string;
    // The names under them, each alone: "You", and the best rival's.
    you: string | null;
    rival: string | null;
    // How far each is on the way to the goal, 0 to 1; null with no goal.
    mineShare: number | null;
    theirsShare: number | null;
  } | null;
  left: string | null;
  clock: string;
  hurry: boolean;
  goal: string;
  // The Hunt: the giant's health, whole at 1, in its color, with its name;
  // no name on the viewer's own.
  boss: { name: string | null; share: number; tone: 'mine' | 'theirs' } | null;
  // The small line under the numbers is silent while something large is said.
  quiet: boolean;
}

export interface FrayCall {
  // Null while only the seconds stand, before the call.
  title: string | null;
  line: string | null;
  count: string | null;
  // Where the match stands before a later round: the first three and the
  // viewer, over the whole countdown; null before the first.
  table: readonly FrayStanding[] | null;
}

// A champion in a game of several rounds, by the points it holds.
export interface FrayStanding {
  place: number;
  name: string;
  points: number;
  self: boolean;
}

export interface FrayDown {
  // Who did it, null when nobody did (the ground burned the champion).
  who: string | null;
  championId: string | null;
  text: string;
  // Out for the round, its place under the word.
  place: string | null;
  // The way out of the match while the rest of the round plays: null where
  // the champion comes back.
  leave: string | null;
}

export interface FrayOver {
  text: string;
  tone: FrayTone;
  // What the round paid, in a game of several rounds.
  note: string | null;
}

export interface FrayScreen {
  panel: FrayPanel | null;
  call: FrayCall | null;
  line: {
    text: string;
    sub: string | null;
    also: string | null;
    tone: FrayTone;
    big: boolean;
    about: number | null;
  } | null;
  down: FrayDown | null;
  // The screen's edge burns red: out of the ground, or a hunter burning.
  outside: boolean;
  // The giant is after the viewer: the edge beats.
  chased: boolean;
  over: FrayOver | null;
  goals: readonly FrayGoal[];
}

export interface FrayMoment {
  game: FrayGame;
  start: FrayStart;
  snap: BoutLine | null;
  goals: readonly FrayGoal[];
  // The count that ends the round, null for none.
  scoreTo: number | null;
  // The match clock, the stage, when the countdown ends and when the round
  // does, the champions in.
  time: number;
  stage: RoyaleStage;
  landsAt: number;
  endsAt: number;
  alive: number;
  side: FraySide | null;
  // When the page drew the round's first picture, on the match clock.
  seenAt: number;
  // The own champion: down, when it is back, who did it, out of the ground.
  dead: boolean;
  backAt: number;
  killer: { name: string; championId: string | null } | null;
  outside: boolean;
  // The hunter, and it has caught nobody for too long: its health burns.
  burning: boolean;
  // The Hunt's giant and its health; null while nobody is.
  giant: { unitId: number; name: string; share: number } | null;
  chased: boolean;
  told: FrayTold | null;
}

export const BACK_INSIDE = 'Get back inside';
export const LEAVE = 'Leave';
export const CATCH_SOMEONE = 'Catch someone';

const share = (n: number, of: number | null): number | null =>
  of === null || of <= 0 ? null : Math.max(0, Math.min(1, n / of));

// The seat that holds the most, the viewer's own aside, the earlier seat
// on a tie: its count and name.
export function bestRival(
  start: Pick<FrayStart, 's' | 't'>,
  counts: readonly number[],
): { count: number; name: string } | null {
  let best: { count: number; name: string } | null = null;
  for (const [i, row] of start.t.entries()) {
    if (i === start.s) continue;
    const count = counts[i] ?? 0;
    if (!best || count > best.count) best = { count, name: row[1] };
  }
  return best;
}

// Blue's and red's numbers: the two sides', else the viewer's own and the
// best rival's.
export function frayNumbers(
  m: Pick<FrayMoment, 'game' | 'start' | 'snap' | 'side'>,
): { mine: number; theirs: number; rival: string | null } | null {
  if (m.game.rounds > 1) return null;
  const ss = m.snap?.ss;
  if (ss && m.side !== null) {
    return { mine: ss[m.side], theirs: ss[m.side === 0 ? 1 : 0], rival: null };
  }
  const counts = m.snap?.cs ?? [];
  const best = bestRival(m.start, counts);
  // At nothing everyone is the best rival: no name yet.
  const rival = best && best.count > 0 ? best.name : '';
  return { mine: counts[m.start.s] ?? 0, theirs: best?.count ?? 0, rival };
}

export function secondsLeft(m: Pick<FrayMoment, 'endsAt' | 'time'>): number {
  return Math.max(0, m.endsAt - m.time);
}

// The one bar of The Hunt, there from the first picture to the last: empty
// between two giants.
function bossOf(m: Pick<FrayMoment, 'game' | 'giant' | 'start'>): FrayPanel['boss'] {
  if (m.game.id !== 'hunt') return null;
  if (!m.giant) return { name: null, share: 0, tone: 'theirs' };
  const mine = m.giant.unitId === m.start.t[m.start.s]?.[0];
  return {
    name: mine ? null : m.giant.name,
    share: Math.max(0, Math.min(1, m.giant.share)),
    tone: mine ? 'mine' : 'theirs',
  };
}

// A game of one round plays on past its clock while its lead is shared: the
// two sides level, or each alone the best two.
function levelAtTop(m: Pick<FrayMoment, 'game' | 'snap'>): boolean {
  if (m.game.rounds > 1 || !m.snap) return false;
  const counts = m.snap.ss ?? [...m.snap.cs].sort((a, b) => b - a);
  return counts.length > 1 && counts[0] === counts[1];
}

function panel(m: FrayMoment): FrayPanel {
  const n = frayNumbers(m);
  const left = secondsLeft(m);
  const overtime = left <= 0 && !m.snap?.o && levelAtTop(m);
  return {
    title: overtime ? overtimeText(m.game) : m.game.title,
    numbers: n && {
      mine: String(Math.floor(n.mine)),
      theirs: String(Math.floor(n.theirs)),
      you: n.rival === null ? null : 'You',
      rival: n.rival,
      mineShare: share(n.mine, m.scoreTo),
      theirsShare: share(n.theirs, m.scoreTo),
    },
    left: n ? null : `${m.alive} left`,
    clock: clockText(left),
    hurry: left <= HURRY_S,
    // Past the clock nobody plays to the count any more: the title says it.
    goal: overtime ? '' : goalText(m.game, m.start.b, m.scoreTo),
    boss: bossOf(m),
    quiet: false,
  };
}

export const STANDINGS_TOP = 3;

// The table before a later round: the first three, and the viewer after
// them when further down. A tie goes to the earlier seat.
export function standings(start: Pick<FrayStart, 'b' | 's' | 't'>): FrayStanding[] | null {
  if (start.b === 0) return null;
  const all = start.t
    .map((row, seat) => ({ seat, name: row[1], points: row[5] }))
    .sort((a, b) => b.points - a.points || a.seat - b.seat)
    .map(({ seat, name, points }, i) => {
      const self = seat === start.s;
      return { place: i + 1, name: self ? 'You' : name, points, self };
    });
  return all.filter((s, i) => i < STANDINGS_TOP || s.self);
}

// The countdown and the call at its end, null once the round is under way.
function call(m: FrayMoment): FrayCall | null {
  const counting = m.time < m.landsAt || m.stage === 'drop';
  const from = Math.max(m.seenAt, m.landsAt - CALL_S);
  const late = m.seenAt > m.landsAt + CALL_LATE_S;
  const calling = !late && m.time >= from && m.time < from + CALL_S;
  if (!counting && !calling) return null;
  const seconds = Math.ceil(m.landsAt - m.time);
  const count = counting && seconds > 0 ? String(seconds) : null;
  const table = standings(m.start);
  if (!calling) return { title: null, line: null, count, table };
  const line = m.start.b === 0 ? m.game.line : roundText(m.start.b, m.start.n);
  return { title: m.game.title, line, count, table };
}

function down(m: FrayMoment): FrayDown {
  const who = m.killer?.name ?? null;
  const championId = m.killer?.championId ?? null;
  if (m.game.rounds > 1) {
    const place = m.snap && m.snap.pl > 0 ? ordinal(m.snap.pl) : null;
    return { who, championId, text: 'Out', place, leave: LEAVE };
  }
  const seconds = Math.max(1, Math.ceil(m.backAt - m.time));
  return { who, championId, text: `Back in ${seconds}`, place: null, leave: null };
}

export function over(m: Pick<FrayMoment, 'game' | 'start' | 'snap' | 'side'>): FrayOver | null {
  const o = m.snap?.o;
  if (!o) return null;
  // A round of several ends on the viewer's own place and what it paid: who
  // wins is the match's to say, on the end screen.
  if (m.game.rounds > 1 && m.snap && m.snap.pl > 0) {
    const paid = Math.max(0, m.start.t.length - m.snap.pl);
    return {
      text: ordinal(m.snap.pl),
      tone: m.snap.pl === 1 ? 'mine' : 'none',
      note: `+${paid} ${paid === 1 ? 'point' : 'points'}`,
    };
  }
  const note = null;
  if ('sd' in o) {
    return o.sd === m.side
      ? { text: 'Victory', tone: 'mine', note }
      : { text: 'Defeat', tone: 'theirs', note };
  }
  if (o.w === m.start.s) return { text: 'Victory', tone: 'mine', note };
  return { text: `${m.start.t[o.w]?.[1] ?? 'A rival'} wins`, tone: 'theirs', note };
}

// The panel while something large is said: its small line waits, and the bar
// drops the name the line is saying.
function hushed(p: FrayPanel): FrayPanel {
  return { ...p, quiet: true, boss: p.boss && { ...p.boss, name: null } };
}

export function frayScreen(m: FrayMoment): FrayScreen {
  const base = {
    goals: m.goals,
    line: null,
    down: null,
    outside: false,
    chased: false,
    over: null,
  };
  const done = over(m);
  // Nothing counts any more: what was fought over needs no name.
  if (done) return { ...base, panel: panel(m), call: null, over: done, goals: [] };
  const starting = call(m);
  if (starting) return { ...base, panel: null, call: starting };
  if (m.dead) return { ...base, panel: panel(m), call: null, down: down(m) };
  const left = Math.ceil(secondsLeft(m));
  const counted = left > 0 && left <= COUNT_LAST_S;
  const plain = { sub: null, also: null, big: false, about: null };
  const line = m.outside
    ? { ...plain, text: BACK_INSIDE, tone: 'theirs' as const }
    : m.burning
      ? { ...plain, text: CATCH_SOMEONE, tone: 'theirs' as const }
      : counted
        ? { ...plain, text: String(left), tone: 'none' as const, big: true }
        : m.told
          ? {
              text: m.told.text,
              sub: m.told.sub,
              also: m.told.also,
              tone: m.told.tone,
              big: m.told.big,
              about: m.told.about,
            }
          : null;
  return {
    ...base,
    panel: line?.sub ? hushed(panel(m)) : panel(m),
    call: null,
    line,
    outside: m.outside || m.burning,
    chased: m.chased && !m.outside,
  };
}

// Whether the middle of the screen is taken by something else than a told
// line (ui/fray_told.ts FrayLines).
export function lineHeld(
  s: Pick<FrayScreen, 'call' | 'down' | 'outside' | 'over' | 'line'>,
): boolean {
  return s.call !== null || s.down !== null || s.over !== null || s.outside;
}

// Everything the screen says, for the count of words: the panel, the call,
// the line, the fall, the result, and one word for each goal's label.
export function screenTexts(s: FrayScreen): string[] {
  const p = s.panel;
  return [
    ...(p ? [p.title, p.clock, p.left ?? ''] : []),
    ...(p && !p.quiet ? [p.goal, p.numbers?.you ?? '', p.numbers?.rival ?? ''] : []),
    ...(p?.numbers ? [p.numbers.mine, p.numbers.theirs] : []),
    p?.boss?.name ?? '',
    s.call?.title ?? '',
    s.call?.line ?? '',
    s.call?.count ?? '',
    ...(s.call?.table ?? []).flatMap((row) => [row.name, String(row.points)]),
    s.line?.text ?? '',
    s.line?.sub ?? '',
    s.line?.also ?? '',
    s.down?.who ?? '',
    s.down?.text ?? '',
    s.down?.place ?? '',
    s.down?.leave ?? '',
    s.over?.text ?? '',
    s.over?.note ?? '',
    ...s.goals.map((g) => g.word),
  ].filter((t) => t !== '');
}
