// The first fall in Solo Respawn has no globe. Offer the existing return
// pick at the Burr's position as the player sees it. The server applies
// its usual light, ground and clearance rules. No tap means no pick.
import type { SnapRoyale } from '../net/royale_wire';
import { BURR_S } from '../sim/royale/burr';
import { insideCap } from '../sim/royale/dusk';
import { RESPAWN_S } from '../sim/royale/types';
import type { IWorld } from '../world_api';
import { availableFoe } from './opening_duel';
import { burrTarget } from './royale_burr';
import { returnLight } from './royale_return';

type ReturnWorld = Pick<IWorld, 'units' | 'time' | 'royaleView' | 'pickDrop' | 'isVisible'>;
type Mark = { id: number; until: number };
export interface ReturnOffer {
  id: number;
  seconds: number;
  down?: true;
  phase: 'wait' | 'ready' | 'sent' | 'set';
}

function canReturn(r: SnapRoyale | null | undefined): r is SnapRoyale {
  return r?.st === 'play' && r.v === 'respawn' && !r.cw && !r.tf;
}

export class BurrReturn {
  private picked: Mark | null = null;

  selected(r: SnapRoyale): boolean {
    return !!this.picked && r.bu?.i === this.picked.id && r.bu.u === this.picked.until;
  }

  offer(world: ReturnWorld, selfId: number, firstFall: boolean): ReturnOffer | null {
    if (!firstFall || !world.pickDrop) return null;
    const r = world.royaleView?.();
    const u = world.units.get(selfId);
    if (!canReturn(r) || !u?.dead || !Number.isFinite(u.respawnAt) || !r.bu) return null;
    const left = u.respawnAt - world.time;
    // The snapshots round times to hundredths. A fall to a creature or
    // the Dusk may leave an older, unrelated Burr on the seat.
    if (
      left <= 0 ||
      r.end <= u.respawnAt ||
      Math.abs(r.bu.u - BURR_S - (u.respawnAt - RESPAWN_S)) > 0.02
    )
      return null;
    const id = r.bu.i;
    const seconds = Math.ceil(r.bu.u - world.time);
    if (this.selected(r)) {
      return {
        id,
        seconds,
        phase: r.bk ? 'set' : 'sent',
        ...(!r.bu.at ? { down: true as const } : {}),
      };
    }
    const b = burrTarget(r, world.time);
    if (!b || r.bk) return null;
    const { c, r: radius } = returnLight(r.dusk);
    if (!insideCap({ center: { x: c[0], y: c[1], z: c[2] }, radius }, b.at)) return null;
    // Do not catch a tap still meant for the fight or promise a pick
    // when the next snapshot can already be the return.
    return { id, seconds, phase: left > RESPAWN_S - 0.5 || left < 0.25 ? 'wait' : 'ready' };
  }

  choose(world: ReturnWorld, selfId: number, firstFall: boolean, shownId: number): boolean {
    const offer = this.offer(world, selfId, firstFall);
    const r = world.royaleView?.();
    const b = burrTarget(r ?? null, world.time);
    if (
      offer?.phase !== 'ready' ||
      offer.id !== shownId ||
      !r?.bu ||
      b?.carrierId !== shownId ||
      !world.pickDrop
    )
      return false;
    this.picked = { id: shownId, until: r.bu.u };
    world.pickDrop(selfId, b.at);
    return true;
  }

  // The pink edge arrow uses the mark even in fog. Only offer an attack
  // on a living, visible champion on this life and on this exact mark.
  target(world: ReturnWorld, selfId: number): number | null {
    if (!this.picked) return null;
    const r = world.royaleView?.();
    const u = world.units.get(selfId);
    const { id, until } = this.picked;
    if (!canReturn(r) || r.bu?.i !== id || r.bu.u !== until || world.time > until) {
      this.picked = null;
      return null;
    }
    if (!u || u.dead || !r.bu.at || (u.attackTargetId !== null && u.attackTargetId !== id))
      return null;
    return availableFoe(world, u, id) ? id : null;
  }
}
