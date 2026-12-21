// The Grace and the Arrival (CONTEXT.md: Arrival): a fresh champion on the
// planet cannot be damaged or targeted for ARRIVAL_GRACE_S, so a seat that
// comes back (a Respawn return) or is taken by a person (a drop-in's
// Arrival) is never slain before it has seen where it stands. Its own first
// attack or cast ends it: a cast, a sigil or an attack order pressed
// (RoyaleMode.lastActAt), or a strike starting to wind up, read at the
// start of the next tick, before anyone else acts in it. The champion holds
// its fire meanwhile, whatever it was last ordered: the Stop order's hold is
// put on (let go when the Grace ends, unless the seat pressed Stop of its
// own in the meantime), and the idle defense passes a graced champion by
// (idle_defense.ts), so an enemy walking into its reach after a step never
// draws an idle swing that would end the Grace unasked.
// The Grace is the sim's own untargetable status, so every rule that
// spares an untargetable body (damage, a cast's targets, a bolt, an
// attack) spares a graced one; the mode keeps when each began and ends
// (in its checkpoint) and lists the graced seats in RoyaleState.arriving,
// which the snapshot and the observation read. An Arrival also makes the
// champion fresh where it is set down: full health and mana, every cooldown
// ready, its level and items kept unless Respawn lifts them to the field's,
// and the seat's tally (score, kills, deaths, assists, streak) started from
// zero for the person taking it.
// A Respawn Arrival's Grace waits on the person (the server begins it as
// the seat is taken, while a slow client keeps its joining card up to
// FIRST_FRAME_WAIT_MS, so the world could first show with the Grace over
// and a foe 10 m away): past ARRIVAL_GRACE_S it lasts
// until the seat's first order of any kind, at most ARRIVAL_GRACE_MAX_S.
// No signal from the client is trusted: the orders are the seat's own and
// recorded, so a replay re-simulates it, and a bot, which orders on its
// first decision, never waits on a load (its Grace ends at the floor).

import { cancelRecall } from '../combat/status';
import { ROYALE_SKILL_RANK, sharpenedSkill } from '../content/bots/royale_skills';
import { outOfCombat } from '../favors';
import { dirTo, dist2, type Vec3 } from '../geo';
import type { ObsRoyale } from '../policy';
import type { Sim } from '../sim';
import type { Unit } from '../unit';
import { inMutualSight } from '../vision';
import { besideCrew } from './crews';
import { arrivalSpot, deepInLight, type FoeCandidate, fairFoeSpot } from './drop';
import { seatBuild } from './loot';
import type { RoyaleMode } from './mode';
import { leaderOf, returnCap } from './score';
import { liftToField } from './strength';
import type { DuskCap } from './types';

// Seconds a fresh champion cannot be damaged or targeted; a Respawn
// Arrival's floor.
export const ARRIVAL_GRACE_S = 3;
// The longest a Respawn Arrival's Grace waits for the seat's first order:
// the joining card's bound (FIRST_FRAME_WAIT_MS, 4 s) and time for a
// newcomer to read the screen it lands on (the steps card, the Graft offer)
// before the foe beside it may strike.
export const ARRIVAL_GRACE_MAX_S = 15;

// One Grace: when it began (an act at or after it ends it), when it runs
// out, from when an order of any kind ends it (a Respawn Arrival's floor;
// null for every other Grace), whether the seat gave one since it began,
// and whether the hold is its own to let go at its end (it put the hold
// on, and the seat has not pressed Stop since).
export interface Grace {
  since: number;
  until: number;
  orderEndsFrom: number | null;
  ordered: boolean;
  held: boolean;
}

// The Grace begins (an Arrival, a Respawn return): a previous one ends.
// `waits`: a Respawn Arrival's, which waits on the seat's first order.
export function beginGrace(mode: RoyaleMode, u: Unit, time: number, waits = false): void {
  endGrace(mode, u);
  const until = time + (waits ? ARRIVAL_GRACE_MAX_S : ARRIVAL_GRACE_S);
  const held = !u.holding;
  u.holding = true;
  const orderEndsFrom = waits ? time + ARRIVAL_GRACE_S : null;
  mode.graces.set(u.id, { since: time, until, orderEndsFrom, ordered: false, held });
  mode.state.arriving.add(u.id);
  u.statuses.push({ kind: 'untargetable', until });
}

// An order the seat gave (Sim's move, attack-move and Stop; an attack, a
// cast or a sigil is an act, RoyaleMode.lastActAt): a Grace that waits on
// it ends once past its floor.
export function noteOrder(mode: RoyaleMode, unitId: number): void {
  const g = mode.graces.get(unitId);
  if (g) g.ordered = true;
}

// The Grace ends: its status goes, any other untargetable status (a kit's
// own) stays, and the hold it put on is let go.
export function endGrace(mode: RoyaleMode, u: Unit): void {
  const g = mode.graces.get(u.id);
  if (!g) return;
  mode.graces.delete(u.id);
  mode.state.arriving.delete(u.id);
  if (g.held) u.holding = false;
  u.statuses = u.statuses.filter((s) => !(s.kind === 'untargetable' && s.until === g.until));
}

// A Stop the seat pressed (Sim.orderStop): the hold is its own now, kept
// when the Grace ends.
export function keepHold(mode: RoyaleMode, unitId: number): void {
  const g = mode.graces.get(unitId);
  if (g) g.held = false;
}

// Whether a champion is in its Grace at `time`.
export function inGrace(mode: RoyaleMode, unitId: number, time: number): boolean {
  const g = mode.graces.get(unitId);
  return g !== undefined && time < g.until;
}

// When an order starts to end a champion's Grace (a Respawn Arrival's
// floor), null for a Grace that waits on none and for no Grace: what the
// screen counts down to, since past it the Grace lasts until the seat moves
// (server/royale_snapshot_blocks.ts arrivalBlock, ui/chip_text.ts).
export function graceFloor(mode: RoyaleMode, unitId: number): number | null {
  return mode.graces.get(unitId)?.orderEndsFrom ?? null;
}

// At the start of a tick: a Grace run out, ended by its champion's own
// first attack or cast, or past a Respawn Arrival's floor with an order
// given, ends (in the order they began).
export function stepGraces(mode: RoyaleMode, sim: Sim): void {
  if (mode.graces.size === 0) return;
  for (const [id, g] of [...mode.graces]) {
    const u = sim.units.get(id);
    if (!u) {
      mode.graces.delete(id);
      mode.state.arriving.delete(id);
      continue;
    }
    const acted = (mode.lastActAt.get(id) ?? Number.NEGATIVE_INFINITY) >= g.since;
    const ordered = g.ordered && g.orderEndsFrom !== null && sim.time + 1e-9 >= g.orderEndsFrom;
    if (u.dead || sim.time + 1e-9 >= g.until || acted || ordered || u.pendingAttack !== null) {
      endGrace(mode, u);
    }
  }
}

// The Grace as a seat reads it (ObsRoyale): its own (arriving), and the
// champions its sight shows in theirs, with when it runs out, so a bot
// does not spend its attacks on a body nothing touches. A person reads the
// same off the screen (the shimmer, render/planet_grace.ts).
export function observeGrace(
  mode: RoyaleMode,
  sim: Sim,
  u: Unit,
): Pick<ObsRoyale, 'arriving' | 'graced'> {
  if (mode.graces.size === 0) return {};
  const out: Pick<ObsRoyale, 'arriving' | 'graced'> = {};
  const graced: { id: number; until: number }[] = [];
  for (const [id, g] of mode.graces) {
    if (sim.time >= g.until) continue;
    if (id === u.id) {
      out.arriving = true;
      continue;
    }
    if (!sim.isVisible(u.team, id)) continue;
    graced.push({ id, until: g.until });
  }
  if (graced.length > 0) out.graced = graced;
  return out;
}

// A drop-in's Arrival (Sim.beginArrival, the replay's 'arrive' event): the
// seat a person takes from its bot comes down fresh, in its Grace, its
// tally started from zero. Only in play; never a seat out for good. False
// when nothing happened. In Respawn it is first lifted to the field's
// middle, its level and its build (strength.ts liftToField; no Graft offer
// for the levels lifted, the Arrival's own Bough stays the one), then comes
// down a few steps from a fair first fight (drop.ts fairFoeSpot): a bot's seat,
// standing, out of its Grace and off any pad, out of combat, no higher in
// level, deep enough inside the light, and the spot in its sight both ways
// (vision.ts inMutualSight). The foe holds its fire only while
// the Grace lasts (bot/fight.ts isGraced), so the person strikes first and
// the bot fights on sight after that; in Respawn the Grace waits on the
// seat's first order (beginGrace), so it lasts until the person can see.
// With no such bot, and always in One life, a quiet spot (drop.ts
// arrivalSpot). In Crews it first comes down beside a crewmate standing
// clear of any fight (crews.ts besideCrew); the foe, the quiet spot and
// the crowding read the other crews only. Each is in the light that holds
// until the phase ends (score.ts returnCap); every draw from the match's
// stream.
export function arrive(mode: RoyaleMode, sim: Sim, u: Unit): boolean {
  const s = mode.state;
  if (s.stage !== 'play' || u.kind !== 'champion') return false;
  if (s.eliminated.includes(u.id)) return false;
  if (mode.variant === 'one_life' && u.dead) return false;
  const time = sim.time;
  const respawn = mode.variant === 'respawn';
  if (respawn) {
    const field: Unit[] = [];
    for (const o of sim.units.values()) {
      if (o.kind === 'champion' && o.id !== u.id) field.push(o);
    }
    liftToField(u, field, mode.builds.get(u.id) ?? seatBuild(u.championId));
  }
  const cap = returnCap(s.dusk);
  const others: { id: number; pos: Vec3 }[] = [];
  const mates: Vec3[] = [];
  for (const o of sim.units.values()) {
    if (o.kind !== 'champion' || o.dead || o.id === u.id || o.pos.y === undefined) continue;
    // A crewmate a pad carries is no place to come down beside.
    if (o.team !== u.team) others.push({ id: o.id, pos: o.pos as Vec3 });
    else if (!mode.isFlying(o.id)) mates.push(o.pos as Vec3);
  }
  const beside =
    mode.crew > 1
      ? besideCrew(
          sim.rng,
          cap,
          mates,
          others.map((o) => o.pos),
          mode.layout,
          mode.ground,
        )
      : null;
  const sees = (a: Vec3, b: Vec3): boolean => inMutualSight(sim.map, a, b);
  const fair =
    respawn && !beside
      ? fairFoeSpot(
          sim.rng,
          cap,
          fairFoes(mode, sim, u, cap),
          others,
          mode.layout,
          mode.ground,
          sees,
        )
      : null;
  if (fair) mode.tally.fairArrivals++;
  const at =
    beside ??
    fair?.at ??
    arrivalSpot(
      sim.rng,
      cap,
      others.map((o) => o.pos),
      mode.layout,
      mode.ground,
    );
  mode.flights.delete(u.id);
  mode.padHold.delete(u.id);
  freshen(u, time);
  if (respawn && mode.crew === 1 && !mode.bout) {
    // Keep the build on a fresh takeover. A former bot's last fight
    // must not spend this player's first shield, escape or attack chain.
    // A reconnect or a respawn does not come through arrive.
    u.graftShieldAt = 0;
    u.graftRushAt = 0;
    u.graftThornAt = 0;
    u.graftRootAt = [];
    u.graftHits = 0;
  }
  u.pos = { x: at.x, y: at.y, z: at.z };
  clearTally(mode, sim, u);
  beginGrace(mode, u, time, respawn);
  sim.pushEvent({ type: 'royale_land', unitId: u.id });
  return true;
}

// The bots an Arrival may come down beside, as fairFoeSpot weighs them.
function fairFoes(mode: RoyaleMode, sim: Sim, u: Unit, cap: DuskCap): FoeCandidate[] {
  const s = mode.state;
  const R = mode.layout.radius;
  const out: FoeCandidate[] = [];
  for (const o of sim.units.values()) {
    if (o.kind !== 'champion' || o.dead || o.team === u.team || o.pos.y === undefined) continue;
    if (!sim.policies.has(o.id)) continue;
    if (inGrace(mode, o.id, sim.time) || mode.isFlying(o.id)) continue;
    if (!outOfCombat(o, sim.time) || o.level > u.level) continue;
    const pos = o.pos as Vec3;
    if (!deepInLight(cap, pos, R)) continue;
    const skill = sharpenedSkill(mode.skillOf(o.id), s.scores.get(o.id) ?? 0, s.dusk.phase);
    // A turn one step away can send the bot out of sight before a new
    // player can act. Look five metres ahead on its existing route.
    const waypoint =
      s.crew === 1 ? (o.path.find((p) => dist2(pos, p) >= 25) ?? o.path.at(-1)) : undefined;
    out.push({
      id: o.id,
      pos,
      heading: waypoint ? (dirTo(pos, waypoint) as Vec3 | null) : null,
      soft: ROYALE_SKILL_RANK[skill],
      hpShare: o.maxHp > 0 ? o.hp / o.maxHp : 0,
      level: o.level,
    });
  }
  return out;
}

// A fresh champion: up if it was down, full health and mana, every
// cooldown ready, nothing pending, no status, out of combat. Level, items,
// ranks and the build stay.
function freshen(u: Unit, time: number): void {
  cancelRecall(u);
  u.dead = false;
  u.respawnAt = time;
  u.hp = u.maxHp;
  u.mana = u.maxMana;
  u.cooldowns = {};
  u.sigilCooldowns = u.sigilCooldowns.map(() => 0);
  u.recastArmed = null;
  u.statuses = [];
  u.path = [];
  u.attackTargetId = null;
  u.attackMoveTarget = null;
  u.attackReadyAt = time;
  u.holding = false;
  u.pendingSpell = null;
  u.pendingAttack = null;
  u.activeDash = null;
  u.lastDamagedAt = -999;
  u.lastDealtDamageAt = -999;
}

// The seat's tally from zero for the person taking it: score, kills,
// deaths, assists and streak, the bot's hits on others forgotten (no
// assist or late takedown credit inherited, combat/damage.ts), and its own
// last attacker too, and the leader read again at once
// when it was this seat. The match's own count (RoyaleTally) keeps what
// happened.
function clearTally(mode: RoyaleMode, sim: Sim, u: Unit): void {
  const s = mode.state;
  u.kills = 0;
  u.deaths = 0;
  u.assists = 0;
  u.killStreak = 0;
  u.recentDamagers = [];
  u.lastHitByChampion = 0;
  u.lastHitAt = -999;
  s.scores.set(u.id, 0);
  for (const o of sim.units.values()) {
    if (o.kind !== 'champion' || o.id === u.id) continue;
    if (o.recentDamagers.length > 0) {
      o.recentDamagers = o.recentDamagers.filter((r) => r.id !== u.id);
    }
    if (o.lastHitByChampion === u.id) {
      o.lastHitByChampion = 0;
      o.lastHitAt = -999;
    }
  }
  if (s.leaderId === u.id) s.leaderId = leaderOf(mode.standings(sim));
}
