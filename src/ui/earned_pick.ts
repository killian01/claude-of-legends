// What a screen says about an earned skin (CONTEXT.md: Earned skin): locked
// or not, how far the count is, and how to get it. Pure over Progress; the
// count itself is src/net/earned_skins.ts, which the server's doors share.

import { skinProgress, wearableSkin } from '../net/earned_skins';
import type { Progress } from '../net/progress';
import { earnedSkinIndex, SKINS } from '../sim/content/skins';

export interface EarnedState {
  index: number;
  name: string;
  locked: boolean;
  takedowns: number;
  goal: number;
}

export function earnedState(
  progress: Progress | null | undefined,
  championId: string,
): EarnedState | null {
  const index = earnedSkinIndex(championId);
  const def = index < 0 ? undefined : SKINS[championId]?.[index];
  if (!def) return null;
  const { takedowns, goal, earned } = skinProgress(progress, championId);
  return { index, name: def.name, locked: !earned, takedowns: Math.min(takedowns, goal), goal };
}

export function takedownWords(
  state: Pick<EarnedState, 'takedowns' | 'goal'> & { per?: number },
): string {
  const count = `${state.takedowns} / ${state.goal}`;
  return state.per ? `${count} (${state.per} for 1)` : `${count} takedowns`;
}

export function howToEarn(championName: string): string {
  return `Play ${championName} to earn it.`;
}

// The skin a match is asked with while a locked one is on the turning body:
// the last one picked that can be worn.
export function skinToPlay(
  progress: Progress | null | undefined,
  championId: string,
  shown: number,
  worn: number,
): number {
  return wearableSkin(progress, championId, shown) === shown
    ? shown
    : wearableSkin(progress, championId, worn);
}

// What the end of a match shows for the champion just played.
export interface SkinReward {
  index: number;
  name: string;
  // The count before this match and after it, and what earns the skin.
  from: number;
  to: number;
  goal: number;
  // This match earned it; `stamp` tells one such match from another.
  unlocked: boolean;
  stamp: number;
  // How many takedowns made one of the count, when not each.
  per?: number;
}

// How long a match's step is still this match's.
const FRESH_MS = 120_000;

export function freshStep(
  progress: Progress | null | undefined,
  championId: string,
  now: number,
): NonNullable<Progress['skinStep']> | null {
  const step = progress?.skinStep;
  return step && step.champion === championId && Math.abs(now - step.at) < FRESH_MS ? step : null;
}

// Null when there is nothing to show: no such skin, or one already worn by
// right before this match.
export function skinReward(
  progress: Progress | null | undefined,
  championId: string,
  now: number,
): SkinReward | null {
  const state = earnedState(progress, championId);
  if (!state) return null;
  const step = freshStep(progress, championId, now);
  if (!state.locked && !step?.unlocked) return null;
  const goal = step?.goal ?? state.goal;
  return {
    index: state.index,
    name: state.name,
    from: Math.min(step?.before ?? state.takedowns, goal),
    to: Math.min(step?.after ?? state.takedowns, goal),
    goal,
    unlocked: step?.unlocked === true,
    ...(step?.per ? { per: step.per } : {}),
    stamp: step?.at ?? 0,
  };
}
