// A champion that changes sides while a round runs (src/sim/change_side.ts):
// everything that keeps a team beside the unit follows it, so nobody is hurt
// by its own side a tick later, and nobody sees with the eyes of the side it
// left. Played on The Hunt, the round where it happens.

import { describe, expect, it } from 'vitest';
import { changeSide } from '../src/sim/change_side';
import { HUNT } from '../src/sim/content/bouts/hunt';
import { copy, dirTo, dist, heading, type Vec3 } from '../src/sim/geo';
import { buildObservation } from '../src/sim/observe';
import type { Projectile } from '../src/sim/projectiles';
import { along } from '../src/sim/royale/layout';
import type { Sim } from '../src/sim/sim';
import type { Unit } from '../src/sim/unit';
import type { Zone } from '../src/sim/zones';
import { buildBout, idle, land } from './thornfray_fixture';

const FAR_M = 30;

// A Hunt landed with nobody deciding, and its first three champions a few
// meters apart by the yard's heart, the rest far from them.
function still(): { sim: Sim; a: Unit; b: Unit; c: Unit; rest: Unit[] } {
  const { sim, unitIds } = buildBout({ kind: HUNT, seed: 3 });
  idle(sim, unitIds);
  land(sim);
  const all = unitIds.map((id) => sim.units.get(id)!);
  // Nobody strikes back on its own either.
  for (const u of all) u.holding = true;
  const [a, b, c, ...rest] = all as [Unit, Unit, Unit, ...Unit[]];
  const heart = sim.royaleMode!.schedule.caps[0]!.center;
  const ground = sim.royaleMode!.ground;
  const put = (u: Unit, m: number, turn: number): void => {
    const at = along(heart, heading(heart, turn) as Vec3, m, sim.royaleMode!.layout.radius);
    u.pos = { ...ground.nearestWalkable(at)! };
    u.path = [];
  };
  put(a, 0, 0);
  put(b, 3, 0);
  put(c, 3, 2);
  rest.forEach((u, i) => {
    put(u, FAR_M, i);
  });
  return { sim, a, b, c, rest };
}

const HIT = [{ kind: 'damage', amount: 50, dtype: 'true' }] as unknown as Projectile['onHit'];

function bolt(sim: Sim, from: Unit, to: Unit, homing: boolean): Projectile {
  const d = dirTo(from.pos, to.pos)!;
  const p: Projectile = {
    id: 90_000 + sim.projectiles.size,
    sourceId: from.id,
    team: from.team,
    pos: copy(from.pos),
    dir: d,
    speed: 4,
    radius: 0.4,
    maxRange: 12,
    traveled: 0,
    homingTargetId: homing ? to.id : null,
    pierce: true,
    hitIds: new Set(),
    power: { ad: 0, ap: 0 },
    onHit: HIT,
    allyEffects: [],
    chain: null,
    leaveWall: null,
    aftershock: null,
    splashOnHit: null,
    vfx: null,
  };
  sim.projectiles.set(p.id, p);
  return p;
}

function field(sim: Sim, by: Unit, at: Unit, over: Partial<Zone> = {}): Zone {
  const z: Zone = {
    id: 95_000 + sim.zones.size,
    sourceId: by.id,
    team: by.team,
    pos: copy(at.pos),
    radius: 5,
    until: sim.time + 30,
    tickEvery: 0.5,
    nextTickAt: sim.time,
    power: { ad: 0, ap: 0 },
    onEnter: [],
    onTick: HIT,
    allyOnTick: [],
    detonateAt: null,
    onDetonate: [],
    entered: new Set(),
    reveal: false,
    boundary: null,
    boundaryNextAt: new Map(),
    insideIds: new Set(),
    leaveZone: null,
    vfx: null,
    ...over,
  };
  sim.zones.set(z.id, z);
  return z;
}

const hurtBy = (sim: Sim, ticks: number): [number, number][] => {
  const out: [number, number][] = [];
  for (let i = 0; i < ticks; i++) {
    for (const e of sim.tick()) if (e.type === 'damage') out.push([e.sourceId, e.targetId]);
  }
  return out;
};

describe('a champion that changes sides', () => {
  it('takes its bolts with it: they strike its new enemies, never itself nor its friends', () => {
    const { sim, a, b, c } = still();
    changeSide(sim, c, 1);
    // a's bolt flies over b, its friend, and hurts nobody.
    bolt(sim, a, b, false);
    expect(hurtBy(sim, 10)).toEqual([]);
    const p = [...sim.projectiles.values()].find((x) => x.sourceId === a.id)!;
    p.pos = copy(a.pos);
    p.traveled = 0;
    changeSide(sim, a, 1);
    expect(p.team).toBe(1);
    const hits = hurtBy(sim, 20);
    expect(hits).toContainEqual([a.id, b.id]);
    expect(hits.some(([, to]) => to === a.id || to === c.id)).toBe(false);
  });

  it('drops the bolts homing on someone who is now a friend, both ways', () => {
    const { sim, a, b, c } = still();
    changeSide(sim, a, 1);
    const mine = bolt(sim, a, b, true);
    const theirs = bolt(sim, b, a, true);
    const other = bolt(sim, c, a, true);
    changeSide(sim, a, 0);
    expect(sim.projectiles.has(mine.id)).toBe(false);
    expect(sim.projectiles.has(theirs.id)).toBe(false);
    expect(sim.projectiles.has(other.id)).toBe(false);
    changeSide(sim, a, 1);
    const kept = bolt(sim, a, b, true);
    changeSide(sim, c, 1);
    expect(sim.projectiles.has(kept.id)).toBe(true);
  });

  it('takes its zones with it, and is not punished for having stood in one', () => {
    const { sim, a, b, c } = still();
    changeSide(sim, a, 1);
    const z = field(sim, a, a);
    expect(hurtBy(sim, 1).map(([, to]) => to)).toEqual(expect.arrayContaining([b.id, c.id]));
    // a joins them: its field is theirs, and no longer burns them.
    changeSide(sim, a, 0);
    expect(z.team).toBe(0);
    expect(hurtBy(sim, 20)).toEqual([]);
    // b leaves them: it burns b alone.
    changeSide(sim, b, 1);
    expect(new Set(hurtBy(sim, 20).map(([, to]) => to))).toEqual(new Set([b.id]));
  });

  it('never springs the rim of a zone on someone who turned friend inside it', () => {
    const { sim, a, b } = still();
    changeSide(sim, a, 1);
    const rim = { perUnitEvery: 1, effects: HIT };
    const z = field(sim, a, a, { onTick: [], boundary: rim as unknown as Zone['boundary'] });
    sim.tick();
    expect(z.insideIds.has(b.id)).toBe(true);
    changeSide(sim, a, 0);
    expect(hurtBy(sim, 5)).toEqual([]);
    // The other way: the one inside joins the zone's side.
    changeSide(sim, a, 1);
    sim.tick();
    expect(z.insideIds.has(b.id)).toBe(true);
    changeSide(sim, b, 1);
    expect(hurtBy(sim, 5).filter(([, to]) => to === b.id)).toEqual([]);
  });

  it('takes its walls with it', () => {
    const { sim, a, b } = still();
    const wall = { until: sim.time + 9, samples: [], a: copy(a.pos), b: copy(b.pos), team: 0 };
    sim.walls.set(1, { ...wall, id: 1, sourceId: a.id });
    sim.walls.set(2, { ...wall, id: 2, sourceId: b.id });
    changeSide(sim, a, 1);
    expect([...sim.walls.values()].map((w) => w.team)).toEqual([1, 0]);
  });

  it('is at peace with its new side: no burn, mark, taunt, oath nor order left', () => {
    const { sim, a, b, c } = still();
    changeSide(sim, a, 1);
    const until = sim.time + 20;
    const of = (sourceId: number): Unit['statuses'] => [
      { kind: 'dot', until, perSecond: 40, sourceId, dtype: 'true' },
      { kind: 'mark', until, stacks: 2, sourceId },
      { kind: 'taunt', until, sourceId },
      { kind: 'sworn', until, sourceId },
    ];
    b.statuses = [...of(a.id), { kind: 'slow', until, pct: 0.3 }];
    a.statuses = of(b.id);
    b.attackTargetId = a.id;
    a.attackTargetId = b.id;
    changeSide(sim, a, 0);
    expect(b.statuses.map((s) => s.kind)).toEqual(['slow']);
    expect(a.statuses).toEqual([]);
    expect([a.attackTargetId, b.attackTargetId]).toEqual([null, null]);
    expect(hurtBy(sim, 20)).toEqual([]);
    // What an enemy put on it stays.
    c.statuses = of(b.id).slice(0, 1);
    changeSide(sim, c, 1);
    expect(hurtBy(sim, 1)).toEqual([[b.id, c.id]]);
  });

  it('sees with its new side at once, and remembers nothing its old one saw', () => {
    const { sim, a, b, rest } = still();
    const far = rest[0]!;
    // On its first side it sees everyone of it, wherever they stand.
    expect(sim.isVisible(a.team, far.id)).toBe(true);
    changeSide(sim, a, 1);
    sim.tick();
    expect(dist(a.pos, far.pos)).toBeGreaterThan(20);
    expect(sim.isVisible(1, far.id)).toBe(false);
    expect(sim.isVisible(1, b.id)).toBe(true);
    const seen = buildObservation(sim, a.id)!.units.map((u) => [u.id, u.friendly]);
    expect(seen).toContainEqual([b.id, false]);
    expect(seen.some(([id]) => id === far.id)).toBe(false);
    // The next to take that side does not inherit what this one saw.
    expect(sim.lastSeen[1]!.size).toBeGreaterThan(0);
    changeSide(sim, a, 0);
    changeSide(sim, far, 1);
    expect(sim.lastSeen[1]!.size).toBe(0);
  });
});
