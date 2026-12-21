// The Grafts (CONTEXT.md: Graft; ADR 0032): the offers of three cards a
// seat gets on the drop and on events, queued at most three deep, the head
// open until the seat picks, with no time limit (the maintainer, 2026-10-04:
// a person needs the time to read the cards; a card taken for them after
// ten seconds was a card they never chose), and the Grafts each seat holds.
// The mode drives it: an offer on its triggers (offerGraft, offerOnTrigger,
// offerOnLevels), a seat's pick (Sim.pickGraft, the 'graft' action). The
// cards are data (content/grafts.ts).
//
// The draw, at offer time, from the match's stream: three distinct Grafts
// of the grade, each weighing GRAFT_ROLE_WEIGHT when its role tag matches
// the champion's and 1 otherwise, drawn one after another without putting
// back. Never drawn: a Sprout the seat holds (or has queued) at
// SPROUT_STACKS, a Bough or Heartwood it holds or has queued, a card whose
// offer rule says no. With fewer than three of the grade, the rest come
// from the grade below; still short of three, the offer becomes one piece
// of loot instead.
//
// The queue: a fourth offer drops, among the waiting ones and itself (never
// the open head a person is reading), the lowest grade, the newest of
// equals. A pick opens the next head. One life's elimination clears the
// seat's queue.
//
// A bout (ADR 0035) offers no Graft but its prize: no drop Bough, no
// trigger, no level. The last bout's winner is offered three cards of
// PRIZE_GRADE at the drop (its Lull), and a prize left unpicked when its
// bout ended is offered again with its very cards (pendingPrize); a prize
// offer is exempt from clearOffers, so a winner who falls before picking
// keeps it open. The prize's cards come from a stream of their own, seeded
// from the bout's seed (PRIZE_SALT), never the match's: drawn after the
// seats' first decisions, on the match's stream they moved with every seat
// a bot or a person plays, and a Lull built again for a late person dealt
// the winner other cards under the pick it had made.

import { PRIZE_GRADE } from '../content/bouts/match';
import {
  GRADE_ORDER,
  GRAFT_LEVELS,
  GRAFT_LIST,
  GRAFT_QUEUE_MAX,
  GRAFT_ROLE_WEIGHT,
  GRAFT_TRIGGERS,
  GRAFTS,
  type GraftDef,
  type GraftOfferCtx,
  type GraftTrigger,
  graftRoleOf,
  SPROUT_STACKS,
} from '../content/grafts';
import type { ObsGraftOffer, ObsRoyale } from '../policy';
import { Rng } from '../rng';
import type { Sim } from '../sim';
import { recalcChampion } from '../stats';
import type { Unit } from '../unit';
import type { RoyaleMode } from './mode';
import type { GraftGrade, GraftOffer } from './types';

// What a seat has done toward its event offers: caches opened, camps
// taken, takedowns (One life's triggers count them), and whether its
// drop's offer was made.
export interface GraftTally {
  caches: number;
  camps: number;
  takedowns: number;
  drop: boolean;
  // Absent until the first Solo takeover. Null while its offer is
  // pending, trimmed or paid in loot. Only a chosen card can be swapped.
  arrival?: { cards: string[]; picked: string } | null;
}

export function tallyOf(mode: RoyaleMode, unitId: number): GraftTally {
  let t = mode.graftTally.get(unitId);
  if (!t) {
    t = { caches: 0, camps: 0, takedowns: 0, drop: false };
    mode.graftTally.set(unitId, t);
  }
  return t;
}

const gradeRank = (g: GraftGrade): number => GRADE_ORDER.indexOf(g);

// The grades a draw walks: its own, then each below it.
function gradesFrom(grade: GraftGrade): GraftGrade[] {
  return GRADE_ORDER.slice(0, gradeRank(grade) + 1).reverse();
}

// How many of each Graft a seat holds or has waiting in its queue.
function claimed(held: readonly string[], queue: readonly GraftOffer[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const id of held) out.set(id, (out.get(id) ?? 0) + 1);
  for (const o of queue) for (const id of o.cards) out.set(id, (out.get(id) ?? 0) + 1);
  return out;
}

function eligible(def: GraftDef, taken: ReadonlyMap<string, number>, ctx: GraftOfferCtx): boolean {
  const n = taken.get(def.id) ?? 0;
  if (def.grade === 'sprout' ? n >= SPROUT_STACKS : n > 0) return false;
  return def.offerIf ? def.offerIf(ctx) : true;
}

// Leave the first slot entirely free. Reserve only the slots needed for
// an aggressive and an escape plan. Held, queued or late cards stay out.
function openingPlan(id: string): 'press' | 'escape' | undefined {
  if (id === 'hunters_eye' || id === 'bloodsap') return 'press';
  if (id === 'second_breath' || id === 'last_rush') return 'escape';
}

function openingPool(pool: GraftDef[], cards: string[]): GraftDef[] {
  if (!cards.length) return pool;
  const missing = (['press', 'escape'] as const).filter(
    (plan) =>
      !cards.some((id) => openingPlan(id) === plan) &&
      pool.some((def) => openingPlan(def.id) === plan),
  );
  if (missing.length < 3 - cards.length) return pool;
  return pool.filter((def) => missing.some((plan) => openingPlan(def.id) === plan));
}

// The draw (pure over the rng): up to three distinct cards for a champion
// of `championId` (its role), the grade's first, filled from below.
export function drawCards(
  rng: Rng,
  championId: string | null,
  grade: GraftGrade,
  held: readonly string[],
  queue: readonly GraftOffer[],
  ctx: GraftOfferCtx,
  opening = false,
): string[] {
  const role = graftRoleOf(championId);
  const taken = claimed(held, queue);
  const cards: string[] = [];
  for (const g of gradesFrom(grade)) {
    const pool = GRAFT_LIST.filter((d) => d.grade === g && eligible(d, taken, ctx));
    while (cards.length < 3 && pool.length > 0) {
      const choices = opening && g === 'bough' ? openingPool(pool, cards) : pool;
      const weights = choices.map((d) => (d.roles.includes(role) ? GRAFT_ROLE_WEIGHT : 1));
      let total = 0;
      for (const w of weights) total += w;
      let r = rng.next() * total;
      let i = 0;
      while (i < choices.length - 1 && r >= weights[i]!) {
        r -= weights[i]!;
        i++;
      }
      const card = choices[i]!;
      cards.push(card.id);
      pool.splice(pool.indexOf(card), 1);
    }
    if (cards.length >= 3) break;
  }
  return cards;
}

export function offerCtx(mode: RoyaleMode, sim: Sim): GraftOfferCtx {
  const risings = (['pyrefang', 'voidmaul', 'warden'] as const).some((k) =>
    Number.isFinite(mode.risingAt(k)),
  );
  return {
    variant: mode.variant,
    phase: mode.state.dusk.phase,
    alive: mode.alive(sim),
    pads: mode.state.pads.length > 0,
    risings,
  };
}

// The queue made room in: a fourth offer drops, among the waiting offers
// and the new one (never the open head), the lowest grade, the newest of
// equals. Pure over the list.
export function trimQueue(queue: GraftOffer[]): void {
  while (queue.length > GRAFT_QUEUE_MAX) {
    let drop = -1;
    for (let i = 1; i < queue.length; i++) {
      if (drop < 0) {
        drop = i;
        continue;
      }
      const a = gradeRank(queue[i]!.grade);
      const b = gradeRank(queue[drop]!.grade);
      if (a < b || (a === b && queue[i]!.offeredAt >= queue[drop]!.offeredAt)) drop = i;
    }
    queue.splice(drop, 1);
  }
}

// An offer of `grade` to a seat, drawn now. False when no offer was made:
// the match is over, the seat is out of One life, or the draw came short
// (then one piece of loot is paid instead, `source` naming it).
export function offerGraft(
  mode: RoyaleMode,
  sim: Sim,
  unitId: number,
  grade: GraftGrade,
  source: 'cache' | 'camp' | 'takedown' = 'cache',
  opening?: 'drop' | 'arrival',
): boolean {
  const s = mode.state;
  if (s.stage === 'over') return false;
  const u = sim.units.get(unitId);
  if (u?.kind !== 'champion') return false;
  if (mode.variant === 'one_life' && (u.dead || s.eliminated.includes(unitId))) return false;
  const queue = s.offers.get(unitId) ?? [];
  const held = s.grafts.get(unitId) ?? [];
  const cards = drawCards(
    sim.rng,
    u.championId,
    grade,
    held,
    queue,
    offerCtx(mode, sim),
    !!opening,
  );
  if (cards.length < 3) {
    mode.lootPieces(sim, u, 1, source);
    return false;
  }
  const offer: GraftOffer = { grade, cards, offeredAt: sim.time };
  if (opening === 'arrival') offer.arrival = true;
  queue.push(offer);
  trimQueue(queue);
  s.offers.set(unitId, queue);
  return true;
}

// A public match can hand the same unit to another person, or back to
// the same person through the menu. Reopen the original three cards in
// place of the old pick only if all three are still legal. Keep earned
// choices and any queue intact. No new draw or fallback loot on a return.
function reopenArrival(mode: RoyaleMode, sim: Sim, id: number, tally: GraftTally): boolean {
  const previous = tally.arrival;
  const s = mode.state;
  if (!previous || s.stage !== 'play' || s.offers.get(id)?.length) return false;
  const u = sim.units.get(id);
  const held = s.grafts.get(id);
  if (!u || !held) return false;
  const index = held.lastIndexOf(previous.picked);
  if (index < 0 || u.grafts[index] !== previous.picked) return false;
  const remaining = claimed(held, []);
  remaining.set(previous.picked, remaining.get(previous.picked)! - 1);
  const ctx = offerCtx(mode, sim);
  if (!previous.cards.every((card) => eligible(GRAFTS[card]!, remaining, ctx))) return false;
  held.splice(index, 1);
  u.grafts.splice(index, 1);
  if (GRAFTS[previous.picked]?.stat) recalcChampion(u);
  s.offers.set(id, [
    {
      grade: 'bough',
      cards: previous.cards,
      offeredAt: sim.time,
      arrival: true,
      previous: previous.cards.indexOf(previous.picked),
    },
  ]);
  tally.arrival = null;
  return true;
}

// The grade an event offers in this variant, if any; none in a bout.
export function graftTrigger(mode: RoyaleMode, trigger: GraftTrigger): GraftGrade | null {
  if (mode.bout) return null;
  return GRAFT_TRIGGERS[mode.variant][trigger] ?? null;
}

// The offer an event makes in this variant, if any.
export function offerOnTrigger(
  mode: RoyaleMode,
  sim: Sim,
  unitId: number,
  trigger: GraftTrigger,
  source: 'cache' | 'camp' | 'takedown' = 'cache',
): boolean {
  const grade = graftTrigger(mode, trigger);
  if (!grade) return false;
  const opening =
    mode.variant === 'respawn' && mode.crew === 1 && (trigger === 'drop' || trigger === 'arrival');
  if (opening && trigger === 'arrival') {
    const tally = tallyOf(mode, unitId);
    if (tally.arrival !== undefined) return reopenArrival(mode, sim, unitId, tally);
    tally.arrival = null;
    return offerGraft(mode, sim, unitId, grade, source, 'arrival');
  }
  return offerGraft(mode, sim, unitId, grade, source, opening ? 'drop' : undefined);
}

// The drop's offer, once per seat: on its landing pick, or at the drop's
// end for a seat that made none.
export function offerDrop(mode: RoyaleMode, sim: Sim, unitId: number): void {
  const t = tallyOf(mode, unitId);
  if (t.drop) return;
  t.drop = true;
  offerOnTrigger(mode, sim, unitId, 'drop');
}

// The offers of the levels a champion just rose through (levels.ts
// grantXp's `from` to its level now).
export function offerOnLevels(mode: RoyaleMode, sim: Sim, u: Unit, from: number): void {
  if (mode.bout) return;
  const table = GRAFT_LEVELS[mode.variant];
  for (let level = from + 1; level <= u.level; level++) {
    const grade = table[level];
    if (grade) offerGraft(mode, sim, u.id, grade, 'takedown');
  }
}

// A big creature's last hit: its Heartwood offer, called by the mode's
// creature branch (RoyaleMode.offerHeartwood, CONTEXT.md: Rising).
export function offerCreatureHeartwood(mode: RoyaleMode, sim: Sim, unitId: number): boolean {
  return offerOnTrigger(mode, sim, unitId, 'creature', 'camp');
}

// A champion takes a Graft: held by the seat and on the champion, its stats
// recomputed (a dead champion stays at no health).
export function holdGraft(mode: RoyaleMode, u: Unit, id: string): void {
  const held = mode.state.grafts.get(u.id) ?? [];
  held.push(id);
  mode.state.grafts.set(u.id, held);
  u.grafts.push(id);
  if (GRAFTS[id]?.stat) {
    const dead = u.dead;
    recalcChampion(u);
    if (dead) u.hp = 0;
  }
}

// The head offer answered by `card`: taken, and the next one opened.
function take(mode: RoyaleMode, sim: Sim, unitId: number, card: number): void {
  const queue = mode.state.offers.get(unitId);
  const head = queue?.[0];
  const u = sim.units.get(unitId);
  if (!queue || !head || !u) return;
  queue.shift();
  if (head.arrival)
    tallyOf(mode, unitId).arrival = { cards: head.cards, picked: head.cards[card]! };
  holdGraft(mode, u, head.cards[card]!);
  if (queue.length === 0) mode.state.offers.delete(unitId);
}

// One tick of the offers: an emptied queue goes. No offer runs out: the
// head waits for the seat's pick.
export function stepGrafts(mode: RoyaleMode, _sim: Sim): void {
  for (const [id, queue] of [...mode.state.offers]) {
    if (queue.length === 0) mode.state.offers.delete(id);
  }
}

// A seat's pick of its open offer's card; false when nothing was taken (no
// open offer, a card out of range, the match over).
export function pickGraft(mode: RoyaleMode, sim: Sim, unitId: number, pick: number): boolean {
  if (mode.state.stage === 'over') return false;
  const head = mode.state.offers.get(unitId)?.[0];
  if (!head) return false;
  if (!Number.isInteger(pick) || pick < 0 || pick >= head.cards.length) return false;
  take(mode, sim, unitId, pick);
  return true;
}

// The prize's own stream (offerPrize): the bout's seed on a salt of its own.
const PRIZE_SALT = 0x9b12e5;

// A bout's prizes (see the header), once, at the drop, in the bout's
// order: to each seat it names, the cards it left unpicked when there are
// some, else three drawn now from the prize's own stream (one piece of
// loot instead when the draw comes short). How many were offered.
export function offerPrize(mode: RoyaleMode, sim: Sim): number {
  const b = mode.state.bout;
  if (!b || b.prizeOffered) return 0;
  b.prizeOffered = true;
  const rng = new Rng((mode.seed ^ PRIZE_SALT) >>> 0);
  let offered = 0;
  for (const prize of b.prizes) {
    const unitId = b.seats[prize.seat];
    const u = unitId !== undefined ? sim.units.get(unitId) : undefined;
    if (u?.kind !== 'champion') continue;
    const queue = mode.state.offers.get(u.id) ?? [];
    const held = mode.state.grafts.get(u.id) ?? [];
    const cards =
      prize.cards !== null
        ? [...prize.cards]
        : drawCards(rng, u.championId, PRIZE_GRADE, held, queue, offerCtx(mode, sim));
    if (cards.length < 3) {
      mode.lootPieces(sim, u, 1, 'cache');
      continue;
    }
    queue.push({ grade: PRIZE_GRADE, cards, offeredAt: sim.time, prize: true });
    trimQueue(queue);
    mode.state.offers.set(u.id, queue);
    offered++;
  }
  return offered;
}

// One life's elimination: the seat's queue goes, a bout's prize aside.
export function clearOffers(mode: RoyaleMode, unitId: number): void {
  const queue = mode.state.offers.get(unitId);
  const prize = mode.bout ? queue?.filter((o) => o.prize === true) : undefined;
  if (prize && prize.length > 0) mode.state.offers.set(unitId, prize);
  else mode.state.offers.delete(unitId);
}

// The prize offers a seat still has open: what a bout that ends carries to
// the next (pendingPrize).
export function openPrizes(mode: RoyaleMode, unitId: number): GraftOffer[] {
  return (mode.state.offers.get(unitId) ?? []).filter((o) => o.prize === true);
}

// Whether a seat has an offer open (the bot driver asks a dead seat).
export function hasOpenOffer(mode: RoyaleMode, unitId: number): boolean {
  return mode.state.offers.get(unitId)?.[0] !== undefined;
}

// The seat's own open offer and its Grafts (ObsRoyale.offer, grafts).
export function observeGrafts(
  mode: RoyaleMode,
  _sim: Sim,
  u: Unit,
): Pick<ObsRoyale, 'offer' | 'grafts'> {
  const head = mode.state.offers.get(u.id)?.[0];
  const offer: ObsGraftOffer | null = head
    ? {
        grade: head.grade,
        cards: [head.cards[0]!, head.cards[1]!, head.cards[2]!],
        offeredAt: head.offeredAt,
      }
    : null;
  return { offer, grafts: [...(mode.state.grafts.get(u.id) ?? [])] };
}
