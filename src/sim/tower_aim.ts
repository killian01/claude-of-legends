// The Tower aim (CONTEXT.md): a tower that turns on a champion takes aim
// for AIM_S before its first shot at it, and everyone who sees the tower
// is told (the 'aim' event: the gather at its crown, its reach lit on the
// ground and three ticks for the one it aims at). Three shots fell a champion of
// level 1 from full health in under three seconds; the aim is the beat in
// which stepping back out of the reach costs nothing.
//
// One warning, not a shelter: a champion this tower team aimed at or shot
// within AIM_MEMORY_S is fired at at once, so stepping in and out buys
// nothing, and a champion that strikes another under the tower is answered
// at once as ever (tower_ai.ts, the dive punish). People and bots alike.

import type { CombatCtx } from './sim_context';
import type { Unit } from './unit';

export const AIM_S = 1.5;
export const AIM_MEMORY_S = 6;

// The tower picked `target` on its own, this tick, over another or nothing.
export function takeAim(ctx: CombatCtx, tower: Unit, target: Unit): void {
  if (target.kind !== 'champion' || ctx.time - target.underTowerAt <= AIM_MEMORY_S) return;
  tower.aimUntil = ctx.time + AIM_S;
  ctx.events.push({ type: 'aim', unitId: tower.id, targetId: target.id });
}

// Still taking aim: it holds its shot.
export function isAiming(u: Unit, time: number): boolean {
  return time < u.aimUntil;
}
