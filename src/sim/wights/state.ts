// The plain data a summoner and its dead carry on their units (ADR 0038):
// copied by a world checkpoint as it is.

import type { PackSpec } from '../content/wights';
import type { Vec2 } from '../types';

// A summoner's side of its pack.
export interface PackState {
  spec: PackSpec;
  // What its bodies' health is scaled by: the planet's share of it and what
  // takedowns made of the summoner, never a round's extra health. 1 in 5v5.
  hpScale: number;
  // The last knock, and the rises the fallen nearby owe the next one.
  knockAt: number;
  owed: number;
  // Where the ground opens and the pack walks: the way the summoner last
  // went, struck or cast.
  heading: Vec2 | null;
  // The last time one of its dead dealt or took damage.
  foughtAt: number;
  // The pack's mark (W): every body goes for it, `msPct` faster.
  mark: { targetId: number; until: number; msPct: number } | null;
  // The open barrow (R): until when every body is a Mourner, what its
  // strikes slow by, and how long one that falls gets up again for.
  barrow: {
    until: number;
    slowPct: number;
    slowS: number;
    returnS: number;
  } | null;
  // What the last search found, ids in the order met, and how many other
  // champions stood around the summoner.
  prey: number[];
  around: number;
  // Where the summoner has walked, oldest first: a body with no straight
  // way to it follows these.
  trail: Vec2[];
}

export interface WightState {
  // Two bodies in one: a Mourner for good.
  fused: boolean;
  // Its foe, between two searches.
  preyId: number | null;
  // The trail point it walks to while no straight way leads home.
  via: Vec2 | null;
  // A body that got up again under the barrow: it strikes once and crumbles
  // by this time. Null for every other.
  returnUntil: number | null;
}

export function newPackState(spec: PackSpec): PackState {
  return {
    spec,
    hpScale: 1,
    knockAt: -999,
    owed: 0,
    heading: null,
    foughtAt: -999,
    mark: null,
    barrow: null,
    prey: [],
    around: 0,
    trail: [],
  };
}
