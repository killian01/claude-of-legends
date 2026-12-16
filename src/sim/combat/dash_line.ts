// A flight (a dash with a speed) whose straight line is blocked is refused
// before anything is paid: no cooldown, no mana, no move. The casting rule
// asks it, and a host asks the same question before sending a cast, so a
// player who aims a flight across a ledge or a wall hears and reads why the
// key did nothing.

import type { Ground } from '../ground';
import type { Vec2 } from '../types';
import { clampToRange } from './aim';
import type { CastSpec } from './casting';

// True when the line from `from` to the goal, held to the flight's reach,
// stays on walkable ground.
export function flightLineOpen(
  ground: Pick<Ground, 'lineOfWalk'>,
  from: Vec2,
  goal: Vec2,
  range: number,
): boolean {
  return ground.lineOfWalk(from, clampToRange(from, goal, range));
}

// True when a cast of `spec` aimed at `aim` from `from` is a flight the
// ground refuses. A flight that seeks an ally finds its goal from the
// units around it, which only the sim settles: never refused here.
export function flightRefused(
  ground: Pick<Ground, 'lineOfWalk'>,
  from: Vec2,
  spec: CastSpec,
  aim: Vec2,
): boolean {
  if (spec.kind !== 'dash' || spec.toAlly) return false;
  if (spec.speed === undefined || spec.speed <= 0) return false;
  return !flightLineOpen(ground, from, aim, spec.range);
}
