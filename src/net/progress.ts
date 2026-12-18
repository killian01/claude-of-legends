import type { ScoreRow } from '../sim/types';
import type { MissionState } from './missions';

export type Mode = 'classic' | 'respawn' | 'one_life' | 'thornfray';

export interface ChampionProgress {
  games: number;
  wins: number;
  best: Partial<Record<Mode, number>>;
}

export interface Progress {
  missions?: MissionState;
  milestones?: string[];
  champions: Record<string, ChampionProgress>;
  last?: {
    champion: string;
    mode: Mode;
    record: boolean;
    earned?: string[];
    at: number;
    points: number;
    stars: number;
  };
}

// The highest participation on the winning team, with fewer deaths breaking a tie.
// No award for a scoreless match. A real tie shares the medal.
export function medal(rows: readonly ScoreRow[], self: ScoreRow, won: boolean): string | null {
  const team = rows.filter((r) => r.team === self.team);
  const involved = self.kills + self.assists;
  if (!involved) return null;
  if (
    won &&
    team.every(
      (r) =>
        r.kills + r.assists < involved ||
        (r.kills + r.assists === involved && r.deaths >= self.deaths),
    )
  )
    return 'MVP';
  if (self.assists > 0 && team.every((r) => r.assists <= self.assists)) return 'Most assists';
  if (self.kills > 0 && team.every((r) => r.kills <= self.kills)) return 'Most kills';
  if (!self.deaths) return 'Undefeated';
  return null;
}

export async function fetchProgress(): Promise<Progress | null> {
  try {
    const res = await fetch('/api/progress', { credentials: 'same-origin' });
    return res.ok ? ((await res.json()) as Progress) : null;
  } catch {
    return null;
  }
}
