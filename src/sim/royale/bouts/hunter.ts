// The hunter of a round that has one (BoutKind.hunter; docs/design/
// thornfray.md, The Hunt): one champion against all the others. It is team
// 1, the hunted team 0, so hostility, sight and the colors follow from the
// team as with any side, and the role passes by changing it (change_side.ts).
// While it holds the role a champion carries the kind's numbers over its
// own: its health, its damage to champions, its body and its speed; it is
// hard to hold (combat/steady.ts); nothing touches it for `guardS` as it
// starts, and it rushes at first, faster and stronger still; nothing heals it
// once it has hunted for `tiresS`; it is seen by everyone wherever it stands, brush and stealth
// alike; and one that has caught nobody for `staleS` burns, a share of its
// health a second past every shield, until it falls or catches someone. It
// is told where the nearest of the hunted stands, in its sight or not, and
// each of them whether it is after them. Who holds the role and who takes it
// next is the goal's (goal_hunter.ts).

import { changeSide } from '../../change_side';
import { dealDamage } from '../../combat/damage';
import { addStatus, breakStealth } from '../../combat/status';
import { steadyFrom } from '../../combat/steady';
import type { BoutHunter } from '../../content/bouts/types';
import { dirTo, dist, dot, type Vec3 } from '../../geo';
import type { Sim } from '../../sim';
import type { CombatCtx } from '../../sim_context';
import { recalcChampion } from '../../stats';
import { DT, type TeamId } from '../../types';
import type { Unit } from '../../unit';
import type { RoyaleMode } from '../mode';
import type { BoutState } from '../types';

export const HUNTED_TEAM: TeamId = 0;
export const HUNTER_TEAM: TeamId = 1;

// The goal's slot (goal_hunter.ts) as every reader takes it: the seat that
// hunts, or that is about to; since when, or from when; when it last caught
// someone, or took the role; and whether it hunts yet.
export const HUNTER_GOAL_ID = 'hunter';
export interface HunterTurn {
  seat: number;
  at: number;
  caughtAt: number;
  hunting: boolean;
}

export function hunterTurn(b: BoutState | undefined): HunterTurn | null {
  const nums = b?.goals.find((g) => g.id === HUNTER_GOAL_ID)?.nums;
  if (!nums || nums.length < 4 || nums[0]! < 0) return null;
  return { seat: nums[0]!, at: nums[1]!, caughtAt: nums[2]!, hunting: nums[3] === 1 };
}

// What everyone is told of it: the turn, and whether the hunter burns.
export interface HunterShown {
  seat: number;
  at: number;
  stale: boolean;
}

export function hunterShown(mode: RoyaleMode, time: number): HunterShown | null {
  const turn = hunterTurn(mode.state.bout);
  return turn && { seat: turn.seat, at: turn.at, stale: hunterStale(mode, time) };
}

// The kind's numbers for a champion that holds the role, null for any other.
export function hunterOf(mode: RoyaleMode, u: Unit): BoutHunter | null {
  const h = mode.bout?.kind.hunter;
  return h && u.kind === 'champion' && u.team === HUNTER_TEAM ? h : null;
}

// Whether the hunter has gone too long without catching anyone.
export function hunterStale(mode: RoyaleMode, time: number): boolean {
  const h = mode.bout?.kind.hunter;
  const turn = hunterTurn(mode.state.bout);
  return h !== undefined && turn?.hunting === true && time - turn.caughtAt > h.staleS;
}

// Whether nothing heals the hunter any more: it has gone stale, or it has
// hunted for long enough.
export function hunterSpent(mode: RoyaleMode, time: number): boolean {
  const h = mode.bout?.kind.hunter;
  const turn = hunterTurn(mode.state.bout);
  if (!h || !turn?.hunting) return false;
  return time - turn.at > h.tiresS || hunterStale(mode, time);
}

// The share of its health a catch gives the hunter back.
export function catchHeal(mode: RoyaleMode, h: BoutHunter, time: number): number {
  const turn = hunterTurn(mode.state.bout);
  return turn && time - turn.at > h.tiresS ? 0 : h.heal;
}

// A champion's own numbers, times the hunter's when it holds the role.
export function dress(mode: RoyaleMode, u: Unit, h: BoutHunter | null): void {
  const own = mode.ownScales(u);
  u.hpScale = own.hp * (h?.health ?? 1);
  u.dmgScale = own.dmg * (h?.damage ?? 1);
  if (u.pack) u.pack.hpScale = own.pack;
  u.radius = u.champion!.base.radius * (h?.body ?? 1) * own.body;
  u.bitePct = h?.bite ?? 0;
  u.seenByAll = h !== null;
  u.steady = h ? steadyFrom(h.steady) : null;
  u.statuses = u.statuses.filter((s) => !(s.kind === 'buff' && s.tag === HUNTER_GOAL_ID));
  recalcChampion(u);
}

// Makes a champion the hunter, at the role's full health, and whoever held
// it one of the hunted; with null nobody holds it.
export function setHunter(mode: RoyaleMode, sim: Sim, unitId: number | null): void {
  const h = mode.bout?.kind.hunter;
  if (!h) return;
  for (const u of sim.units.values()) {
    if (hunterOf(mode, u) === null || u.id === unitId) continue;
    changeSide(sim, u, HUNTED_TEAM);
    dress(mode, u, null);
  }
  const next = unitId !== null ? sim.units.get(unitId) : undefined;
  if (!next || next.team === HUNTER_TEAM) return;
  changeSide(sim, next, HUNTER_TEAM);
  dress(mode, next, h);
  next.hp = next.maxHp;
  breakStealth(next);
  addStatus(next, { kind: 'untargetable', until: sim.time + h.guardS });
}

// The hunted the hunter is told of: the nearest standing, asked again every
// PREY_EVERY_S (goal_hunter.ts keeps it); null while none stands.
export const PREY_SLOT_ID = 'hunter_prey';
export const PREY_EVERY_S = 0.5;

export function hunterPrey(b: BoutState | undefined): Vec3 | null {
  const nums = b?.goals.find((g) => g.id === PREY_SLOT_ID)?.nums;
  return nums && nums.length === 3 ? { x: nums[0]!, y: nums[1]!, z: nums[2]! } : null;
}

// Whether the hunter is after one of the hunted: near and on its way to it,
// or it struck it a moment ago.
export const CHASED_M = 22;
export const CHASED_S = 3;
const TOWARD = 0.5;

export function chased(mode: RoyaleMode, sim: Sim, unitId: number): boolean {
  const turn = hunterTurn(mode.state.bout);
  const u = sim.units.get(unitId);
  const hunter = turn?.hunting ? sim.units.get(mode.state.bout!.seats[turn.seat]!) : undefined;
  if (!u || u.dead || !hunter || hunter.dead || hunter.id === u.id) return false;
  const struck = u.recentDamagers.find((r) => r.id === hunter.id);
  if (struck && sim.time - struck.at <= CHASED_S) return true;
  if (dist(hunter.pos, u.pos) > CHASED_M) return false;
  const to = dirTo(hunter.pos, u.pos);
  const going = hunter.path[0] ? dirTo(hunter.pos, hunter.path[0]) : null;
  return to !== null && going !== null && dot(to, going) > TOWARD;
}

// One tick of the hunter, after everything that moved, struck or cast and
// before the deaths: its speed renewed, its hiding broken, its burn when it
// has gone stale. The burn is no fight, as the dark's is not (mode.ts
// stepDusk): it leaves the out of combat clock alone, and a fall it makes
// is the last enemy's who struck it.
export function stepHunter(mode: RoyaleMode, ctx: CombatCtx): void {
  const b = mode.state.bout;
  if (!b || !mode.bout?.kind.hunter) return;
  for (const u of ctx.units.values()) {
    const h = hunterOf(mode, u);
    if (!h || u.dead || ctx.dead.has(u.id)) continue;
    if (u.statuses.some((s) => s.kind === 'stealth')) breakStealth(u);
    const turn = hunterTurn(b);
    const rushing = turn !== null && ctx.time - turn.at < h.rush.s;
    u.dmgScale = mode.ownScales(u).dmg * h.damage * (rushing ? h.rush.damage : 1);
    const msPct = h.speed + (rushing ? h.rush.speed : 0);
    const role = u.statuses.find((s) => s.kind === 'buff' && s.tag === HUNTER_GOAL_ID);
    if (role?.kind === 'buff') role.msPct = msPct;
    else {
      const until = mode.state.endsAt + ROLE_PAST_END_S;
      const tag = HUNTER_GOAL_ID;
      addStatus(u, { kind: 'buff', until, msPct, asPct: 0, armor: 0, mr: 0, tag });
    }
    if (b.ranking !== null || !hunterStale(mode, ctx.time)) continue;
    const hitAt = u.lastDamagedAt;
    dealDamage(ctx, 0, u, u.maxHp * h.burn * DT, 'true', 'other', true);
    u.lastDamagedAt = hitAt;
  }
}

// The role's speed outlasts the round's clock, the time two that are level
// play on, and the result that stands after it.
const ROLE_PAST_END_S = 90;
