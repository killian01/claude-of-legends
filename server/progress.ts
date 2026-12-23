import { countTakedowns } from '../src/net/earned_skins';
import {
  daily,
  daybreak,
  type Frame,
  type MissionState,
  missionsAt,
  WEEKLY_GOAL,
} from '../src/net/missions';
import type { Mode, Progress } from '../src/net/progress';
import { weekend } from '../src/net/season';
import { PRISM_GOAL, type SoloCrestAward, soloCrests } from '../src/net/solo_crests';
import type { FrayGameId } from '../src/sim/content/bouts/games';
import { CHAMPIONS } from '../src/sim/content/champions';
import type { MatchRecord } from './records';
import { playedByHand, seatWay } from './ways';

export interface Finish {
  champion: string;
  mode: Mode;
  // A Thornfray's game.
  game?: FrayGameId;
  won: boolean;
  takedowns: number;
  kills?: number;
  assists?: number;
  points: number;
  // Takedowns the skin count does not have yet, when part of them was counted
  // as the seat was left (server/skin_count.ts). Absent, all of them.
  uncounted?: number;
}

// Seed existing accounts once, before the next match enters the log.
export function history(records: readonly MatchRecord[], owner: number): Progress {
  const progress: Progress = { champions: {} };
  if (owner < 0) return progress;
  for (const match of records) {
    const row = match.players.find((p) => p.accountId === owner && playedByHand(seatWay(match, p)));
    if (!row || !Object.hasOwn(CHAMPIONS, row.championId)) continue;
    progress.champions[row.championId] ??= { games: 0, wins: 0, best: {} };
    const c = progress.champions[row.championId]!;
    c.games++;
    if (row.team === match.winner) c.wins++;
    milestones(progress, row.team === match.winner, row.kills, row.assists);
    c.best.classic = Math.max(c.best.classic ?? 0, row.kills + row.assists);
    c.takedowns = (c.takedowns ?? 0) + row.kills + row.assists;
  }
  return progress;
}

// An early exit keeps the cosmetic. Never synthesize a played match, rank,
// public milestone, star or best from a single takedown.
export function earnSoloCrest(
  progress: Progress,
  championId: string,
  now: number,
): SoloCrestAward | undefined {
  if (!Object.hasOwn(CHAMPIONS, championId)) return;
  const earned = soloCrests(progress);
  if (earned.includes(championId)) return;
  earned.push(championId);
  progress.soloCrests = earned;
  const count = earned.length;
  if (count === PRISM_GOAL && !progress.missions?.frames.includes('prism')) {
    const state = missionsAt(progress.missions, now);
    unlock(state, 'prism');
    progress.missions = state;
    return { championId, count, prism: true };
  }
  return { championId, count };
}

export function complete(progress: Progress, match: Finish, now: number): void {
  const { champion, mode, takedowns, points } = match;
  if (!Object.hasOwn(CHAMPIONS, champion)) return;
  // Before this match enters games and bests, which seed the count of a
  // record older than it.
  countTakedowns(progress, champion, match.uncounted ?? takedowns, now, mode);
  const c = progress.champions[champion]!;
  c.games++;
  if (match.won) c.wins++;
  const previous = c.best[mode] ?? 0;
  c.best[mode] = Math.max(previous, takedowns);
  const returned = daybreak(progress, now).ready;
  const stars = awardMissions(progress, match, now);
  const earned = milestones(progress, match.won, match.kills, match.assists);
  if (returned && progress.missions) {
    unlock(progress.missions, 'daybreak');
    earned.push('Daybreak frame unlocked');
  }
  progress.last = {
    stars,
    champion,
    mode,
    at: now,
    points,
    earned,
    record: previous > 0 && takedowns > previous,
  };
}

function awardMissions(progress: Progress, match: Finish, now: number) {
  const state = missionsAt(progress.missions, now);
  const completed = () => daily(state).filter((m) => m.value >= m.target).length;
  const before = completed();
  state.games++;
  state.takedowns += match.takedowns;
  if (match.won) state.wins++;
  const earned = completed() - before;
  state.stars += earned;
  state.weekStars += earned;
  if (state.stars >= 1) unlock(state, 'bronze');
  if (state.stars >= 10) unlock(state, 'tide');
  if (state.weekStars >= WEEKLY_GOAL) unlock(state, 'aurora');
  if (weekend(now) && !state.weekendModes.includes(match.mode)) {
    state.weekendModes.push(match.mode);
    if (state.weekendModes.length >= 2) unlock(state, 'solar');
  }
  progress.missions = state;
  return earned;
}

export function unlock(state: MissionState, frame: Frame): void {
  if (state.frames.includes(frame)) return;
  state.frames.push(frame);
  if (!state.equipped) state.equipped = frame;
}

function milestones(progress: Progress, won: boolean, kills = 0, assists = 0) {
  progress.milestones ??= [];
  const earned: string[] = [];
  for (const label of [
    won ? 'First victory' : '',
    kills ? 'First kill' : '',
    assists ? 'First assist' : '',
  ]) {
    if (label && !progress.milestones.includes(label)) {
      progress.milestones.push(label);
      earned.push(label);
    }
  }
  return earned;
}
