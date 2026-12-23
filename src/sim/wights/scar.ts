// Struck ground, drawn for whoever sees it: a zone no rule reads and no
// observation carries. The knock, the crack, the sinking and the barrow
// leave one.

import { copy } from '../geo';
import type { CombatCtx } from '../sim_context';
import type { Vec2 } from '../types';
import type { Unit } from '../unit';

export function drawScar(
  ctx: CombatCtx,
  owner: Unit,
  at: Vec2,
  radius: number,
  seconds: number,
  vfx: string,
): void {
  const id = ctx.allocId();
  ctx.zones.set(id, {
    id,
    sourceId: owner.id,
    team: owner.team,
    pos: copy(at),
    radius,
    until: ctx.time + seconds,
    tickEvery: 1,
    nextTickAt: ctx.time + 1,
    power: { ad: 0, ap: 0 },
    onEnter: [],
    onTick: [],
    allyOnTick: [],
    detonateAt: null,
    onDetonate: [],
    entered: new Set(),
    reveal: false,
    boundary: null,
    boundaryNextAt: new Map(),
    insideIds: new Set(),
    leaveZone: null,
    vfx,
    drawnOnly: true,
  });
}
