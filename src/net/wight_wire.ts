// A Siltwight on the wire (ADR 0038): its summoner and its birth once, in
// the identity block, then with every record whether it stands as a Mourner
// and which way it faces. One module for both ends, so they cannot drift.

import { SILTWIGHTS } from '../sim/content/wights';
import { basis, dot, heading } from '../sim/geo';
import type { Unit } from '../sim/unit';
import type { SnapUnit } from './protocol';

const STEPS = 256;

// Server side. `atan2` never reaches the sim: the code is for drawing only.
export function stampWight(u: Unit, snap: SnapUnit, identity: boolean): void {
  if (identity) {
    snap.o = u.ownerId;
    snap.bn = Math.round(u.bornAt * 100) / 100;
  }
  if (u.mourner) snap.mo = 1;
  if (u.facing) {
    const { east, north } = basis(u.pos);
    const turn = Math.atan2(dot(u.facing, north), dot(u.facing, east)) / (2 * Math.PI);
    snap.f = ((Math.round(turn * STEPS) % STEPS) + STEPS) % STEPS;
  }
}

// Client side, after the position is set: what the renderer draws from.
export function applyWight(unit: Unit, s: SnapUnit): void {
  if (s.o !== undefined) unit.ownerId = s.o;
  if (s.bn !== undefined) unit.bornAt = s.bn;
  unit.mourner = s.mo === 1;
  unit.radius = SILTWIGHTS.radius * (unit.mourner ? SILTWIGHTS.mourner.radius : 1);
  if (s.f !== undefined) unit.facing = heading(unit.pos, (s.f / STEPS) * 2 * Math.PI);
}
