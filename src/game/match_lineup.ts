import { houseSeats } from '../sim/content/bots/house';
import { CHAMPIONS, homeLane } from '../sim/content/champions';
import type { HeldSeat } from '../sim/fill';
import { assignLanes } from '../sim/lanes';
import type { LanePreference } from '../sim/playbook/types';
import { Rng } from '../sim/rng';
import type { ScoreRow } from '../sim/types';
import { type PracticeBots, practiceOpponents } from './practice_bots';

export interface LineupSeat {
  championId: string;
  name?: string;
  lane?: LanePreference;
  self?: boolean;
}
export interface Lineup {
  allies: LineupSeat[];
  rivals: LineupSeat[];
}

// Draw once, before the terrain request. The sim uses these same house seats.
export function practiceLineup(seed: number, pick: HeldSeat, bots: PracticeBots) {
  const rng = new Rng(seed);
  const allies = bots === 'range' ? [] : houseSeats([pick], rng);
  const rivals = bots === 'range' ? [] : practiceOpponents(houseSeats([], rng), bots);
  const team: HeldSeat[] = [pick, ...allies];
  const lanes = assignLanes(
    team.map((seat) => ({
      home: homeLane(CHAMPIONS[seat.championId]?.role ?? seat.role),
      prefer: seat.lane ? [seat.lane] : null,
    })),
  );
  const lineup: Lineup = {
    allies: team.map((seat, i) => ({
      championId: seat.championId,
      self: i === 0,
      ...(bots === 'range' ? {} : { lane: lanes[i] ?? 'jungle' }),
    })),
    rivals,
  };
  return { allies, rivals, lineup };
}

export function onlineLineup(
  rows: readonly ScoreRow[],
  selfId: number,
  team: number,
  lane: LanePreference | null,
): Lineup {
  const result: Lineup = { allies: [], rivals: [] };
  for (const row of rows) {
    const self = row.unitId === selfId;
    (row.team === team ? result.allies : result.rivals).push({
      championId: row.championId,
      name: row.name,
      self,
      ...(self ? { lane: lane ?? 'jungle' } : {}),
    });
  }
  return result;
}
