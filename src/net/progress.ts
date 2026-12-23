import type { ScoreRow } from '../sim/types';
import type { SkinStep } from './earned_skins';
import type { MissionState } from './missions';

export type Mode = 'classic' | 'respawn' | 'one_life' | 'thornfray';

export interface ChampionProgress {
  games: number;
  wins: number;
  best: Partial<Record<Mode, number>>;
  // The count toward the champion's earned skin, over every mode, and what is
  // left over where several takedowns make one (src/net/earned_skins.ts).
  takedowns?: number;
  spare?: number;
}

// A transient hint for this owner's disconnected Solo seat. It never
// becomes part of saved progression or of a match invitation.
export interface SoloResume {
  ticket: string;
  championId: string;
  remainingMs: number;
}

// Declare intent before a new socket can take over another tab. The ticket
// travels in hello, never in the handshake URL or protocol name.
export const SOLO_RESUME_PROTOCOL = 'col-solo-resume';
export const SOLO_RESUME_GONE = 4410;
export const SOLO_INVITE_PROTOCOL = 'col-solo-invite';
export const SOLO_HOST_PROTOCOL = 'col-solo-host';
export const SOLO_INVITE_BUSY = 4411;

export interface Progress {
  soloResume?: SoloResume;
  // One cosmetic per released champion with a personal Solo Respawn kill.
  soloCrests?: string[];
  missions?: MissionState;
  milestones?: string[];
  champions: Record<string, ChampionProgress>;
  // The champions whose earned skin is this owner's, and what the last match
  // did to the count.
  skins?: string[];
  skinStep?: SkinStep & { at: number };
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
