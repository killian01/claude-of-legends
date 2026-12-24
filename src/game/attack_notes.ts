// Swing choices originate in the sim, whether it is local, replayed or
// mirrored through a snapshot. No viewer decides the creature's sequence.
import type { SnapEvent } from '../net/protocol';
import type { SimEvent } from '../sim/sim';

export type AttackNote = Omit<Extract<SimEvent, { type: 'attack' }>, 'type'>;

export function attacksFrom(events: readonly (SimEvent | SnapEvent)[]): AttackNote[] {
  return events.flatMap((event) => {
    if (('type' in event && event.type === 'attack') || ('e' in event && event.e === 'atk')) {
      return [
        {
          unitId: event.unitId,
          targetId: event.targetId,
          ...(event.voidmaulAttack !== undefined ? { voidmaulAttack: event.voidmaulAttack } : {}),
        },
      ];
    }
    return [];
  });
}

// A tower taking aim (CONTEXT.md: Tower aim), from either host.
export interface AimNote {
  unitId: number;
  targetId: number;
}

export function aimsFrom(events: readonly (SimEvent | SnapEvent)[]): AimNote[] {
  return events.flatMap((e) =>
    ('type' in e && e.type === 'aim') || ('e' in e && e.e === 'aim')
      ? [{ unitId: e.unitId, targetId: e.targetId }]
      : [],
  );
}

export type CrescentShot = Omit<Extract<SnapEvent, { e: 'crescent' }>, 'e'>;

// Keep the impact point even if the intruder dies before the next frame.
export function crescentShotsFrom(
  events: readonly (SimEvent | SnapEvent)[],
  viewerTeam?: number,
): CrescentShot[] {
  const shots: CrescentShot[] = [];
  for (const e of events) {
    if (('type' in e && e.type === 'crescent') || ('e' in e && e.e === 'crescent')) {
      // The server already applied this filter to snapshot events.
      if ('type' in e && e.team === viewerTeam && !e.seenByDefenders) continue;
      shots.push({ team: e.team, targetId: e.targetId, x: e.x, z: e.z });
    }
  }
  return shots;
}
