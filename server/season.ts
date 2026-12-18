import { type Season, seasonAt } from '../src/net/season';
import type { MatchRecord } from './records';

// Quarterly standings are separate from lifetime Elo. Only rated hand seats count.
export function standings(
  records: readonly MatchRecord[],
  owner: number,
  now: number,
  nameOf: (id: number) => string | undefined,
): Season {
  const { ends, title } = seasonAt(now);
  const entries = seasonTotals(records, now);
  const sorted = [...entries.values()].sort(
    (a, b) => b.wins - a.wins || a.games - b.games || a.id - b.id,
  );
  const result: Season = { title, ends, top: [] };
  let rank = 0;
  for (const [i, row] of sorted.entries()) {
    const previous = sorted[i - 1];
    if (previous?.wins !== row.wins || previous.games !== row.games) rank = i + 1;
    if (i >= 10 && row.id !== owner) continue;
    const name = nameOf(row.id);
    if (!name) continue;
    const line = { rank, name, wins: row.wins, games: row.games };
    if (row.id === owner) result.mine = line;
    if (i < 10) result.top.push(line);
  }
  return result;
}

export function seasonTotals(records: readonly MatchRecord[], now: number) {
  const { start } = seasonAt(now);
  const entries = new Map<number, { id: number; games: number; wins: number }>();
  for (const match of records) {
    if (match.at < start || match.at > now || !match.rated || match.queue) continue;
    for (const seat of match.players) {
      if (!seat.accountId || seat.way || seat.ratingDelta === undefined) continue;
      const id = seat.accountId;
      const row = entries.get(id) ?? { id, games: 0, wins: 0 };
      row.games++;
      if (seat.team === match.winner) row.wins++;
      entries.set(id, row);
    }
  }
  return entries;
}
