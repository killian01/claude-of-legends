// Where a cast's aim lands on the caster's ground, and the aim held to a
// reach: shared by the casting rules and the flight check (dash_line.ts).

import { copy, dirTo, dist, norm, offset, onSphere, settle } from '../geo';
import type { Vec2 } from '../types';

// The aim on the caster's ground: on the sphere an aim is put back on the
// caster's sphere, since a click or a bot's arithmetic can leave it a hair
// off and a zone or a leap lands where the aim is.
export function aimOnGround(from: Vec2, aim: Vec2): Vec2 {
  if (!onSphere(from) || !onSphere(aim) || norm(aim) <= 0) return aim;
  return settle(aim, norm(from));
}

export function clampToRange(from: Vec2, aim: Vec2, range: number): Vec2 {
  const goal = aimOnGround(from, aim);
  const d = dist(from, goal);
  if (d <= range || d === 0) return copy(goal);
  const dir = dirTo(from, goal);
  return dir ? offset(from, dir, range) : copy(goal);
}
