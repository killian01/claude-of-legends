// The two sides of a round that has them (BoutKind.sides; CONTEXT.md: Side):
// a side is its units' team, 0 or 1, so hostility, sight and the colors
// follow from it. With a hunter everyone starts on side 0 and the team moves
// as the round goes (hunter.ts); in halves it is the seat's for the whole
// match. In halves the seats are dealt to the two sides in turn: people hold
// the first seats, so two people who enter together face each other and are
// never four against none. The yard is cut in two through its heart by an
// axis drawn at the start: side 0 lands and comes back on the half the axis
// points to, side 1 on the other. Pure.

import type { BoutKind } from '../../content/bouts/types';
import { dot, sub, type Vec3 } from '../../geo';
import type { Rng } from '../../rng';
import type { Sim } from '../../sim';
import { along, randomHeading } from '../layout';

export type Side = 0 | 1;

export function otherSide(side: Side): Side {
  return side === 0 ? 1 : 0;
}

// The side a seat scores for, the whole match: null in a round where each
// scores alone, a hunter's round among them.
export function sideOfSeat(kind: Pick<BoutKind, 'sides'>, seat: number): Side | null {
  if (kind.sides !== 'halves') return null;
  return seat % 2 === 0 ? 0 : 1;
}

// A seat's team as the round starts: its side, the hunted's in a hunter's
// round, or where each plays alone a team of its own.
export function teamOfSeat(kind: Pick<BoutKind, 'sides'>, seat: number): number {
  if (kind.sides === 'hunter') return 0;
  return sideOfSeat(kind, seat) ?? seat;
}

export function boutTeams(kind: Pick<BoutKind, 'sides'>, seats: number): number {
  return kind.sides === undefined ? seats : 2;
}

// The yard's axis: a unit heading on the ground at its heart, toward side
// 0's end.
export function drawAxis(rng: Rng, heart: Vec3): Vec3 {
  return randomHeading(rng, heart);
}

// How far a point stands into a side's half, meters from the line between
// the two (negative on the other's).
export function intoHalf(p: Vec3, heart: Vec3, axis: Vec3, side: Side): number {
  const d = dot(sub(p, heart) as Vec3, axis);
  return side === 0 ? d : -d;
}

// The point `m` meters from the heart toward a side's end.
export function towardEnd(heart: Vec3, axis: Vec3, side: Side, m: number, radius: number): Vec3 {
  return along(heart, axis, side === 0 ? m : -m, radius);
}

// A person counts as playing this long after a blow dealt or taken.
export const LEAD_FIGHT_S = 4;

// The ally each side goes with (ObsRoyale.anchor), by team: its first
// person standing who is on the move or in a fight, else its strongest
// standing bot (Unit.stature), else its first standing champion, in unit id
// order. A person who stands idle is never waited on. All of it is on
// everyone's screen.
export function sideLeads(sim: Sim): Map<number, number> {
  const out = new Map<number, number>();
  const rank = new Map<number, number>();
  for (const u of sim.units.values()) {
    if (u.kind !== 'champion' || u.dead) continue;
    const bot = sim.policies.has(u.id);
    const active =
      u.path.length > 0 ||
      sim.time - u.lastDealtDamageAt <= LEAD_FIGHT_S ||
      sim.time - u.lastDamagedAt <= LEAD_FIGHT_S;
    const r = bot ? 1 - u.stature / 100 : active ? 0 : 2;
    if (r < (rank.get(u.team) ?? 3)) {
      rank.set(u.team, r);
      out.set(u.team, u.id);
    }
  }
  return out;
}
