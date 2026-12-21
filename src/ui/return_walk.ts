// A voluntary first step after a return. A click walks to a single
// position the HUD already shows. It never follows or attacks a unit.
import { dist, type Vec3 } from '../sim/geo';
import { CACHE_REACH_M } from '../sim/royale/types';
import type { IWorld } from '../world_api';
import { availableFoe } from './opening_duel';
import { burrTarget } from './royale_burr';
import { cacheTarget } from './royale_cache_arrow';
import { outsideLight } from './royale_text';

type View = Pick<IWorld, 'royaleView' | 'time' | 'units' | 'isVisible'>;
export interface ReturnWalk {
  kind: 'cache' | 'rival';
  id: number;
  at: Vec3;
  meters: number;
}

export function returnWalk(world: View, selfId: number, selected: boolean): ReturnWalk | null {
  const r = world.royaleView?.();
  const me = world.units.get(selfId);
  if (
    r?.v !== 'respawn' ||
    r.st !== 'play' ||
    r.cw ||
    r.tf ||
    r.opening ||
    (r.rally && r.rally !== 'open') ||
    r.rallyLink !== undefined ||
    !me ||
    me.dead ||
    me.attackTargetId !== null ||
    outsideLight(me.pos, r.dusk) === true
  )
    return null;
  for (const other of world.units.values()) {
    if (availableFoe(world, me, other.id)) return null;
  }
  if (selected) {
    const b = burrTarget(r, world.time);
    if (!b || outsideLight(b.at, r.dusk) === true || world.isVisible(me.team, b.carrierId))
      return null;
    const d = dist(me.pos, b.at);
    if (d < 2 || d > 20) return null;
    return { kind: 'rival', id: b.carrierId, at: b.at, meters: Math.round(d) };
  }
  const c = cacheTarget(r, me.pos, false);
  if (!c) return null;
  const d = dist(me.pos, c.at);
  if (d <= CACHE_REACH_M || d > 5) return null;
  return { kind: 'cache', id: c.cacheId, at: c.at, meters: Math.round(d) };
}
