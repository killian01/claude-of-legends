// The way to a bout's carried goal (ADR 0035's carrier primitive, the
// Sunpith in a Seedwrest): an edge arrow toward it while it is off the
// screen and not the own champion's (ui/royale_edges.ts places it, after a
// Seedfall and the own Burr's carrier, before the rest), so the one thing
// the whole bout fights over is never lost behind the screen's edge.
// Pure: the mode's block as the last snapshot told it and the viewer's
// unit in.

import type { SnapRoyale } from '../net/royale_wire';
import { boutLineOf } from '../net/thornfray_client';
import type { Vec3 } from '../sim/geo';

// The dial's color: the Sunpith's sun gold.
export const GOAL_ARROW_COLOR = '#ffd35a';

export interface GoalTarget {
  key: 'goal';
  kind: 'goal';
  at: Vec3;
  secondsLeft?: undefined;
}

export function goalTarget(
  r: Pick<SnapRoyale, 'st' | 'tf'> | null,
  selfId: number,
): GoalTarget | null {
  if (r?.st !== 'play') return null;
  const goal = boutLineOf(r)?.goals.find((g) => g.shape === 'carrier' && g.holder !== selfId);
  return goal ? { key: 'goal', kind: 'goal', at: { ...goal.at } } : null;
}
