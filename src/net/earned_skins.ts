// Earned skins (CONTEXT.md: Earned skin): the one skin of a champion that is
// locked until it is earned, and the count that earns it. Play the champion:
// its takedowns, in any mode, add up. Pure over Progress, so the server that
// guards the doors and the screens that show the lock cannot disagree.

import { earnedSkinIndex } from '../sim/content/skins';
import type { ChampionProgress, Mode, Progress } from './progress';

// A 5v5 gives a seat about nine takedowns, so the first skin of a person takes
// about six matches on one champion, and each one after it more than twenty.
export const FIRST_SKIN_TAKEDOWNS = 50;
export const SKIN_TAKEDOWNS = 200;

// How many takedowns make one of the count. Where everybody comes back within
// seconds they fall several times faster than in a 5v5.
export const TAKEDOWNS_PER: Readonly<Record<Mode, number>> = {
  classic: 1,
  one_life: 1,
  respawn: 3,
  thornfray: 3,
};

// What one match did to the count, for the end screen.
export interface SkinStep {
  champion: string;
  before: number;
  after: number;
  goal: number;
  // This match earned the skin.
  unlocked: boolean;
  // How many of its takedowns made one of the count, when not each.
  per?: number;
}

export interface SkinProgress {
  takedowns: number;
  goal: number;
  earned: boolean;
}

// A record from before the count existed keeps a best per mode and a number of
// games. The bests were really scored; every other game is taken as half of
// the highest of them, four at most.
function seededTakedowns(c: ChampionProgress): number {
  const bests = Object.entries(c.best ?? {})
    .map(([mode, b]) => Math.floor(b / (TAKEDOWNS_PER[mode as Mode] ?? 1)))
    .filter((b) => b > 0);
  if (!bests.length) return 0;
  const scored = bests.reduce((sum, b) => sum + b, 0);
  const rest = Math.max(0, c.games - bests.length);
  return scored + rest * Math.min(4, Math.floor(Math.max(...bests) / 2));
}

export function takedownsOf(progress: Progress | null | undefined, championId: string): number {
  const c = progress?.champions[championId];
  return c ? (c.takedowns ?? seededTakedowns(c)) : 0;
}

// The champions whose skin is this person's: what is written, whoever has the
// full count, and, while there is none, the champion furthest past the first.
export function earnedSkins(progress: Progress | null | undefined): Set<string> {
  const earned = new Set(progress?.skins ?? []);
  if (!progress) return earned;
  const counts = Object.keys(progress.champions)
    .filter((id) => earnedSkinIndex(id) >= 0)
    .map((id) => [id, takedownsOf(progress, id)] as const);
  for (const [id, n] of counts) if (n >= SKIN_TAKEDOWNS) earned.add(id);
  if (!earned.size) {
    const first = counts
      .filter(([, n]) => n >= FIRST_SKIN_TAKEDOWNS)
      .sort((a, b) => b[1] - a[1])[0];
    if (first) earned.add(first[0]);
  }
  return earned;
}

export function skinProgress(
  progress: Progress | null | undefined,
  championId: string,
): SkinProgress {
  const earned = earnedSkins(progress);
  const mine = earned.has(championId);
  return {
    takedowns: takedownsOf(progress, championId),
    goal: earned.size ? SKIN_TAKEDOWNS : FIRST_SKIN_TAKEDOWNS,
    earned: mine,
  };
}

// The skin a person may wear of the one they asked for: a locked one falls
// back to the default. Every door that takes a skin goes through here.
export function wearableSkin(
  progress: Progress | null | undefined,
  championId: string,
  skin: number,
): number {
  if (skin !== earnedSkinIndex(championId)) return skin;
  return earnedSkins(progress).has(championId) ? skin : 0;
}

// Adds a match's takedowns to a champion. Changes `progress`.
export function countTakedowns(
  progress: Progress,
  championId: string,
  takedowns: number,
  now: number,
  mode: Mode = 'classic',
): SkinStep {
  // What is already theirs is written before the count moves: playing one
  // champion never takes another's skin back.
  progress.skins = [...earnedSkins(progress)];
  const goal = progress.skins.length ? SKIN_TAKEDOWNS : FIRST_SKIN_TAKEDOWNS;
  const before = takedownsOf(progress, championId);
  const per = TAKEDOWNS_PER[mode];
  progress.champions[championId] ??= { games: 0, wins: 0, best: {} };
  const c = progress.champions[championId];
  // What does not make a whole one waits for the next match of the kind.
  const scored = Math.max(0, Math.floor(takedowns) || 0) + (per > 1 ? (c.spare ?? 0) : 0);
  const after = before + Math.floor(scored / per);
  c.takedowns = after;
  if (per > 1) c.spare = scored % per;
  const had = progress.skins.includes(championId);
  progress.skins = [...earnedSkins(progress)];
  const step: SkinStep = {
    champion: championId,
    before,
    after,
    goal,
    unlocked: !had && progress.skins.includes(championId),
    ...(per > 1 ? { per } : {}),
  };
  progress.skinStep = { ...step, at: now };
  return step;
}
