// The Hunt's one goal (docs/design/thornfray.md): who holds the role
// (hunter.ts), and what each fall is worth. A hunter is named, at the
// landing or as the one before falls, shown to everyone, and hunts `warnS`
// later: the time the others have to run. The first is the strongest of the
// bots, so nobody's first seconds are spent held by seven. A champion caught
// is a point to the hunter. Whoever brings the hunter down is paid the most
// for it; when nobody did (the dark, its own burn), the last one standing
// that struck it is; and each other champion that struck it in the last
// `strikeS` has a point.
//
// Everyone gets a turn: the next hunter is one of the champions standing that
// struck this one, and of those only the ones that have held the role the
// least. Whoever was paid for its fall goes first among them, else the one with the
// fewest points, else the last to strike. Struck by nobody at all, the role
// goes to the one standing nearest where it fell.
//
// What the tick's falls are worth waits in a slot of its own for the count
// (score_hunter.ts), which runs next and is the only one to write counts.

import type { BoutGoal, BoutHunter, BoutView, GoalSlot } from '../../content/bouts/types';
import { dist, type Vec3 } from '../../geo';
import type { SimEvent } from '../../sim';
import type { BoutState } from '../types';
import { HUNTER_GOAL_ID, PREY_EVERY_S, PREY_SLOT_ID } from './hunter';

export const DUE_SLOT_ID = 'hunter_due';
// By seat, when it last struck the hunter standing.
const STRUCK_SLOT_ID = 'hunter_struck';
// By seat, how many times it has held the role; how many it caught while it
// did; and how many hunters it brought down (huntDone).
const TURNS_SLOT_ID = 'hunter_turns';
const CAUGHT_SLOT_ID = 'hunter_caught';
const FELLED_SLOT_ID = 'hunter_felled';
const NOBODY = -1;
const NEVER = -999;
// The marker's reach on the ground.
export const HUNTER_MARK_M = 2;

// The slot's numbers, in hunter.ts hunterTurn's order, then the seat that
// held the role before.
const SEAT = 0;
const AT = 1;
const CAUGHT = 2;
const HUNTING = 3;
const BEFORE = 4;
// When its prey is looked for again.
const LOOKS = 5;

const seatsOf = (bout: BoutView): number[] => Array.from({ length: bout.seatCount }, (_, i) => i);

function standing(bout: BoutView, seat: number): boolean {
  const s = bout.seat(seat);
  return s !== null && !s.dead;
}

const isPerson = (bout: BoutView, seat: number): boolean => bout.seat(seat)?.person === true;

// One of the seats with the least of `by`, drawn on the round's stream.
function drawLeast(bout: BoutView, seats: readonly number[], by: (seat: number) => number): number {
  const least = Math.min(...seats.map(by));
  const best = seats.filter((s) => by(s) === least);
  return best.length === 0 ? NOBODY : best[bout.rng.int(best.length)]!;
}

// The last of the champions standing that struck the hunter, NOBODY when none
// did.
function lastToStrike(bout: BoutView): number {
  const struck = bout.goal(STRUCK_SLOT_ID).nums;
  let last = NOBODY;
  for (const s of seatsOf(bout)) {
    if (struck[s] === NEVER || !standing(bout, s)) continue;
    if (last === NOBODY || struck[s]! > struck[last]!) last = s;
  }
  return last;
}

// The champion standing nearest a point, the one that just held the role
// aside; NOBODY while none stands.
function nearestTo(bout: BoutView, at: Vec3 | null, before: number): number {
  let best = NOBODY;
  let bestD = Number.POSITIVE_INFINITY;
  for (const s of seatsOf(bout)) {
    const p = s === before || !standing(bout, s) ? null : bout.seat(s)!.pos;
    const d = p && at ? dist(p, at) : Number.POSITIVE_INFINITY;
    if (p && (best === NOBODY || d < bestD)) {
      best = s;
      bestD = d;
    }
  }
  return best;
}

// Who hunts next when `taker` was paid for a hunter's fall (see the header), NOBODY when
// no champion standing struck it. `due`: what the fall is worth, not in the
// counts yet.
function nextOf(bout: BoutView, taker: number | null, due: readonly number[]): number {
  const struck = bout.goal(STRUCK_SLOT_ID).nums;
  const turns = bout.goal(TURNS_SLOT_ID).nums;
  const had = seatsOf(bout).filter(
    (s) => standing(bout, s) && (struck[s] !== NEVER || s === taker),
  );
  if (had.length === 0) return NOBODY;
  const least = Math.min(...had.map((s) => turns[s]!));
  const waiting = had.filter((s) => turns[s] === least);
  if (taker !== null && waiting.includes(taker)) return taker;
  const points = (s: number): number => bout.counts[s]! + due[s]!;
  return waiting.reduce((best, s) => {
    const behind = points(s) - points(best);
    return behind < 0 || (behind === 0 && struck[s]! > struck[best]!) ? s : best;
  });
}

// What a seat's points were made of: the champions it caught as the hunter,
// the hunters it was paid for, and the falls it had a hand in. Null in a
// round without a hunter.
export type HuntDone = [caught: number, felled: number, helped: number];
export function huntDone(b: BoutState | null | undefined, h: BoutHunter): HuntDone[] | null {
  const nums = (id: string): number[] | undefined => b?.goals.find((g) => g.id === id)?.nums;
  const caught = nums(CAUGHT_SLOT_ID);
  const felled = nums(FELLED_SLOT_ID);
  if (!b || !caught || !felled) return null;
  const { points } = h;
  return b.counts.map((n, s) => {
    const rest = n - caught[s]! * points.caught - felled[s]! * points.felled;
    return [caught[s]!, felled[s]!, Math.round(rest / points.struck)];
  });
}

// The first of a round: the strongest dealt of the bots, any seat with none.
function first(bout: BoutView): number {
  const bots = seatsOf(bout).filter((s) => !isPerson(bout, s));
  const from = bots.length > 0 ? bots : seatsOf(bout);
  return drawLeast(bout, from, (s) => -(bout.seat(s)?.skill ?? 0));
}

function name(slot: GoalSlot, seat: number, at: number): void {
  slot.nums[SEAT] = seat;
  slot.nums[AT] = at;
  slot.nums[HUNTING] = 0;
}

function make(bout: BoutView, slot: GoalSlot, seat: number): void {
  name(slot, seat, bout.time);
  slot.nums[CAUGHT] = bout.time;
  slot.nums[HUNTING] = 1;
  slot.nums[BEFORE] = seat;
  bout.goal(STRUCK_SLOT_ID).nums.fill(NEVER);
  bout.goal(TURNS_SLOT_ID).nums[seat]!++;
  bout.setHunter(seat);
}

// The marker: over the one about to hunt, then over the hunter.
function mark(bout: BoutView, slot: GoalSlot): void {
  const seat = slot.nums[SEAT]!;
  const at = seat === NOBODY ? null : bout.seat(seat)?.pos;
  if (!at) {
    slot.prims = [];
    return;
  }
  const shape = slot.nums[HUNTING] === 1 ? 'carrier' : 'target';
  slot.prims = [{ shape, at: { ...at }, radius: HUNTER_MARK_M, holder: seat }];
}

// The tick's falls and strikes, with a hunter standing at its start.
function follow(
  h: BoutHunter,
  bout: BoutView,
  slot: GoalSlot,
  events: readonly SimEvent[],
  due: number[],
): void {
  const hunter = slot.nums[SEAT]!;
  const struck = bout.goal(STRUCK_SLOT_ID).nums;
  let fell = false;
  let taker: number | null = null;
  for (const e of events) {
    if (e.type === 'damage' && bout.seatOf(e.targetId) === hunter) {
      const from = bout.seatOf(e.sourceId);
      if (from !== null && from !== hunter) struck[from] = bout.time;
    }
    if (e.type !== 'death') continue;
    const by = bout.takerOf(e.unitId, e.killerId);
    if (bout.seatOf(e.unitId) === hunter) {
      fell = true;
      taker = by;
    } else if (by === hunter) {
      due[hunter]! += h.points.caught;
      bout.goal(CAUGHT_SLOT_ID).nums[hunter]!++;
      slot.nums[CAUGHT] = bout.time;
    }
  }
  if (!fell) return;
  const paid = taker ?? lastToStrike(bout);
  if (paid !== NOBODY) bout.goal(FELLED_SLOT_ID).nums[paid]!++;
  for (const seat of seatsOf(bout)) {
    if (seat === paid) due[seat]! += h.points.felled;
    else if (bout.time - struck[seat]! <= h.strikeS) due[seat]! += h.points.struck;
  }
  let next = nextOf(bout, paid === NOBODY ? null : paid, due);
  if (next === NOBODY) next = nearestTo(bout, bout.seat(hunter)?.pos ?? null, hunter);
  bout.setHunter(null);
  name(slot, next, bout.time + h.warnS);
}

// Where the nearest of the hunted stands, for the one that hunts or is
// about to (hunter.ts hunterPrey).
function lookAround(bout: BoutView, slot: GoalSlot): void {
  const prey = bout.goal(PREY_SLOT_ID);
  const hunter = slot.nums[SEAT]!;
  const from = hunter === NOBODY ? null : bout.seat(hunter)?.pos;
  if (from && bout.time < (slot.nums[LOOKS] ?? 0)) return;
  slot.nums[LOOKS] = bout.time + PREY_EVERY_S - 1e-9;
  let best: Vec3 | null = null;
  for (const s of seatsOf(bout)) {
    const at = s === hunter || !standing(bout, s) ? null : bout.seat(s)!.pos;
    if (from && at && (best === null || dist(from, at) < dist(from, best))) best = at;
  }
  prey.nums = best ? [best.x, best.y, best.z] : [];
}

export function hunterGoal(h: BoutHunter): BoutGoal {
  return {
    id: HUNTER_GOAL_ID,
    start(bout) {
      const slot = bout.goal(HUNTER_GOAL_ID);
      const zeros = (): number[] => new Array<number>(bout.seatCount).fill(0);
      bout.goal(DUE_SLOT_ID).nums = zeros();
      bout.goal(STRUCK_SLOT_ID).nums = zeros().fill(NEVER);
      for (const id of [TURNS_SLOT_ID, CAUGHT_SLOT_ID, FELLED_SLOT_ID])
        bout.goal(id).nums = zeros();
      slot.nums = [first(bout), bout.landAt + h.warnS, bout.landAt, 0, NOBODY, 0];
      mark(bout, slot);
      lookAround(bout, slot);
    },
    step(bout, events) {
      const slot = bout.goal(HUNTER_GOAL_ID);
      const due = bout.goal(DUE_SLOT_ID).nums.fill(0);
      if (slot.nums[HUNTING] === 1) follow(h, bout, slot, events, due);
      else {
        const named = slot.nums[SEAT]!;
        if (named === NOBODY || !standing(bout, named)) {
          const from = slot.prims[0]?.at ?? bout.yard.center;
          name(slot, nearestTo(bout, from, slot.nums[BEFORE]!), bout.time + h.warnS);
        }
        if (slot.nums[SEAT] !== NOBODY && bout.time + 1e-9 >= slot.nums[AT]!) {
          make(bout, slot, slot.nums[SEAT]!);
        }
      }
      mark(bout, slot);
      lookAround(bout, slot);
    },
    primitives: (bout) => bout.goal(HUNTER_GOAL_ID).prims,
  };
}
