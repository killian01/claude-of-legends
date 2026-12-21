// The map, fog, combat and scoreboard indices always use real team IDs.
// Only the presentation uses these slots, including in a two-team game.
import type { TeamId } from '../sim/types';

export const TEAM_TINT = [0x4a7dd6, 0xd65c5c] as const;

export function teamLook(team: TeamId, viewerTeam: TeamId): 0 | 1 {
  return team === viewerTeam ? 0 : 1;
}

export function teamClass(team: TeamId, viewerTeam: TeamId): 'blue' | 'red' {
  return teamLook(team, viewerTeam) === 0 ? 'blue' : 'red';
}
