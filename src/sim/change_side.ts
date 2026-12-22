// A champion changes sides while the match runs (The Hunt, royale/bouts/
// hunter.ts; in every other match a champion keeps its team for good).
// Everything that carries a team beside the unit follows it here, so that
// from the next step on nobody is hurt by someone of its own side: what it
// has in flight, on the ground and standing (bolts, zones, pods, walls) is
// its new side's; a bolt already homing on someone who is now a friend is
// gone; so are the marks, burns, taunts and oaths between it and its new
// friends, and the orders to strike them; and what its side remembers of
// enemies out of sight is no longer of it. A status with no source (a slow,
// a stun, a haste) runs its time. The tick's sight is computed after, so it
// follows by itself.

import type { Status } from './combat/status';
import type { Sim } from './sim';
import type { TeamId } from './types';
import { hostile, type Unit } from './unit';

type Sourced = Extract<Status, { kind: 'dot' | 'mark' | 'taunt' | 'sworn' }>;

function sourced(s: Status): s is Sourced {
  return s.kind === 'dot' || s.kind === 'mark' || s.kind === 'taunt' || s.kind === 'sworn';
}

// `holder` freed of what `source` put on it, and of its order to strike it.
function makePeace(holder: Unit, source: Unit): void {
  if (holder.statuses.some((s) => sourced(s) && s.sourceId === source.id)) {
    holder.statuses = holder.statuses.filter((s) => !(sourced(s) && s.sourceId === source.id));
  }
  if (holder.attackTargetId === source.id) {
    holder.attackTargetId = null;
    holder.path = [];
  }
  if (holder.pendingAttack?.targetId === source.id) holder.pendingAttack = null;
}

export function changeSide(sim: Sim, u: Unit, team: TeamId): void {
  if (u.team === team) return;
  u.team = team;
  for (const p of [...sim.projectiles.values()]) {
    if (p.sourceId === u.id) p.team = team;
    if (p.homingTargetId === null) continue;
    const from = sim.units.get(p.sourceId);
    const to = sim.units.get(p.homingTargetId);
    if (from && to && (from.id === u.id || to.id === u.id) && !hostile(from, to)) {
      sim.projectiles.delete(p.id);
    }
  }
  for (const z of sim.zones.values()) {
    // Who stood inside is asked again: a zone's rim punishes the enemies
    // that walk out of it (zones.ts), never a friend for having been one.
    if (z.sourceId === u.id) {
      z.team = team;
      z.insideIds = new Set();
    } else if (z.team === team) z.insideIds.delete(u.id);
  }
  for (const w of sim.walls.values()) if (w.sourceId === u.id) w.team = team;
  let alone = true;
  for (const o of sim.units.values()) {
    if (o.id === u.id || hostile(o, u)) continue;
    if (o.kind === 'champion') alone = false;
    makePeace(o, u);
    makePeace(u, o);
  }
  const memory = sim.lastSeen[team];
  if (alone) memory?.clear();
  else memory?.delete(u.id);
}
