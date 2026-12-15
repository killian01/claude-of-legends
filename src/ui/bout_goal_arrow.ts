// The way to a bout's goal (ADR 0035's primitives): an edge arrow toward
// it while it is off the screen (ui/royale_edges.ts places it, after a
// Seedfall and the own Burr's carrier, before the rest), so what the bout
// fights over is never lost behind the screen's edge. A carried goal (the
// Sunpith in a Seedwrest, the Gildwreath's wearer in a Wreathfall) not the
// own champion's comes first; else the
// nearest circle not the own champion's (Emberstray's Glow, Sapchase's Sapwell, a Cairnhold
// cairn someone else holds or nobody does). Pure: the mode's block as the
// last snapshot told it, the viewer's unit and where it stands in.

import type { SnapRoyale } from '../net/royale_wire';
import { boutLineOf } from '../net/thornfray_client';
import { dist2, type Vec3 } from '../sim/geo';
import type { Vec2 } from '../sim/types';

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
  from: Vec2 | null = null,
): GoalTarget | null {
  if (r?.st !== 'play') return null;
  const goals = boutLineOf(r)?.goals ?? [];
  const carried = goals.find((g) => g.shape === 'carrier' && g.holder !== selfId);
  if (carried) return { key: 'goal', kind: 'goal', at: { ...carried.at } };
  let best: Vec3 | null = null;
  let bestD = Number.POSITIVE_INFINITY;
  for (const g of goals) {
    if (g.shape !== 'circle' || g.holder === selfId) continue;
    const d = from ? dist2(from, g.at) : 0;
    if (d < bestD) {
      best = g.at;
      bestD = d;
    }
  }
  return best ? { key: 'goal', kind: 'goal', at: { ...best } } : null;
}
