export interface Standing {
  name: string;
  games: number;
  wins: number;
  rank: number;
}
export interface Season {
  title: string;
  ends: number;
  top: Standing[];
  mine?: Standing;
}
export const RANKED_GOAL = 3;

export function seasonAt(now: number) {
  const d = new Date(now),
    year = d.getUTCFullYear(),
    q = Math.floor(d.getUTCMonth() / 3);
  return {
    title: `Season ${year} · Q${q + 1}`,
    start: Date.UTC(year, q * 3, 1),
    ends: Date.UTC(year, q * 3 + 3, 1),
  };
}

export function weekend(now: number): boolean {
  const day = new Date(now).getUTCDay();
  return day === 6 || day === 0;
}
