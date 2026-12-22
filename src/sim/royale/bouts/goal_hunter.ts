// The Hunt's one goal (docs/design/thornfray.md): who holds the role
// (hunter.ts), and what each fall is worth. A hunter is named, at the
// landing or as the one before falls, shown to everyone, and hunts `warnS`
// later: the time the others have to run. The first is the strongest of the
// bots, so nobody's first seconds are spent held by seven. A champion caught
// is a point to the hunter; the hunter brought down is worth more to whoever
// did it, who is named next, and a point to each other champion that struck
// it in the last `strikeS`. When whoever did it is down too, or nobody did
// (the dark, its own burn), the role goes to the last one standing that
// struck it, else to the seat with the fewest points: a person first while
// none has had it, and never back to the one that just held it while a seat
// has not. By the PERSON_BY'th hunter a person has it, whoever struck last.
//
// What the tick's falls are worth waits in a slot of its own for the count
// (score_hunter.ts), which runs next and is the only one to write counts.

import type { BoutGoal, BoutHunter, BoutView, GoalSlot } from '../../content/bouts/types';
import { dist, type Vec3 } from '../../geo';
import type { SimEvent } from '../../sim';
import { HUNTER_GOAL_ID, PREY_EVERY_S, PREY_SLOT_ID } from './hunter';

export const DUE_SLOT_ID = 'hunter_due';
// By seat, when it last struck the hunter standing, and how many times it
// has held the role.
const STRUCK_SLOT_ID = 'hunter_struck';
const TURNS_SLOT_ID = 'hunter_turns';
const NOBODY = -1;
const NEVER = -999;
// The marker's reach on the ground.
export const HUNTER_MARK_M = 2;
// The hunter by which a person has had the role.
export const PERSON_BY = 3;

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

// The seat that takes the role next, NOBODY while none that may stands.
function heir(bout: BoutView, taker: number | null): number {
  const turns = bout.goal(TURNS_SLOT_ID).nums;
  const before = bout.goal(HUNTER_GOAL_ID).nums[BEFORE]!;
  const others = turns.some((n, seat) => n === 0 && seat !== before);
  const may = seatsOf(bout).filter((s) => standing(bout, s) && !(others && s === before));
  const people = may.filter((s) => isPerson(bout, s));
  // A person is owed the role while none has had it.
  const owed = people.length > 0 && !turns.some((n, s) => n > 0 && isPerson(bout, s));
  const made = turns.reduce((a, n) => a + n, 0);
  if (taker !== null && may.includes(taker)) {
    if (!owed || people.includes(taker) || made + 1 < PERSON_BY) return taker;
  }
  const from = owed ? people : may;
  const struck = bout.goal(STRUCK_SLOT_ID).nums;
  const last = Math.max(NEVER, ...from.map((s) => struck[s]!));
  if (last > NEVER) return from.find((s) => struck[s] === last)!;
  return drawLeast(bout, from, (s) => bout.counts[s]! * bout.seatCount + turns[s]!);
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
  bout.goal(TURNS_SLOT_ID).nums[seat]! += 1;
  bout.goal(STRUCK_SLOT_ID).nums.fill(NEVER);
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
      slot.nums[CAUGHT] = bout.time;
    }
  }
  if (!fell) return;
  for (const seat of seatsOf(bout)) {
    if (seat === taker) due[seat]! += h.points.felled;
    else if (bout.time - struck[seat]! <= h.strikeS) due[seat]! += h.points.struck;
  }
  bout.setHunter(null);
  name(slot, heir(bout, taker), bout.time + h.warnS);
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
      bout.goal(TURNS_SLOT_ID).nums = zeros();
      bout.goal(DUE_SLOT_ID).nums = zeros();
      bout.goal(STRUCK_SLOT_ID).nums = zeros().fill(NEVER);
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
          name(slot, heir(bout, null), bout.time + h.warnS);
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
