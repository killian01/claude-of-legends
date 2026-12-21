import { CHAMPION_LIST } from '../sim/content/champions';
import type { Progress } from './progress';

export const PRISM_GOAL = 3;

export interface SoloCrestAward {
  championId: string;
  count: number;
  prism?: true;
}

const roster = new Set(CHAMPION_LIST.map((c) => c.id));

// The order also gives the collection a stable order between visits.
// Never count missing champions or duplicates toward the portrait frame.
export function soloCrests(progress: Progress | null): string[] {
  const saved = progress?.soloCrests;
  if (!Array.isArray(saved)) return [];
  return [...new Set(saved.filter((id) => roster.has(id)))];
}
