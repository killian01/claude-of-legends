// A reconnect's way back into its 5v5 (the socket's hello): the seat a
// dropped connection left to its bot comes back to the account, the bot
// stands aside, and the match is no longer abandoned. The caller sends the
// match_start this returns, with the match's own payloads, and tells the
// team.
//
// A held seat whose match is gone, or already has its winner, is spent and
// gives nothing back, so the caller goes on to the other modes' rejoins as
// if no seat were held: a new session (Back to the private lobby, a reload
// on the end screen) is never pulled back into a match that is over.

import type { TeamId } from '../src/sim/types';
import type { HeldSeat, RejoinRegistry } from './rejoin';

// A held seat belongs to the account, even when the new socket loaded
// another map. Keep the reservation until it opens the right screen.
// The order matches the socket handler, which asks the 5v5 first.
export function rejoinNotice(screen: unknown, classic: boolean, royale: boolean): string | null {
  if (screen !== 'classic' && screen !== 'royale' && screen !== 'spectate') return null;
  if (classic)
    return screen === 'classic' ? null : 'Your 5v5 seat is waiting. Choose 5v5 to return.';
  if (royale && screen !== 'royale') {
    return 'Your Battle Royale seat is waiting. Choose Battle Royale to return.';
  }
  return null;
}

export interface RejoinableEntry {
  match: { restorePlayer(clientId: number, seat: HeldSeat): void };
  abandonedAt: number | null;
  // When the winner landed; null while the match is on.
  endedAt: number | null;
}

export interface ClassicRejoin<E> {
  seat: HeldSeat;
  entry: E;
  start: { t: 'match_start'; selfUnitId: number; team: TeamId; coach?: true };
}

export function rejoinClassic<E extends RejoinableEntry>(
  rejoins: RejoinRegistry,
  matches: ReadonlyMap<number, E>,
  accountId: number,
  clientId: number,
): ClassicRejoin<E> | null {
  const seat = rejoins.claim(accountId);
  if (!seat) return null;
  const entry = matches.get(seat.matchId);
  if (!entry || entry.endedAt !== null) return null;
  entry.match.restorePlayer(clientId, seat);
  entry.abandonedAt = null;
  return {
    seat,
    entry,
    start: {
      t: 'match_start',
      selfUnitId: seat.unitId,
      team: seat.team,
      ...(seat.coach ? { coach: true as const } : {}),
    },
  };
}
