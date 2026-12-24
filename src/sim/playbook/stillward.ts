// The Stillward for a bot (docs/design/stillward.md), the same reading on the
// Star Orchard and on the planet: when a shot is worth raising the dome for,
// and which shots an enemy's dome would waste. From the observation alone,
// what a person sees on the screen.

import type { AbilityDef } from '../combat/casting';
import { STILLWARD_RADIUS } from '../content/stillward';
import { dist, dot, norm, scale, sub } from '../geo';
import type { Action, Observation, ObsUnit } from '../policy';
import type { Vec2 } from '../types';
import type { SlotContext } from './micro';

// A spell's bolt this many seconds away or less is answered.
export const STILLWARD_ETA_S = 0.7;
// Above this share of its health a bot takes the hit, or steps aside.
export const STILLWARD_HP = 0.6;
// Under this one it raises the dome against ranged attacks alone.
export const STILLWARD_LAST_HP = 0.3;
// How far a homing shot is counted as coming.
const HOMING_M = 6;

const at = (o: { x: number; z: number; y?: number }): Vec2 =>
  o.y === undefined ? { x: o.x, z: o.z } : { x: o.x, y: o.y, z: o.z };

// Whether the dome, raised now, stops something that would hurt: a spell's
// bolt on course while the bot is hurt, or any shot near it at its last. Not
// with an enemy champion already in arm's reach, who shoots inside it.
export function worthStillward(obs: Observation): boolean {
  const s = obs.self;
  if (s.hpFrac >= STILLWARD_HP) return false;
  const me = at(s);
  const close = (u: ObsUnit): boolean =>
    !u.friendly && u.kind === 'champion' && dist(me, at(u)) <= STILLWARD_RADIUS;
  if (obs.units.some(close)) return false;
  for (const p of obs.projectiles ?? []) {
    if (p.friendly) continue;
    const from = at(p);
    if (p.homing) {
      // A tower's shot, or a creature's, goes through.
      const stopped = p.by === 'champion' || p.by === 'minion';
      if (!stopped || p.targetId !== s.id) continue;
      if (s.hpFrac < STILLWARD_LAST_HP && dist(from, me) <= HOMING_M) return true;
      continue;
    }
    const dir: Vec2 =
      p.y === undefined ? { x: p.dirX, z: p.dirZ } : { x: p.dirX, y: p.dirY ?? 0, z: p.dirZ };
    const rel = sub(me, from);
    const ahead = dot(rel, dir);
    if (ahead < 0 || ahead / Math.max(1, p.speed) > STILLWARD_ETA_S) continue;
    if (norm(sub(rel, scale(dir, ahead))) <= p.radius + 1) return true;
  }
  return false;
}

export function raiseStillward(obs: Observation): Action | null {
  const { sigils, sigilReady } = obs.self;
  const slot = sigils.findIndex((id, i) => id === 'stillward' && sigilReady[i] === true);
  if (slot === -1 || obs.self.recalling || !worthStillward(obs)) return null;
  const { x, y, z } = obs.self;
  return { kind: 'sigil', slot, x, z, ...(y !== undefined ? { y } : {}) };
}

export const stillwardReflex = (ctx: SlotContext): Action | null => raiseStillward(ctx.obs);

// Whether the target stands under a dome the bot is outside of: a bolt sent
// now dies at the edge.
export function sheltered(obs: Observation, target: ObsUnit): boolean {
  const me = at(obs.self);
  return obs.units.some(
    (u) =>
      !u.friendly &&
      u.statuses?.some((s) => s.kind === 'stillward' && s.until > obs.time) === true &&
      dist(at(u), at(target)) <= STILLWARD_RADIUS &&
      dist(at(u), me) > STILLWARD_RADIUS,
  );
}

// The spells a dome stops: those that fly as a bolt.
export const flies = (def: AbilityDef): boolean => def.spec.kind === 'skillshot';
