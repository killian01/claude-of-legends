// The battle royale's end screen, decided (ADR 0031): what it says once a
// person is out for good or the match is over, built from the result the
// server sends them (RoyaleResult, src/net/royale_wire.ts). The place,
// the takedowns, who won, the top of the ranking with a bot mark on every
// bot, and the three ways on: the same rule set again, the other one, and
// home. Respawn counts a drop-in from their landing, says how close the
// seat above was and the best the line kept; and what the end plays
// (royaleSting). In Crews (ADR 0034) the place is the crew's among the
// crews, the lines say what the crew scored and which crew won, and the
// rows are the top crews, the viewer's own crew marked. Pure;
// ui/royale_hud.ts draws it.

import type { PostMatchAction } from '../game/flow';
import type { RoyaleResult } from '../net/royale_wire';
import type { GoalModel } from './royale_goal';
import { nextMatchNote } from './royale_goal_lines';
import { graftNames } from './royale_grafts';
import { otherVariant, royaleMode } from './royale_modes';
import { assistsText, clockText, ordinal, placeText, takedownsText } from './royale_text';

// One life shows its top five; Respawn its final ranking, this far down.
export const ONE_LIFE_TOP = 5;
export const RESPAWN_TOP = 10;

export interface RoyaleEndRow {
  place: number;
  name: string;
  championId: string;
  score: number;
  bot: boolean;
  // The viewer's own line, when it is among the rows.
  self: boolean;
}

export interface RoyaleEndModel {
  title: string;
  // Gold for a win, plain otherwise.
  won: boolean;
  // Under the title: the place when the title does not say it, the
  // takedowns, and who won; Respawn's also the time held, the near miss,
  // the best and a drop-in's whole-match place.
  lines: string[];
  heading: string;
  rows: RoyaleEndRow[];
  // The Grafts taken this match, in order (CONTEXT.md: Graft); null for
  // none.
  grafts: string | null;
  // Respawn's goal across matches (ui/royale_goal.ts): the bar from the
  // last level to the next; null in One life or when the seat banks no
  // points.
  goal: GoalModel | null;
  again: string;
  // Under Respawn's Play the next match, the points the goal's next level
  // still wants ("30 points to Level 4"); null without a goal.
  againNote: string | null;
  other: string;
  home: string;
}

// What the card reads off this screen rather than the result: the own
// scoreboard row's assists, the best Respawn tally the line kept before
// this match (cardBest; 0 before the first), and the goal: the line's
// points climbed as levels, this match's in them (absent when the seat
// banks none).
export interface RoyaleEndMine {
  assists: number;
  best: number;
  goal?: GoalModel | null;
}

const whole = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.round(v)) : null;

// The standing since the recipient landed, when the result carries a
// readable one (an older server sends none).
function windowOf(r: RoyaleResult): { rank: number; of: number; score: number } | null {
  const w = r.window as Partial<Record<'rank' | 'of' | 'score', unknown>> | undefined;
  if (typeof w !== 'object' || w === null) return null;
  const rank = whole(w.rank);
  const of = whole(w.of);
  const score = whole(w.score);
  return rank !== null && rank >= 1 && of !== null && score !== null ? { rank, of, score } : null;
}

// The personal best and replay target exclude stand-in points.
export function respawnTally(r: RoyaleResult): number {
  const raw = windowOf(r)?.score ?? r.score;
  const credit = r.creditedScore;
  return r.v === 'respawn' &&
    !r.crew &&
    typeof credit === 'number' &&
    Number.isSafeInteger(credit) &&
    credit >= 0 &&
    credit <= raw
    ? credit
    : raw;
}

// Only a voluntary replay takes a target along. A drop-in compares the
// score earned in this seat, including any double-score takedowns.
export function scoreToBeat(action: PostMatchAction, result: RoyaleResult | null): number | null {
  if (action !== 'again' || result?.v !== 'respawn' || result.crew) return null;
  return whole(respawnTally(result));
}

function playAgain(result: RoyaleResult): string {
  const score = scoreToBeat('again', result);
  if (score === null) return 'Play again';
  const action = result.rematch ? 'Play solo' : 'Play again';
  return score === 0 ? `${action} · Get a takedown` : `${action} · Score ${score + 1}`;
}

// Respawn's best the card stands on (ADR 0033): the one the line kept
// before this match, as the server sends it, else the browser's cache of
// it (game/settings.ts royaleBest) for a server that sent none. Whole.
export function cardBest(r: RoyaleResult, cached: number): number {
  const sent = r.bestBefore;
  if (typeof sent === 'number' && Number.isFinite(sent) && sent >= 0) return Math.round(sent);
  return whole(cached) ?? 0;
}

// Respawn's lines, in order: what the seat did and in how long, the near
// miss, the best the line kept, who won, and for a drop-in the whole
// match's place.
function respawnLines(r: RoyaleResult, mine: RoyaleEndMine, won: boolean): string[] {
  const w = windowOf(r);
  const raw = w?.score ?? r.score;
  const tally = respawnTally(r);
  const lines: string[] = [];
  const assists = whole(mine.assists) ?? 0;
  const held = whole(r.held);
  const did =
    assists > 0 ? `${takedownsText(tally)} and ${assistsText(assists)}` : takedownsText(tally);
  if (raw !== tally)
    lines.push(`Your score · ${tally} of ${raw} · Bot scored ${raw - tally} while away`);
  else lines.push(held !== null ? `${did} in ${clockText(held)}` : did);
  const by = whole(r.gap?.by);
  const above = (w?.rank ?? r.place) - 1;
  if (!won && by !== null && by >= 1 && above >= 1) {
    const short = by === 1 ? 'One takedown' : takedownsText(by);
    // Landed ranks can skip places when several seats share a score.
    lines.push(w ? `Next higher score was ${raw + by}` : `${short} short of ${ordinal(above)}`);
  }
  const best = whole(mine.best) ?? 0;
  if (best > 0 && tally > best) lines.push(`A new best: ${takedownsText(tally)}`);
  else if (best > tally) lines.push(`Your best: ${takedownsText(best)}`);
  if (!won) {
    if (r.winner === null) lines.push('The match goes on without you.');
    else lines.push(`${r.winner} won with ${takedownsText(r.top[0]?.score ?? 0)}`);
  }
  if (w && !won) lines.push(`Whole match: ${placeText(r.place, r.of)}`);
  return lines;
}

// The first button enters again with the same pick: One life's Play again,
// Respawn's Play the next match, which drops into the match kept running
// for drop-ins (server/royale_service.ts), the champion arriving fresh.
// Respawn's title is the place since the seat landed for a drop-in, the
// whole match's otherwise.
export function royaleEnd(
  r: RoyaleResult,
  mine: RoyaleEndMine = { assists: 0, best: 0 },
): RoyaleEndModel {
  if (r.crew) return crewEnd(r, r.crew, mine);
  const oneLife = r.v === 'one_life';
  const won = r.place === 1;
  const w = windowOf(r);
  const goal = oneLife ? null : (mine.goal ?? null);
  const title = won
    ? oneLife
      ? 'Last one standing'
      : 'Most takedowns'
    : !oneLife && w
      ? `${ordinal(w.rank)} since you landed`
      : `You placed ${placeText(r.place, r.of)}`;
  const lines: string[] = [];
  if (!oneLife) lines.push(...respawnLines(r, mine, won));
  else if (won) lines.push(`${ordinal(1)} of ${r.of}, ${takedownsText(r.score)}`);
  else {
    lines.push(takedownsText(r.score));
    if (r.winner === null) lines.push('The match goes on without you.');
    else lines.push(`${r.winner} is the last one standing.`);
  }
  const shown = r.top.slice(0, oneLife ? ONE_LIFE_TOP : RESPAWN_TOP);
  const rows = shown.map((t, i) => ({
    place: i + 1,
    name: t.name,
    championId: t.championId,
    score: t.score,
    bot: t.bot,
    self: i + 1 === r.place,
  }));
  return {
    title,
    won,
    lines,
    heading: oneLife ? 'The top five' : 'The final ranking',
    rows,
    grafts: r.grafts && r.grafts.length > 0 ? `Grafts: ${graftNames(r.grafts).join(', ')}` : null,
    goal,
    again: playAgain(r),
    againNote: nextMatchNote(goal),
    other: `Try ${royaleMode(otherVariant(r.v)).title}`,
    home: 'Back home',
  };
}

// A crew's names, "Pinetinder, Ash and Moss".
export function namesText(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

// The end in Crews: the crew's place among the crews, what the seat and its
// crew scored, the crew that won, and the top crews.
function crewEnd(
  r: RoyaleResult,
  crew: NonNullable<RoyaleResult['crew']>,
  mine: RoyaleEndMine,
): RoyaleEndModel {
  const oneLife = r.v === 'one_life';
  const won = r.place === 1;
  const goal = oneLife ? null : (mine.goal ?? null);
  const title = won
    ? oneLife
      ? 'Last crew standing'
      : 'Your crew wins'
    : `Your crew placed ${placeText(r.place, r.of)}`;
  const lines: string[] = [];
  const assists = whole(mine.assists) ?? 0;
  const own =
    assists > 0 ? `${takedownsText(r.score)} and ${assistsText(assists)}` : takedownsText(r.score);
  const held = whole(r.held);
  lines.push(`You: ${held !== null && !oneLife ? `${own} in ${clockText(held)}` : own}`);
  lines.push(`Your crew: ${takedownsText(whole(crew.score) ?? 0)}`);
  if (!oneLife) {
    const best = whole(mine.best) ?? 0;
    if (best > 0 && r.score > best) lines.push(`A new best: ${takedownsText(r.score)}`);
    else if (best > r.score) lines.push(`Your best: ${takedownsText(best)}`);
  }
  if (!won) {
    const winners = namesText(crew.winners);
    if (winners === '') lines.push('The match goes on without your crew.');
    else if (oneLife) lines.push(`${winners} are the last crew standing.`);
    else lines.push(`${winners} won with ${takedownsText(whole(crew.winnerScore) ?? 0)}`);
  }
  const rows = r.top.map((t, i) => ({
    place: t.cr ?? i + 1,
    name: t.name,
    championId: t.championId,
    score: t.score,
    bot: t.bot,
    self: (t.cr ?? i + 1) === r.place,
  }));
  return {
    title,
    won,
    lines,
    heading: 'The top crews',
    rows,
    grafts: r.grafts && r.grafts.length > 0 ? `Grafts: ${graftNames(r.grafts).join(', ')}` : null,
    goal,
    again: oneLife ? 'Play again' : 'Play the next match',
    againNote: nextMatchNote(goal),
    other: `Try ${royaleMode(otherVariant(r.v)).title}`,
    home: 'Back home',
  };
}

// What the end plays, the sting and the voice: One life a victory for the
// last one standing and a defeat for everyone else. Respawn a victory for
// the most takedowns or a top three since landing, a defeat only for a
// whole match in the bottom half, and nothing in between. A drop-in is
// never told they lost: they came in late against a field that had been
// scoring for minutes, and a defeat would end their match on a loss
// they had no fair chance against.
export function royaleSting(r: RoyaleResult): 'victory' | 'defeat' | null {
  if (r.v === 'one_life') return r.place === 1 ? 'victory' : 'defeat';
  const w = windowOf(r);
  if (r.place === 1 || (w !== null && w.rank <= 3)) return 'victory';
  if (w !== null) return null;
  return r.place > r.of / 2 ? 'defeat' : null;
}
