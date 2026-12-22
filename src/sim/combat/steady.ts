// A champion that is hard to hold (The Hunt's hunter, content/bouts/
// types.ts BoutHunter.steady; nobody anywhere else, and none of this is read
// for them). What holds a champion, a slow, a root, a stun, a taunt, a
// fumble or a throw into the air, lasts it a share of its time; once one
// ends nothing holds it again for a while; and a push, a pull or a trade of
// places moves it a share of the way. Whatever lands on one tick is one
// hold: a blow that slows and stuns does both.

import type { Unit } from '../unit';
import type { EffectSpec } from './effects';

export interface SteadyRule {
  // The share of its time a hold lasts.
  lasts: number;
  // Seconds after one ends before another can land.
  freeS: number;
  // The share of the way a displacement moves it.
  pushed: number;
}

export interface Steady extends SteadyRule {
  // When the last hold landed, and when it ends.
  heldAt: number;
  heldUntil: number;
}

const NEVER = -999;

export function steadyFrom(rule: SteadyRule): Steady {
  return { ...rule, heldAt: NEVER, heldUntil: NEVER };
}

const HOLDS: ReadonlySet<EffectSpec['kind']> = new Set([
  'slow',
  'root',
  'stun',
  'taunt',
  'fumble',
  'knockup',
]);

// Whether this effect does nothing to the champion: a hold too soon after
// another.
export function shrugsOff(u: Unit, kind: EffectSpec['kind'], time: number): boolean {
  const s = u.steady;
  if (!s || !HOLDS.has(kind)) return false;
  return time > s.heldAt && time < s.heldUntil + s.freeS;
}

// How long a hold that lands now lasts the champion.
export function holdLasts(u: Unit, duration: number, time: number): number {
  const s = u.steady;
  if (!s) return duration;
  const lasts = duration * s.lasts;
  s.heldAt = time;
  s.heldUntil = Math.max(s.heldUntil, time + lasts);
  return lasts;
}

export function pushedBy(u: Unit, distance: number): number {
  return u.steady ? distance * u.steady.pushed : distance;
}
