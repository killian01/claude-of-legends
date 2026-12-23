// Stature (CONTEXT.md; docs/design/thornfray.md, Rules every game shares):
// what a champion's takedowns make of it in a round. A takedown is a step,
// a hand in one half a step, `most` at most, and each step is more damage to
// champions, more health, given with it, and a slightly larger body. The
// blow gives back a share of the health missing besides (mode.ts onDeath, in
// place of the planet's own share of the whole). Bringing down someone
// stronger puts its taker a step over what the fallen had, and a fall leaves
// half: the strongest is the one worth bringing down, and one blow away from
// being someone else. A champion keeps it as The Hunt's giant and after, on
// top of the giant's own numbers.
//
// It counts in steps and halves of one, exact on every engine. It lives on
// the champion (Unit.stature), 0 wherever no kind names the rule, and rides
// on what the planet scales a champion by (mode.ts ownScales). Nothing moves
// once the round is decided.

import type { StatureRule } from '../../content/bouts/types';
import { assistersOf } from '../../rewards';
import type { Sim } from '../../sim';
import type { Unit } from '../../unit';
import type { RoyaleMode } from '../mode';
import { dress, hunterOf, hunterSpent } from './hunter';

// What a fall leaves of it, in whole steps.
export function statureKept(rule: StatureRule, steps: number): number {
  return Math.floor(steps * rule.keeps + 1e-9);
}

// What bringing down a champion of that stature is worth to one of its own:
// a step, over whichever of the two was the stronger.
export function statureTaken(fallen: number, own: number): number {
  return 1 + Math.max(0, fallen - own);
}

function setStature(mode: RoyaleMode, u: Unit, steps: number, heals: boolean): void {
  if (steps === u.stature) return;
  const hp = u.hp;
  u.stature = steps;
  dress(mode, u, hunterOf(mode, u));
  // The new health comes whole (stats.ts recalcChampion), but for one that is
  // down or that nothing heals any more.
  if (!heals) u.hp = Math.min(u.maxHp, hp);
}

function grow(mode: RoyaleMode, rule: StatureRule, u: Unit, by: number, time: number): void {
  const spent = hunterOf(mode, u) !== null && hunterSpent(mode, time);
  const heals = !u.dead && u.hp > 0 && !spent;
  setStature(mode, u, Math.min(rule.most, u.stature + by), heals);
}

// A champion's fall (mode.ts onDeath), before anything else it pays: its
// taker's, null when nobody did it, and every helper's of the last seconds
// (rewards.ts assistersOf).
export function statureOnDeath(mode: RoyaleMode, sim: Sim, victim: Unit, taker: Unit | null): void {
  const rule = mode.bout?.kind.stature;
  if (!rule || mode.state.bout?.ranking) return;
  const had = victim.stature;
  if (taker) grow(mode, rule, taker, statureTaken(had, taker.stature), sim.time);
  for (const helper of assistersOf(sim.units, victim, taker?.id ?? 0, sim.time)) {
    grow(mode, rule, helper, rule.helped, sim.time);
  }
  setStature(mode, victim, statureKept(rule, had), false);
}
