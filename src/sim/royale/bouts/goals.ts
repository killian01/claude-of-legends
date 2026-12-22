// A bout's goals and its count, driven (ADR 0035, A bout kind is data with
// references): the view a kind's scorer and goals read (BoutView), the
// start at landing (the count's own start, then each goal's on the bout's
// stream), and every tick after the deaths until the round is decided: the
// takedowns and falls the end's table shows, a fallen seat's health before
// its fall, each goal stepped, the count fed the tick's events, the tick
// each count was last reached. Every piece of state lives on
// RoyaleState.bout, plain data the checkpoint carries.

import { ROYALE_SKILL_RANK } from '../../content/bots/royale_skills';
import type { BoutView, GoalClaim, GoalPrimitive, GoalSlot } from '../../content/bouts/types';
import type { Sim, SimEvent } from '../../sim';
import type { RoyaleMode } from '../mode';
import type { BoutState } from '../types';
import { setHunter } from './hunter';
import { sideOfSeat } from './sides';

// The view of the bout a scorer or a goal reads, over the mode and the sim.
export function boutView(mode: RoyaleMode, sim: Sim): BoutView {
  const b = mode.state.bout!;
  const bySeat = new Map<number, number>();
  b.seats.forEach((id, seat) => {
    bySeat.set(id, seat);
  });
  const yard = mode.schedule.caps[0]!;
  const view: BoutView = {
    time: sim.time,
    tick: sim.tickCount,
    landAt: mode.state.dropEndsAt,
    index: b.index,
    yard: { center: { ...yard.center }, radius: yard.radius },
    axis: mode.axis,
    scores: b.scores,
    rng: sim.rng,
    seatCount: b.seats.length,
    counts: b.counts,
    seatOf: (unitId) => bySeat.get(unitId) ?? null,
    sideOf: (seat) => sideOfSeat(mode.bout!.kind, seat),
    takerOf: (fallenId, killerId) => {
      const fallen = sim.units.get(fallenId);
      const taker = bySeat.get(killerId);
      if (fallen?.kind !== 'champion' || taker === undefined) return null;
      return sim.units.get(killerId)?.team === fallen.team ? null : taker;
    },
    seat: (seat) => {
      const id = b.seats[seat];
      const u = id !== undefined ? sim.units.get(id) : undefined;
      if (!u) return null;
      const p = u.pos;
      return {
        seat,
        unitId: u.id,
        pos: p.y !== undefined ? { x: p.x, y: p.y, z: p.z } : null,
        hp: u.hp,
        maxHp: u.maxHp,
        dead: u.dead,
        person: !sim.policies.has(u.id),
        skill: ROYALE_SKILL_RANK[mode.skillOf(u.id)],
        untargetable: u.statuses.some((s) => s.kind === 'untargetable' && s.until > sim.time),
      };
    },
    hpBefore: (seat) => {
      const id = b.seats[seat];
      return id !== undefined ? mode.hpBeforeTick(id) : 0;
    },
    goal: (id) => slotOf(b, id),
    setHunter: (seat) => setHunter(mode, sim, seat !== null ? (b.seats[seat] ?? null) : null),
    primitives: () => primitivesOf(b),
  };
  return view;
}

function slotOf(b: BoutState, id: string): GoalSlot {
  let slot = b.goals.find((g) => g.id === id);
  if (!slot) {
    slot = { id, prims: [], nums: [] };
    b.goals.push(slot);
  }
  return slot;
}

function primitivesOf(b: BoutState): GoalPrimitive[] {
  const out: GoalPrimitive[] = [];
  for (const g of b.goals) for (const p of g.prims) out.push(p);
  return out;
}

// Every goal primitive standing in the bout, in the kind's order.
export function boutPrimitives(mode: RoyaleMode): GoalPrimitive[] {
  const b = mode.state.bout;
  return b ? primitivesOf(b) : [];
}

// Every goal's claims, in the order of the primitives; none in a kind whose
// goals no side holds.
export function boutClaims(mode: RoyaleMode): GoalClaim[] {
  const b = mode.state.bout;
  if (!b) return [];
  return (mode.bout?.kind.goals ?? []).flatMap((g) => [...(g.claims?.(slotOf(b, g.id)) ?? [])]);
}

// At landing: the count started, then each goal on the bout's stream; the
// counts reached at the landing's tick.
export function startBout(mode: RoyaleMode, sim: Sim): void {
  const b = mode.state.bout;
  const kind = mode.bout?.kind;
  if (!b || !kind || b.started) return;
  b.started = true;
  const view = boutView(mode, sim);
  kind.count.start?.(view);
  for (const g of kind.goals ?? []) {
    slotOf(b, g.id);
    g.start(view, sim.rng);
  }
  b.reached.fill(sim.tickCount);
}

// One tick after the deaths (see the header); nothing once the round is
// decided.
export function stepBout(mode: RoyaleMode, sim: Sim, events: readonly SimEvent[]): void {
  const b = mode.state.bout;
  const kind = mode.bout?.kind;
  if (!b || !kind || !b.started || b.ranking !== null) return;
  const view = boutView(mode, sim);
  for (const e of events) {
    if (e.type !== 'death') continue;
    const seat = view.seatOf(e.unitId);
    if (seat === null) continue;
    b.falls[seat] = b.falls[seat]! + 1;
    const taker = view.takerOf(e.unitId, e.killerId);
    if (taker !== null) b.takedowns[taker] = b.takedowns[taker]! + 1;
    if (mode.variant === 'one_life' && b.fellHp[seat] === null) {
      b.fellHp[seat] = view.hpBefore(seat);
    }
  }
  for (const g of kind.goals ?? []) g.step(view, events);
  const before = [...b.counts];
  kind.count.onEvents(events, view);
  b.counts.forEach((c, seat) => {
    if (c !== before[seat]) b.reached[seat] = sim.tickCount;
  });
}
