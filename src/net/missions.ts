import type { Mode, Progress } from './progress';
export const DAY = 86_400_000;
export const dayOf = (now: number) => Math.floor(now / DAY);
// Monday, 00:00 UTC
export const weekOf = (now: number) => Math.floor((dayOf(now) + 3) / 7);
export const FRAMES = {
  bronze: 'Vanguard',
  daybreak: 'Daybreak',
  prism: 'Prism',
  tide: 'Tidecaller',
  aurora: 'Aurora',
  solar: 'Sunseeker',
  crown: 'Crown of the Orchard',
};
export type Frame = keyof typeof FRAMES;
export interface MissionState {
  day: number;
  week: number;
  games: number;
  takedowns: number;
  wins: number;
  weekStars: number;
  weekendModes: Mode[];
  stars: number;
  frames: Frame[];
  equipped?: Frame;
}
export function missionsAt(saved: MissionState | undefined, now: number): MissionState {
  const day = dayOf(now),
    week = weekOf(now);
  return {
    day,
    week,
    games: 0,
    takedowns: 0,
    wins: 0,
    ...(saved?.day === day ? saved : {}),
    weekendModes: saved?.week === week ? [...(saved.weekendModes ?? [])] : [],
    weekStars: saved?.week === week ? saved.weekStars : 0,
    stars: saved?.stars ?? 0,
    frames: [...(saved?.frames ?? [])],
    equipped: saved?.equipped,
  };
}
export function daily(state: MissionState) {
  return [
    { label: 'Finish a match', value: state.games, target: 1 },
    { label: 'Get 10 takedowns', value: state.takedowns, target: 10 },
    { label: 'Win a match', value: state.wins, target: 1 },
  ];
}
export const WEEKLY_GOAL = 5;

// Two distinct UTC days, even months apart. Reuse the last completion
// already saved for the result, without recording a visit history.
export function daybreak(progress: Progress, now: number) {
  if (progress.missions?.frames.includes('daybreak')) return { days: 2, ready: false };
  if (!progress.last) return { days: 0, ready: false };
  return { days: 1, ready: dayOf(progress.last.at) < dayOf(now) };
}

export function daybreakGoal(progress: Progress, now: number): string | null {
  const { days, ready } = daybreak(progress, now);
  if (days === 2) return null;
  if (ready) return 'Finish a public match today for the Daybreak frame';
  return days === 0
    ? 'Daybreak · Finish public matches on two UTC days'
    : 'Daybreak · Finish another public match on a later UTC day';
}
