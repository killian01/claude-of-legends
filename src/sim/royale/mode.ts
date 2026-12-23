// The battle royale run by the sim (ADR 0031): the mode's state and the
// steps the sim's fixed tick calls, each a thin driver over the pure rules
// beside this file. The sim owns one when it is built with
// SimOptions.royale; the 5v5 never constructs it. In the tick:
//   the drop (only decisions run, then everyone lands) ->
//   [play] before the tick: health noted for One life's ties ->
//   after the walk: the launch pads ->
//   after the zones: the Dusk's burn, then a Seedfall's impact ->
//   in the deaths: takedowns, loot, experience, places ->
//   after the deaths: caches, Seedfalls, Risings, marks, Clamors, Grafts,
//   the Last light, the leader, the end.
// Everything here moves with the match and is in the world checkpoint
// (snapshot, restore); the schedule and the layout are fixed at the start.
//
// A Thornfray's bout (ADR 0035) is this mode with RoyaleOptions.bout set:
// its kind's plan read by the Dusk, its seats at the flat arc, nobody
// picking a landing nor a return (bouts/places.ts), none of the planet's
// systems (caches, pads, Seedfalls, Risings, marks, Burrs, Clamors, Grafts,
// experience), its count and goals fed every tick's events after the
// deaths, its end and ranking (bouts/end.ts). Without it every seam reads
// exactly what it reads for the battle royale.

import { POLICY_PERIOD_TICKS } from '../bot_driver';
import { dealDamage } from '../combat/damage';
import { addStatus, cancelRecall } from '../combat/status';
import { ROYALE_SKILL_RANK, type RoyaleSkillId } from '../content/bots/royale_skills';
import { countdownS } from '../content/bouts/match';
import { statureShares } from '../content/bouts/stature';
import type { BoutKind } from '../content/bouts/types';
import { duskBurnOf, quakestepLanding, recoveryOf, takedownHealOf } from '../content/grafts';
import { FEVERTIDE_RELEASED, RING_RISE_AT_S, WARDEN_RISE_AT_S } from '../content/royale_events';
import { planetTuning } from '../content/royale_tuning';
import { outOfCombat } from '../favors';
import { copy, dist2, type Vec3 } from '../geo';
import type { Ground } from '../ground';
import type { ObsRoyale } from '../policy';
import type { Rng } from '../rng';
import type { Sim } from '../sim';
import type { CombatCtx } from '../sim_context';
import { DT } from '../types';
import type { Unit } from '../unit';
import { payAssists } from './assists';
import { seatAtBout } from './bouts/arc';
import { boutRanking, settleBout } from './bouts/end';
import { startBout, stepBout } from './bouts/goals';
import { catchHeal, hunterOf, hunterSpent, stepHunter } from './bouts/hunter';
import { observeBout } from './bouts/observe';
import { type Half, roundLandings, roundReturn, sideLandings } from './bouts/places';
import { type BoutPlan, boutPlan, type Yard, yardGround } from './bouts/plan';
import { drawAxis, type Side, sideLeads } from './bouts/sides';
import { statureOnDeath } from './bouts/stature';
import { boutLookouts, stepSweep, unseen } from './bouts/sweep';
import { burrTakedown, clearBurrs, observeBurr, stepBurrs } from './burr';
import { drawCacheSpots, openingBy, stepCaches } from './caches';
import { noteClamor, observeClamors, stepClamors } from './clamors';
import {
  besideCrew,
  byCrews,
  type CrewSeat,
  crewLandings,
  crewLeaders,
  crewStandings,
  escortCrewLandings,
} from './crews';
import { dealEscorts, ESCORTS, escortLandings, normalizePick, resolveLandings } from './drop';
import { type DuskSchedule, drawDusk, duskAt, insideCap } from './dusk';
import { observeFevertide, stepFevertide } from './fevertide';
import { arrive, beginGrace, type Grace, observeGrace, stepGraces } from './grace';
import {
  clearOffers,
  type GraftTally,
  graftTrigger,
  hasOpenOffer,
  observeGrafts,
  offerCreatureHeartwood,
  offerDrop,
  offerOnLevels,
  offerOnTrigger,
  pickGraft,
  stepGrafts,
  tallyOf,
} from './grafts';
import { lastLightFactorIn, stepLastLight } from './last_light';
import type { RoyaleGround, RoyaleLayout } from './layout';
import { creatureXp, grantXp, landingLevels, takedownXp } from './levels';
import { GOLDEN_PIECES, grantPieces, healShare, manaShare, seatBuild, streakShare } from './loot';
import { markOf, markPayout, markSlayer, observeMarks, stepMarks } from './marks';
import { flightOver, flightPos, type PadFlight, padSites, padUnder, startFlight } from './pads';
import { cacheReturn, returnSpot, takesReturnPick } from './return_pick';
import {
  grantRoyaleWrath,
  observeRisings,
  risingReward,
  stepRisings,
  wrathOnDeath,
} from './risings';
import {
  compareStanding,
  edgeOfLight,
  type Fallen,
  oneLifeRanking,
  placeFallen,
  respawnRanking,
  returnCap,
  type Standing,
} from './score';
import {
  observeSeedfalls,
  openedSeedfall,
  type SeedfallCall,
  seedfallImpact,
  seedfallSchedule,
  seedfallSpots,
  stepSeedfalls,
} from './seedfall';
import type { RisingKind } from './types';
import {
  CACHE_MANA,
  CAMP_BACK_S,
  CAMP_HEAL,
  CAMP_MANA,
  DROP_S,
  type DuskCap,
  MARK_SHOWN_S,
  OUT_OF_COMBAT_HEAL,
  OUT_OF_COMBAT_MANA,
  OUT_OF_COMBAT_S,
  OUT_OF_COMBAT_SPEED,
  PAD_REACH_M,
  PLAY_S,
  RESPAWN_S,
  ROYALE_HP_SCALE,
  type RoyaleCrew,
  type RoyaleEvent,
  type RoyaleState,
  type RoyaleVariant,
  TAKEDOWN_HEAL,
  TAKEDOWN_MANA,
} from './types';
import { beginUpstart, stepUpstarts, type Upstart, upstartOnDeath } from './upstart';

export interface RoyaleOptions {
  variant: RoyaleVariant;
  layout: RoyaleLayout;
  // The crew size (crews.ts); Solo when absent.
  crew?: RoyaleCrew;
  // A Thornfray's bout (ADR 0035): the match runs its kind's rules; a
  // battle royale when absent. Its variant is the kind's base.
  bout?: BoutOptions;
  // The Fevertide (fevertide.ts): its release switch when absent.
  fevertide?: boolean;
}

// What a bout's Sim is built with (src/net/replay.ts buildBoutSim): its
// kind, its round's index in the match (0 the first) and its yard. Seats
// are seat indices: the order the builder seats them in.
export interface BoutOptions {
  kind: BoutKind;
  index: number;
  yard: Yard;
}

// What a match measured of itself: the numbers a test reads to tell a fun
// match from a dull one. Not part of any rule.
export interface RoyaleTally {
  firstTakedownAt: number | null;
  takedowns: number;
  cachesOpened: number;
  duskDeaths: number;
  padsUsed: number;
  campsTaken: number;
  // The Seedfalls (seedfall.ts): landed, their cache opened, and opened
  // with two or more champions within 12 m (contested).
  seedfallsLanded: number;
  seedfallsOpened: number;
  seedfallsContested: number;
  // The Risings and the hunted (risings.ts, marks.ts): big creatures and
  // Wardens taken, and takedowns on a marked champion (the Lodestar, an
  // Ablaze run, the Wrath's holder).
  creaturesTaken: number;
  wardensTaken: number;
  markTakedowns: number;
  // Respawn takedowns that settled a Burr (burr.ts).
  burrTakedowns: number;
  // Respawn Arrivals that came down beside a fair first fight (grace.ts).
  fairArrivals: number;
  // Respawn returns set down at the seat's own pick (return_pick.ts).
  returnsPicked: number;
  // Respawn returns with no pick set down beside a cache (return_pick.ts).
  returnsByCache: number;
  // Upstarts begun, and takedowns landed while carrying one (upstart.ts).
  upstarts: number;
  upstartTakedowns: number;
}

// The ground's answers as the mode's rules ask them.
export function royaleGround(ground: Ground): RoyaleGround {
  return {
    walkable: (p) => ground.isWalkableAt(p),
    nearestWalkable: (p) => {
      const q = ground.nearestWalkable(p, 24);
      return q && q.y !== undefined ? { x: q.x, y: q.y, z: q.z } : null;
    },
  };
}

// The skills a person's company is drawn from, in order: a normal bot
// first, one that fights the other escort too; a newcomer (a person who
// never banked a battle royale award) gets the gentle ones first.
export const ESCORT_ORDER: readonly RoyaleSkillId[] = ['normal', 'strong', 'gentle'];
export const NEWCOMER_ESCORT_ORDER: readonly RoyaleSkillId[] = ['gentle', 'normal', 'strong'];

// The order a person's company is dealt in. One life brings a single
// escort, so there is no three-way to make: its first fight is a duel where
// a fall is final, and everyone's lone escort is dealt gentle first.
export function escortOrder(variant: RoyaleVariant, newcomer: boolean): readonly RoyaleSkillId[] {
  return newcomer || variant === 'one_life' ? NEWCOMER_ESCORT_ORDER : ESCORT_ORDER;
}

export class RoyaleMode {
  readonly variant: RoyaleVariant;
  // A Thornfray's bout and its plan, null in a battle royale.
  readonly bout: BoutOptions | null;
  // Whether the Fevertide runs (fevertide.ts): a battle royale's, by its
  // release switch unless the options say.
  readonly fevertide: boolean;
  readonly plan: BoutPlan | null;
  // The crew size (crews.ts): 1 for Solo, each champion its own team.
  readonly crew: RoyaleCrew;
  readonly layout: RoyaleLayout;
  readonly ground: RoyaleGround;
  readonly schedule: DuskSchedule;
  // The Seedfalls' calls and the spots a seed may land on, fixed at the
  // start like the Dusk's schedule (seedfall.ts).
  readonly seedfallCalls: readonly SeedfallCall[];
  readonly seedfallSpots: readonly Vec3[];
  // With sides, the yard's axis toward side 0's end (bouts/sides.ts), fixed
  // at the start; null for each alone and in a battle royale.
  readonly axis: Vec3 | null;
  // A bout's lookouts (bouts/sweep.ts), fixed at the start from its yard;
  // none in a battle royale.
  readonly lookouts: readonly Vec3[];
  state: RoyaleState;
  // Moving parts beside the public state.
  flights = new Map<number, PadFlight>();
  // Landed from a pad and not yet off every pad's reach.
  padHold = new Set<number>();
  // The build each seat walks, fixed at seating.
  builds = new Map<number, string[]>();
  // The skill each seat's bot plays (a stand-in plays the seat's).
  skills = new Map<number, RoyaleSkillId>();
  // The seats of people new to the battle royale (never banked an award),
  // fixed before the first tick by the builder (src/net/replay.ts
  // buildRoyaleSim): their escorts are dealt gentle first (stepDrop).
  newcomers: ReadonlySet<number> = new Set();
  // When each seat last pressed a cast or a sigil or ordered an attack:
  // what disturbs a cache's opening beside a hit, and ends a Grace.
  lastActAt = new Map<number, number>();
  // The fresh champions in their Grace (grace.ts), by unit id, in the
  // order they began; RoyaleState.arriving lists the same seats.
  graces = new Map<number, Grace>();
  // The Respawn champions in their Upstart (upstart.ts), by unit id, in the
  // order they began.
  upstarts = new Map<number, Upstart>();
  // What each seat did toward its Graft offers (grafts.ts GraftTally).
  graftTally = new Map<number, GraftTally>();
  tally: RoyaleTally = {
    firstTakedownAt: null,
    takedowns: 0,
    cachesOpened: 0,
    duskDeaths: 0,
    padsUsed: 0,
    campsTaken: 0,
    seedfallsLanded: 0,
    seedfallsOpened: 0,
    seedfallsContested: 0,
    creaturesTaken: 0,
    wardensTaken: 0,
    markTakedowns: 0,
    burrTakedowns: 0,
    fairArrivals: 0,
    returnsPicked: 0,
    returnsByCache: 0,
    upstarts: 0,
    upstartTakedowns: 0,
  };
  private hpBefore = new Map<number, number>();
  private aliveBefore = 0;
  // One life in Crews: the crews with a champion standing before the tick.
  private crewsBefore = 0;
  private fallen: Fallen[] = [];
  private fallenKiller = new Map<number, number>();
  private duskHit = new Set<number>();
  // Champions a Seedfall's impact finished this tick (no Wrath passes on
  // a fall the world dealt: risings.ts wrathOnDeath).
  private impactHit = new Set<number>();
  private obsTick = -1;
  private obsShared: Pick<ObsRoyale, 'caches' | 'pads' | 'dusk' | 'alive'> | null = null;
  // Crews: each crew's anchor on the tick observed (ObsRoyale.anchor).
  private obsAnchors = new Map<number, number>();

  constructor(rng: Rng, ground: Ground, options: RoyaleOptions) {
    this.bout = options.bout ?? null;
    this.fevertide = this.bout === null && (options.fevertide ?? FEVERTIDE_RELEASED);
    this.variant = this.bout ? this.bout.kind.base : options.variant;
    this.crew = this.bout ? 1 : (options.crew ?? 1);
    this.layout = options.layout;
    this.ground = royaleGround(ground);
    this.plan = this.bout ? boutPlan(this.bout.kind, this.bout.yard) : null;
    const plan = this.plan;
    if (this.bout && plan) ground.enclose?.(yardGround(this.bout.kind, plan.yard));
    const landAt = this.bout ? countdownS(this.bout.index) : DROP_S;
    this.axis = plan && this.halved ? drawAxis(rng, plan.yard.center) : null;
    this.schedule = drawDusk(rng, this.layout, this.ground, landAt, plan?.dusk);
    this.lookouts = plan ? boutLookouts(plan.yard, this.layout, this.ground) : [];
    const drawn = plan ? { caches: [], unused: [] } : drawCacheSpots(this.layout.cacheSpots, rng);
    this.seedfallCalls = plan ? [] : seedfallSchedule(this.variant, landAt);
    this.seedfallSpots = seedfallSpots(
      this.layout.cacheSpots,
      drawn.unused,
      this.layout,
      this.ground,
    );
    this.state = {
      variant: this.variant,
      crew: this.crew,
      stage: 'drop',
      dropEndsAt: landAt,
      endsAt: landAt + (plan ? plan.playS : PLAY_S),
      dusk: duskAt(this.schedule, 0),
      caches: drawn.caches,
      pads: plan ? [] : padSites(this.layout.pads),
      drops: new Map(),
      scores: new Map(),
      eliminated: [],
      winnerId: null,
      winnerTeam: null,
      crewScores: new Map(),
      crewsOut: [],
      leaderId: null,
      leaderShownAt: landAt,
      seedfalls: [],
      risings: [],
      marks: [],
      burrs: new Map(),
      clamors: [],
      wrathHolder: null,
      offers: new Map(),
      grafts: new Map(),
      reprieveUsed: new Set(),
      duskOffset: 0,
      respawnPicks: new Map(),
      arriving: new Set(),
    };
    if (this.bout) {
      const b = this.bout;
      this.state.bout = {
        kind: b.kind.id,
        index: b.index,
        seats: [],
        counts: [],
        scores: this.halved ? [0, 0] : null,
        takedowns: [],
        falls: [],
        reached: [],
        fellHp: [],
        goals: [],
        swept: [],
        started: false,
        ranking: null,
        overAt: null,
      };
    }
  }

  // Whether this is a round with sides (BoutKind.sides).
  get sided(): boolean {
    return this.bout?.kind.sides !== undefined;
  }

  // Whether its sides are four against four on two halves, scoring together.
  private get halved(): boolean {
    return this.bout?.kind.sides === 'halves';
  }

  // The half of the yard a side lands and comes back on, null without sides.
  private halfOf(team: number): Half | null {
    if (!this.plan || !this.axis) return null;
    return { heart: this.plan.yard.center, axis: this.axis, side: team === 0 ? 0 : 1 };
  }

  // When a Rising first rises, seconds after landing (the sim's
  // constructor sets the clocks from it); never in a bout.
  risingAt(kind: RisingKind): number {
    if (this.bout) return Number.POSITIVE_INFINITY;
    return kind === 'warden' ? WARDEN_RISE_AT_S[this.variant] : RING_RISE_AT_S[this.variant];
  }

  // A champion's health on the tick before this one (One life's placing; a
  // bout's survival count).
  hpBeforeTick(unitId: number): number {
    return this.hpBefore.get(unitId) ?? 0;
  }

  // What a champion's health and damage are scaled by on the planet, times a
  // bout's own health (BoutKind.health) when its kind names one, and by what
  // its takedowns made of it (bouts/stature.ts), its body too.
  // `pack` is what its dead's health is scaled by: never a round's extra.
  ownScales(u: Unit): { hp: number; dmg: number; body: number; pack: number } {
    const tuning = planetTuning(u.championId);
    const hp = ROYALE_HP_SCALE * tuning.hp;
    const health = this.bout?.kind.health;
    const grown = statureShares(this.bout?.kind.stature, u.stature, hunterOf(this, u) !== null);
    return {
      hp: (health !== undefined ? hp * health : hp) * grown.health,
      dmg: tuning.dmg * grown.damage,
      body: grown.body,
      pack: ROYALE_HP_SCALE * tuning.hp * grown.health,
    };
  }

  // A champion seated for the mode: no gold, the planet's health and
  // damage (the planet's share times the champion's own tuning, content/
  // royale_tuning.ts), landing at level 3 with Q, W and E, the out of
  // combat speed, its build fixed.
  seat(u: Unit, kitBuild?: readonly string[], skill?: RoyaleSkillId): void {
    const own = this.ownScales(u);
    u.gold = 0;
    u.outOfCombatBonus = OUT_OF_COMBAT_SPEED;
    u.hpScale = own.hp;
    u.dmgScale = own.dmg;
    if (u.pack) {
      u.pack.hpScale = own.pack;
      const { pack, packWithReturns } = planetTuning(u.championId);
      const returns = this.variant === 'respawn' ? packWithReturns : undefined;
      u.pack.spec = { ...u.pack.spec, ...pack, ...returns };
    }
    landingLevels(u);
    this.builds.set(u.id, seatBuild(u.championId, kitBuild));
    if (skill) this.skills.set(u.id, skill);
    this.state.scores.set(u.id, 0);
    const b = this.state.bout;
    if (this.bout && b) {
      // A bout's seat (bouts/arc.ts): the flat arc's level and pieces.
      b.seats.push(u.id);
      b.counts.push(0);
      b.takedowns.push(0);
      b.falls.push(0);
      b.reached.push(0);
      b.fellHp.push(null);
      b.swept.push(unseen(this));
      seatAtBout(u, this.builds.get(u.id)!);
    }
  }

  // The newcomers' unit ids, set once by the builder before the first tick.
  setNewcomers(unitIds: readonly number[]): void {
    this.newcomers = new Set(unitIds);
  }

  skillOf(unitId: number): RoyaleSkillId {
    return this.skills.get(unitId) ?? 'normal';
  }

  isOver(): boolean {
    return this.state.stage === 'over';
  }

  isFlying(unitId: number): boolean {
    return this.flights.has(unitId);
  }

  noteAct(unitId: number, time: number): void {
    this.lastActAt.set(unitId, time);
  }

  // A landing pick during the drop, or in Respawn's play a dead seat's
  // pick of where it comes back (return_pick.ts; the last pick wins); false
  // otherwise, for a bad point, and in a bout, where nobody picks.
  pickDrop(unitId: number, p: Vec3, time: number, dead = false): boolean {
    const s = this.state;
    if (this.bout) return false;
    if (s.stage === 'play') {
      if (!takesReturnPick(this.variant, s.stage, dead)) return false;
      const back = normalizePick(p, this.layout.radius);
      if (back) s.respawnPicks.set(unitId, back);
      return back !== null;
    }
    if (s.stage !== 'drop' || time >= s.dropEndsAt) return false;
    const pick = normalizePick(p, this.layout.radius);
    if (!pick) return false;
    s.drops.set(unitId, pick);
    return true;
  }

  // A seat's pick of its open Graft offer (the 'graft' action, Sim.pickGraft):
  // free like the drop's pick, taken while dead, flying or dropping. False
  // when nothing was taken (grafts.ts).
  pickGraft(sim: Sim, unitId: number, pick: number): boolean {
    return pickGraft(this, sim, unitId, pick);
  }

  // A drop-in's Arrival (CONTEXT.md; Sim.beginArrival, the replay's
  // 'arrive' event): the seat a person takes from its bot comes down fresh
  // inside the light, in Respawn at the field's level and build at least
  // (strength.ts) beside a fair first fight, else at a quiet spot, in its
  // Grace, its tally from zero (grace.ts arrive). Only in play.
  beginArrival(sim: Sim, unitId: number): void {
    // The bot's pick of where to come back is not the person's.
    this.state.respawnPicks.delete(unitId);
    const u = sim.units.get(unitId);
    if (!u || !arrive(this, sim, u)) return;
    // Its tally from zero: in Respawn its Upstart begins (upstart.ts).
    beginUpstart(this, u, sim.time);
    // It never fell and took nobody down: no Burr either way (burr.ts).
    clearBurrs(this.state, unitId);
    offerOnTrigger(this, sim, unitId, 'arrival');
  }

  // A champion back from a Respawn death (the sim's respawn loop, once its
  // statuses are cleared): in its Grace, and with no takedown on its tally
  // in its Upstart (upstart.ts).
  onRespawn(sim: Sim, u: Unit): void {
    beginGrace(this, u, sim.time);
    beginUpstart(this, u, sim.time);
  }

  // Whether the bot driver runs a dead seat's policy on this decision slot:
  // while its Graft offer is open (a Respawn seat; One life's elimination
  // clears the queue), and in Respawn's play on its first slot after the
  // fall, to pick where it comes back (the 'drop' while dead, the pick a
  // person makes on the globe through the wait; the house brain picks
  // nothing, bot/brain.ts): once a wait, not every slot of it, since every
  // slot cost an observation per dead seat (some 3 percent of a match's
  // time). Never in the 5v5 nor in a bout.
  wantsDeadDecision(u: Pick<Unit, 'id' | 'respawnAt'>, time: number): boolean {
    if (this.bout) return false;
    if (hasOpenOffer(this, u.id)) return true;
    if (!takesReturnPick(this.variant, this.state.stage, true)) return false;
    if (this.state.respawnPicks.has(u.id)) return false;
    return time - (u.respawnAt - RESPAWN_S) <= POLICY_PERIOD_TICKS * DT + 1e-6;
  }

  // The health a champion comes back with (the sim's respawn loop): all of
  // it, until a Reprieve brings one back with less.
  respawnHealth(u: Unit): number {
    return u.maxHp;
  }

  // The Wrath handed to a champion on the planet (the Warden's last hit, an
  // Ascendant's): its own, the one holder there is (risings.ts).
  grantWrath(sim: Sim, killer: Unit): void {
    grantRoyaleWrath(this, sim, killer);
  }

  // A Heartwood Graft offered for a big creature's last hit (CONTEXT.md:
  // Graft): whether the seat was paid one (grafts.ts). A draw that came
  // short pays its piece in the offer's place and counts as paid; a seat
  // that can take no offer (out of One life, the match over) is not, and
  // the prize pays a piece in its place (risings.ts risingReward).
  offerHeartwood(sim: Sim, u: Unit): boolean {
    if (!graftTrigger(this, 'creature')) return false;
    if (this.state.stage === 'over') return false;
    if (this.variant === 'one_life' && (u.dead || this.state.eliminated.includes(u.id))) {
      return false;
    }
    offerCreatureHeartwood(this, sim, u.id);
    return true;
  }

  private champions(sim: Sim): Unit[] {
    const out: Unit[] = [];
    for (const u of sim.units.values()) if (u.kind === 'champion') out.push(u);
    return out;
  }

  private emit(sim: Sim, e: RoyaleEvent): void {
    sim.pushEvent(e);
  }

  // The drop's tick: at its end every seat lands, in id order, and house
  // bots come down beside each person (a seat no policy plays): a normal
  // one first, the gentle first for a newcomer and in One life
  // (escortOrder). In Crews every crew lands
  // around its leader's pick and a crew of house bots beside each crew
  // with a person in it (crewDrop).
  stepDrop(sim: Sim): void {
    // The drop's Graft offer (grafts.ts): the tick after a seat's landing
    // pick, in seat order, then at the drop's end for any that made none.
    for (const id of [...this.state.drops.keys()].sort((a, b) => a - b)) offerDrop(this, sim, id);
    if (sim.time + 1e-9 < this.state.dropEndsAt) return;
    const seats = this.champions(sim).map((u) => u.id);
    for (const id of seats) offerDrop(this, sim, id);
    const at = this.crew > 1 ? this.crewDrop(sim, seats) : this.soloDrop(sim, seats);
    for (const id of seats) {
      const u = sim.units.get(id)!;
      const p = at.get(id);
      if (p) u.pos = copy(p);
      u.path = [];
      this.emit(sim, { type: 'royale_land', unitId: id });
    }
    this.state.stage = 'play';
    // A bout's count and goals start as everyone lands (bouts/goals.ts).
    if (this.bout) startBout(this, sim);
  }

  // Where a seat with no landing pick comes down beside (drop.ts
  // cacheSideSpot): the plain caches standing, in id order.
  private plainCaches(): Vec3[] {
    return this.state.caches.filter((c) => c.kind === 'plain' && c.present).map((c) => c.pos);
  }

  // A round's landing (bouts/places.ts): inside its yard, each side on its
  // own half. No escorts: eight seats in a cap that small find each other.
  private roundDrop(sim: Sim, seats: readonly number[], yard: DuskCap): Map<number, Vec3> {
    if (!this.halved) return roundLandings(seats, sim.rng, yard, this.layout, this.ground);
    const out = new Map<number, Vec3>();
    for (const side of [0, 1] as const satisfies readonly Side[]) {
      const own = seats.filter((id) => sim.units.get(id)!.team === side);
      const half = this.halfOf(side)!;
      const at = sideLandings(own.length, sim.rng, yard, half, this.layout, this.ground);
      own.forEach((id, i) => {
        out.set(id, at[i]!);
      });
    }
    return out;
  }

  private soloDrop(sim: Sim, seats: readonly number[]): Map<number, Vec3> {
    if (this.plan) return this.roundDrop(sim, seats, this.plan.yard);
    const at = resolveLandings(
      seats,
      this.state.drops,
      sim.rng,
      this.layout,
      this.ground,
      this.plainCaches(),
    );
    const people = seats.filter((id) => !sim.policies.has(id));
    const bots = seats.filter((id) => sim.policies.has(id));
    const groups = dealEscorts(people, bots, ESCORTS[this.variant], (person) => {
      const order = escortOrder(this.variant, this.newcomers.has(person));
      const rank = (id: number): number => order.indexOf(this.skillOf(id));
      return (a, b) => rank(a) - rank(b) || a - b;
    });
    escortLandings(groups, at, sim.rng, this.layout, this.ground);
    return at;
  }

  // The crews' landing (crews.ts): each crew's leader lands as a seat does
  // alone, its pick or beside a cache (drop.ts cacheSideSpot), the rest of the crew beside it; then a
  // crew of house bots comes down near each crew with a person in it, the
  // softest crew first for a crew with a newcomer, else the lowest.
  private crewDrop(sim: Sim, seats: readonly number[]): Map<number, Vec3> {
    const crewSeats: CrewSeat[] = seats.map((id) => ({
      id,
      team: sim.units.get(id)!.team,
      person: !sim.policies.has(id),
    }));
    const leaders = crewLeaders(crewSeats, this.state.drops);
    const leaderIds = [...leaders.values()].sort((a, b) => a - b);
    const at = resolveLandings(
      leaderIds,
      this.state.drops,
      sim.rng,
      this.layout,
      this.ground,
      this.plainCaches(),
    );
    crewLandings(crewSeats, leaders, at, sim.rng, this.layout, this.ground);
    const withPeople = new Set(crewSeats.filter((c) => c.person).map((c) => c.team));
    const newcomerCrews = new Set(
      crewSeats.filter((c) => this.newcomers.has(c.id)).map((c) => c.team),
    );
    const teams = [...leaders.keys()];
    const softness = new Map<number, number>();
    for (const c of crewSeats) {
      const rank = ROYALE_SKILL_RANK[this.skillOf(c.id)];
      softness.set(c.team, (softness.get(c.team) ?? 0) + rank);
    }
    const groups = dealEscorts(
      teams.filter((t) => withPeople.has(t)),
      teams.filter((t) => !withPeople.has(t)),
      1,
      (team) =>
        newcomerCrews.has(team)
          ? (a, b) => (softness.get(a) ?? 0) - (softness.get(b) ?? 0) || a - b
          : (a, b) => a - b,
    );
    escortCrewLandings(groups, crewSeats, leaders, at, sim.rng, this.layout, this.ground);
    return at;
  }

  beforeTick(sim: Sim): void {
    stepGraces(this, sim);
    stepUpstarts(this, sim);
    this.hpBefore.clear();
    this.aliveBefore = 0;
    const crews = new Set<number>();
    for (const u of sim.units.values()) {
      if (u.kind !== 'champion' || u.dead) continue;
      this.hpBefore.set(u.id, u.hp);
      this.aliveBefore++;
      crews.add(u.team);
    }
    this.crewsBefore = crews.size;
    this.fallen = [];
    this.fallenKiller.clear();
    this.duskHit.clear();
    this.impactHit.clear();
  }

  // The launch pads, after the walk: fliers carried along their circle and
  // landed exactly at the pad's point; a champion whose walk ends on a pad
  // thrown.
  stepPads(sim: Sim, ctx: CombatCtx): void {
    const time = sim.time;
    const landing: Unit[] = [];
    for (const [id, f] of [...this.flights]) {
      const u = sim.units.get(id);
      if (!u || u.dead) {
        this.flights.delete(id);
        continue;
      }
      u.pos = flightPos(f, time);
      u.path = [];
      if (flightOver(f, time)) {
        this.flights.delete(id);
        this.padHold.add(id);
        landing.push(u);
      }
    }
    // Quakestep (content/grafts.ts), once every flier stands where it is
    // this tick: the landing strikes, shown where it lands to whoever sees
    // the lander (server/royale_snapshot.ts). A lander struck down this
    // tick strikes nobody.
    for (const u of landing) {
      if (ctx.dead.has(u.id)) continue;
      const hit = quakestepLanding(ctx, u);
      if (hit && u.pos.y !== undefined) {
        const at = { x: u.pos.x, y: u.pos.y, z: u.pos.z };
        this.emit(sim, { type: 'royale_pad_slam', unitId: u.id, at, hit });
      }
    }
    const pads = this.state.pads;
    if (pads.length === 0) return;
    const r2 = PAD_REACH_M * PAD_REACH_M;
    for (const u of sim.units.values()) {
      if (u.kind !== 'champion' || u.dead || this.flights.has(u.id)) continue;
      if (this.padHold.has(u.id)) {
        if (pads.some((p) => dist2(p.at, u.pos) <= r2)) continue;
        this.padHold.delete(u.id);
      }
      const dest = u.path.length > 0 ? u.path[u.path.length - 1]! : null;
      const pad = padUnder(pads, u.pos, dest);
      if (!pad || u.pos.y === undefined) continue;
      const f = startFlight(u.id, pad, { x: u.pos.x, y: u.pos.y, z: u.pos.z }, time);
      this.flights.set(u.id, f);
      u.path = [];
      u.attackTargetId = null;
      u.attackMoveTarget = null;
      u.activeDash = null;
      u.pendingSpell = null;
      u.pendingAttack = null;
      cancelRecall(u);
      addStatus(u, { kind: 'airborne', until: f.endAt });
      addStatus(u, { kind: 'untargetable', until: f.endAt });
      this.tally.padsUsed++;
      this.emit(sim, { type: 'royale_pad', unitId: u.id, padId: pad.id });
    }
  }

  // Recovery with no fountain: out of combat (neither hit nor hitting for
  // OUT_OF_COMBAT_S), a share of the maximum mana back every second, and
  // of the maximum health while inside the light.
  // A Graft may start the heal sooner and make it stronger (Second Breath,
  // content/grafts.ts recoveryOf); the mana and the speed keep
  // OUT_OF_COMBAT_S.
  stepRecovery(ctx: CombatCtx): void {
    for (const u of ctx.units.values()) {
      if (u.kind !== 'champion' || u.dead) continue;
      const calm = outOfCombat(u, ctx.time);
      if (calm && u.maxMana > 0) {
        u.mana = Math.min(u.maxMana, u.mana + u.maxMana * OUT_OF_COMBAT_MANA * DT);
      }
      const heal =
        u.grafts.length > 0
          ? recoveryOf(u, OUT_OF_COMBAT_S, OUT_OF_COMBAT_HEAL)
          : { afterS: OUT_OF_COMBAT_S, share: OUT_OF_COMBAT_HEAL };
      const healing =
        calm ||
        (ctx.time - u.lastDamagedAt > heal.afterS && ctx.time - u.lastDealtDamageAt > heal.afterS);
      if (!healing) continue;
      // Nothing comes back to a hunter that is spent (bouts/hunter.ts).
      if (this.bout && hunterOf(this, u) && hunterSpent(this, ctx.time)) continue;
      if (u.pos.y !== undefined && !insideCap(this.state.dusk.now, u.pos as Vec3)) continue;
      u.hp = Math.min(u.maxHp, u.hp + u.maxHp * heal.share * DT);
    }
  }

  // The Dusk's tick: the light now, its phase told when it changes, the
  // burn outside it. The burn is no fight: it leaves the out of combat
  // clock and a cache's opening alone, and a kill it makes goes to the
  // last enemy who hit the champion inside the credit window, else nobody.
  // In a bout it reaches health past every shield: leaving the clock alone,
  // it let a shield that comes back after a calm (Korrath's Shieldskin)
  // return every tick and hold the burn off for good, and a Korrath who
  // stood in the dark outlived the light.
  stepDusk(ctx: CombatCtx, sim: Sim): void {
    if (this.bout) stepHunter(this, ctx);
    const before = this.state.dusk.phase;
    const d = duskAt(this.schedule, ctx.time);
    this.state.dusk = d;
    if (d.phase !== before) this.emit(sim, { type: 'royale_dusk', phase: d.phase });
    if (d.burn <= 0) return;
    for (const u of ctx.units.values()) {
      if (u.kind !== 'champion' || u.dead || ctx.dead.has(u.id)) continue;
      if (u.pos.y === undefined || insideCap(d.now, u.pos as Vec3)) continue;
      const hitAt = u.lastDamagedAt;
      const burn = u.maxHp * d.burn * duskBurnOf(u) * DT;
      dealDamage(ctx, 0, u, burn, 'true', 'other', this.bout !== null);
      u.lastDamagedAt = hitAt;
      if (ctx.dead.has(u.id)) this.duskHit.add(u.id);
    }
  }

  // A Seedfall's impact, right after the Dusk (after the zones, before the
  // deaths), so a champion it kills dies on the same tick (seedfall.ts).
  stepSeedfallImpact(ctx: CombatCtx, _sim: Sim): void {
    const before = ctx.dead.size;
    seedfallImpact(this, ctx);
    if (ctx.dead.size === before) return;
    // The deaths it added are the set's last.
    let i = 0;
    for (const id of ctx.dead) if (i++ >= before) this.impactHit.add(id);
  }

  // A death's rewards, in the sim's death handling instead of the shared
  // bounties: everything to the last hit. A champion's: experience, the
  // next piece, a share of health, the score, One life's place. A camp
  // body's: experience, and for the spot's last body a piece and health.
  // A big creature's: experience (its favor or Boon is the sim's own).
  onDeath(sim: Sim, victim: Unit, killerId: number, lastOfCamp: boolean): void {
    const killer = sim.units.get(killerId);
    const champ = killer && killer.kind === 'champion' ? killer : null;
    if (victim.kind === 'champion') {
      if (this.duskHit.has(victim.id)) this.tally.duskDeaths++;
      const taker = champ && champ.team !== victim.team ? champ : null;
      upstartOnDeath(this, victim, taker);
      noteClamor(this, sim, victim, taker);
      // The Wrath passes to a taker who dealt the fall, not the world.
      const world = this.duskHit.has(victim.id) || this.impactHit.has(victim.id);
      wrathOnDeath(this, sim, victim, world ? null : taker);
      if (this.bout) statureOnDeath(this, sim, victim, taker);
      if (taker) {
        this.tally.takedowns++;
        if (this.tally.firstTakedownAt === null) this.tally.firstTakedownAt = sim.time;
        const from = taker.level;
        this.learn(taker, takedownXp(this.variant, victim.level, taker.level));
        // A mark taken down pays more (marks.ts): the Lodestar, an Ablaze.
        const marks = this.state.marks;
        const lodestar = markOf(marks, victim.id, 'lodestar') !== null;
        const run = markOf(marks, victim.id, 'ablaze') !== null ? victim.killStreak : null;
        const pay = markPayout(this.variant, lodestar, run);
        const holder = markOf(marks, victim.id, 'wrath') !== null;
        if (lodestar || run !== null || holder) this.tally.markTakedowns++;
        // A Burr settled counts double and pays a piece more (burr.ts).
        const burr = burrTakedown(this, sim, victim, taker);
        if (burr.factor > 1 && this.crew === 1 && !this.bout) {
          sim.pushEvent({ type: 'contact', unitId: taker.id, targetId: victim.id, cue: 'revenge' });
        }
        if (burr.pieces > 0) this.tally.burrTakedowns++;
        this.lootPieces(sim, taker, 1 + pay.pieces + burr.pieces, 'takedown');
        const share = streakShare(taker.killStreak);
        // The hunter's catch gives back its own share (bouts/hunter.ts), and
        // where a takedown makes a champion stronger a share of what it is
        // missing (bouts/stature.ts).
        const hunter = this.bout ? hunterOf(this, taker) : null;
        const saves = this.bout?.kind.stature?.heal;
        if (hunter) healShare(taker, catchHeal(this, hunter, sim.time));
        else if (saves !== undefined) healShare(taker, (1 - taker.hp / taker.maxHp) * saves);
        else healShare(taker, takedownHealOf(taker, TAKEDOWN_HEAL) * share);
        manaShare(taker, TAKEDOWN_MANA * share);
        // Respawn's Last light counts it double (last_light.ts).
        const score = pay.score * burr.factor * lastLightFactorIn(this, sim.time);
        this.state.scores.set(taker.id, (this.state.scores.get(taker.id) ?? 0) + score);
        // A crew scores every takedown its champions land (crews.ts).
        if (this.crew > 1) {
          const crews = this.state.crewScores;
          crews.set(taker.team, (crews.get(taker.team) ?? 0) + score);
        }
        if (pay.snuffed !== null) {
          this.emit(sim, {
            type: 'royale_snuffed',
            unitId: victim.id,
            killerId: taker.id,
            streak: pay.snuffed,
          });
        }
        // The Grafts: One life's first and third takedowns, then the
        // levels passed.
        const t = tallyOf(this, taker.id);
        t.takedowns++;
        if (t.takedowns === 1) offerOnTrigger(this, sim, taker.id, 'first_takedown', 'takedown');
        if (t.takedowns === 3) offerOnTrigger(this, sim, taker.id, 'third_takedown', 'takedown');
        offerOnLevels(this, sim, taker, from);
        // Respawn's assists, a share each (assists.ts); none in a bout.
        if (!this.bout) payAssists(this, sim, victim, taker);
      }
      if (this.variant === 'one_life') {
        this.fallen.push({ id: victim.id, hpBefore: this.hpBefore.get(victim.id) ?? 0 });
        this.fallenKiller.set(victim.id, champ && champ.team !== victim.team ? champ.id : 0);
      }
      return;
    }
    if (!champ) return;
    const from = champ.level;
    if (victim.kind === 'camp') {
      grantXp(champ, creatureXp(victim.xpBounty));
      if (lastOfCamp) {
        this.tally.campsTaken++;
        this.lootPieces(sim, champ, 1, 'camp');
        healShare(champ, CAMP_HEAL);
        manaShare(champ, CAMP_MANA);
        const t = tallyOf(this, champ.id);
        t.camps++;
        if (t.camps === 1) offerOnTrigger(this, sim, champ.id, 'first_camp', 'camp');
      }
      offerOnLevels(this, sim, champ, from);
      return;
    }
    if (victim.kind === 'creature' || victim.kind === 'warden') {
      grantXp(champ, creatureXp(victim.xpBounty));
      offerOnLevels(this, sim, champ, from);
    }
    // A big creature's last hit (risings.ts): pieces, all the health and
    // mana, the slayer shown to everyone. The Warden's is the Wrath.
    if (victim.kind === 'creature') {
      this.tally.creaturesTaken++;
      const pay = risingReward(this.offerHeartwood(sim, champ));
      this.lootPieces(sim, champ, pay.pieces, 'camp');
      healShare(champ, pay.heal);
      manaShare(champ, pay.mana);
      markSlayer(this, sim, champ);
    } else if (victim.kind === 'warden') {
      this.tally.wardensTaken++;
    }
  }

  // A camp spot's return in the mode: CAMP_BACK_S whatever its kind.
  campBackAt(time: number): number {
    return time + CAMP_BACK_S;
  }

  // A takedown's experience; none in a bout, whose level never moves.
  private learn(u: Unit, xp: number): void {
    if (!this.bout) grantXp(u, xp);
  }

  // The next pieces of a seat's build, told (also what a Graft offer whose
  // draw came short pays instead, grafts.ts); none in a bout.
  lootPieces(sim: Sim, u: Unit, count: number, source: 'cache' | 'camp' | 'takedown'): void {
    if (this.bout) return;
    const build = this.builds.get(u.id) ?? seatBuild(u.championId);
    for (const itemId of grantPieces(u, build, count)) {
      this.emit(sim, { type: 'royale_loot', unitId: u.id, itemId, source });
    }
  }

  // The respawn's delay and place (SimOptions.respawnDelay, respawnPoint):
  // RESPAWN_S and beside a cache or at the edge of the light in Respawn,
  // never in One life. The
  // place is the seat's own pick when it made one during the wait and a
  // point near it will do (return_pick.ts returnSpot: inside the light, at
  // least RETURN_CLEAR_M from every champion standing), else beside a cache
  // (respawnPoint below), else the candidate
  // on the light's edge farthest from every other champion standing
  // (score.ts edgeOfLight), never the first one drawn; while the Dusk
  // closes, in the light it closes to (returnCap), for every seat. The pick
  // is spent either way: each wait picks afresh.
  respawnDelay(): number {
    return this.variant === 'respawn' ? RESPAWN_S : Number.POSITIVE_INFINITY;
  }

  // In Crews a return with no pick that would do comes back beside a
  // crewmate standing clear of any fight (crews.ts besideCrew). Else it
  // comes back beside a plain cache standing in the light, clear of every
  // enemy (return_pick.ts cacheReturn), else at the edge; the clearance and
  // the edge read the other crews only, in Solo every other champion. In a
  // bout it comes back where the round sets it down (bouts/places.ts).
  respawnPoint(u: Unit, sim: Sim): Vec3 | null {
    if (this.variant !== 'respawn' || this.state.stage !== 'play') return null;
    const enemies: Vec3[] = [];
    const mates: Vec3[] = [];
    for (const o of sim.units.values()) {
      if (o.kind !== 'champion' || o.dead || o.id === u.id || o.pos.y === undefined) continue;
      // A crewmate a pad carries is no place to come back beside: its
      // point is on the chord under the flight (pads.ts flightPos).
      if (o.team !== u.team) enemies.push(o.pos as Vec3);
      else if (!this.flights.has(o.id)) mates.push(o.pos as Vec3);
    }
    const cap = returnCap(this.state.dusk);
    if (this.bout) {
      return roundReturn(sim.rng, cap, enemies, this.layout, this.ground, this.halfOf(u.team));
    }
    const pick = this.state.respawnPicks.get(u.id);
    this.state.respawnPicks.delete(u.id);
    const at = pick ? returnSpot(pick, cap, enemies, this.layout, this.ground) : null;
    if (at) {
      this.tally.returnsPicked++;
      return at;
    }
    if (this.crew > 1) {
      const beside = besideCrew(sim.rng, cap, mates, enemies, this.layout, this.ground);
      if (beside) return beside;
    }
    const byCache = cacheReturn(this.plainCaches(), cap, enemies, this.layout, this.ground);
    if (byCache) {
      this.tally.returnsByCache++;
      return byCache;
    }
    return edgeOfLight(sim.rng, cap, enemies, this.layout, this.ground);
  }

  // After the deaths: One life's places, the caches, the leader, the end.
  stepAfterDeaths(sim: Sim): void {
    const time = sim.time;
    const s = this.state;
    if (this.variant === 'one_life' && this.fallen.length > 0 && this.crew > 1) {
      this.crewsFallen(sim);
    } else if (this.variant === 'one_life' && this.fallen.length > 0) {
      for (const { id, place } of placeFallen(this.fallen, this.aliveBefore)) {
        if (place === 1) {
          s.winnerId = id;
          continue;
        }
        s.eliminated.push(id);
        clearOffers(this, id);
        const killerId = this.fallenKiller.get(id) ?? 0;
        this.emit(sim, { type: 'royale_out', unitId: id, killerId, place });
      }
    }
    if (this.bout) {
      this.stepRound(sim);
      return;
    }
    // Caches.
    const seekers = [];
    for (const u of sim.units.values()) {
      if (u.kind !== 'champion' || u.dead || this.flights.has(u.id)) continue;
      seekers.push({
        id: u.id,
        pos: u.pos,
        still: u.path.length === 0 && !u.activeDash && !u.pendingSpell,
        disturbedAt: Math.max(
          u.lastDamagedAt,
          u.lastDealtDamageAt,
          this.lastActAt.get(u.id) ?? -999,
        ),
      });
    }
    for (const o of stepCaches(s.caches, seekers, time, this.variant, DT)) {
      const u = sim.units.get(o.unitId);
      if (!u) continue;
      this.tally.cachesOpened++;
      this.emit(sim, { type: 'royale_cache', unitId: o.unitId, cacheId: o.cacheId });
      const t = tallyOf(this, u.id);
      t.caches++;
      // A Seedfall cache pays its own (seedfall.ts) with a Heartwood offer.
      const seedfall = o.kind === 'seedfall' ? openedSeedfall(this, sim, o.cacheId) : null;
      if (seedfall) {
        this.lootPieces(sim, u, seedfall.pieces, 'cache');
        healShare(u, seedfall.heal);
        manaShare(u, seedfall.mana);
        if (seedfall.heartwood) offerOnTrigger(this, sim, u.id, 'seedfall');
        if (t.caches === 2) offerOnTrigger(this, sim, u.id, 'second_cache');
        continue;
      }
      // Respawn's golden cache trades its second piece for a Bough offer.
      const goldenBough = o.kind === 'golden' && graftTrigger(this, 'golden_cache') !== null;
      this.lootPieces(sim, u, o.kind === 'golden' && !goldenBough ? GOLDEN_PIECES : 1, 'cache');
      manaShare(u, CACHE_MANA);
      if (goldenBough) offerOnTrigger(this, sim, u.id, 'golden_cache');
      if (t.caches === 2) offerOnTrigger(this, sim, u.id, 'second_cache');
    }
    // What makes a match a story, each its own module.
    stepSeedfalls(this, sim);
    stepRisings(this, sim);
    stepMarks(this, sim);
    stepBurrs(this, sim);
    stepClamors(this, sim);
    stepGrafts(this, sim);
    stepLastLight(this, sim);
    stepFevertide(this, sim);
    // The end.
    if (s.stage !== 'play') return;
    if (this.variant === 'one_life' && this.crew > 1) {
      const standing = this.crewsStanding(sim);
      if (standing.length === 1) s.winnerTeam = standing[0]!;
      if (standing.length <= 1) this.finish(sim);
    } else if (this.variant === 'one_life') {
      const alive = this.champions(sim).filter((u) => !u.dead);
      if (alive.length === 1) s.winnerId = alive[0]!.id;
      if (alive.length <= 1) this.finish(sim);
    } else if (time + 1e-9 >= s.endsAt) {
      if (this.crew > 1) s.winnerTeam = this.crewRanking(sim)[0] ?? null;
      else s.winnerId = respawnRanking(this.standings(sim))[0] ?? null;
      this.finish(sim);
    }
  }

  // One life in Crews, after the deaths: every champion fallen this tick is
  // out for good, worst first as in Solo; a crew whose last champion fell
  // is out, the crews out on one tick placed by the most health one of
  // their fallen had before it (score.ts placeFallen over crews), the best
  // of them the winner when no crew is left. Each champion of a crew out is
  // told its crew's place, with whoever took its last champion down.
  private crewsFallen(sim: Sim): void {
    const s = this.state;
    const order = [...this.fallen].sort((a, b) => a.hpBefore - b.hpBefore || b.id - a.id);
    for (const f of order) {
      s.eliminated.push(f.id);
      clearOffers(this, f.id);
    }
    const standing = new Set(this.crewsStanding(sim));
    const out = new Map<number, Fallen>();
    const killers = new Map<number, number>();
    for (const f of order) {
      const team = sim.units.get(f.id)?.team;
      if (team === undefined || standing.has(team)) continue;
      const had = out.get(team);
      if (!had || f.hpBefore > had.hpBefore) out.set(team, { id: team, hpBefore: f.hpBefore });
      killers.set(team, this.fallenKiller.get(f.id) ?? 0);
    }
    for (const { id: team, place } of placeFallen([...out.values()], this.crewsBefore)) {
      if (place === 1) {
        s.winnerTeam = team;
        continue;
      }
      s.crewsOut.push(team);
      const killerId = killers.get(team) ?? 0;
      for (const u of this.champions(sim)) {
        if (u.team === team) this.emit(sim, { type: 'royale_out', unitId: u.id, killerId, place });
      }
    }
  }

  // The crews with a champion standing, by team.
  crewsStanding(sim: Sim): number[] {
    const out = new Set<number>();
    for (const u of this.champions(sim)) if (!u.dead) out.add(u.team);
    return [...out].sort((a, b) => a - b);
  }

  // A bout after the deaths: its count and goals fed the tick's events,
  // then its end once its result has stood (bouts/end.ts), the first of its
  // ranking the winner.
  private stepRound(sim: Sim): void {
    stepSweep(this, sim);
    stepBout(this, sim, sim.tickEvents());
    if (this.state.stage !== 'play' || !settleBout(this, sim)) return;
    const b = this.state.bout!;
    this.state.winnerId = b.seats[b.ranking![0]!] ?? null;
    this.finish(sim);
  }

  // The end: in Crews the winner is the winning crew's best champion (the
  // first of it in the ranking), in Solo the winning crew is the winner's.
  private finish(sim: Sim): void {
    const s = this.state;
    if (this.crew > 1) {
      const team = s.winnerTeam;
      s.winnerId =
        team === null
          ? null
          : (this.ranking(sim).find((id) => sim.units.get(id)?.team === team) ?? null);
    } else if (s.winnerId !== null) {
      s.winnerTeam = sim.units.get(s.winnerId)?.team ?? null;
    }
    s.stage = 'over';
    this.emit(sim, { type: 'royale_end', winnerId: s.winnerId });
  }

  standings(sim: Sim): Standing[] {
    return this.champions(sim).map((u) => ({
      id: u.id,
      score: this.state.scores.get(u.id) ?? 0,
      deaths: u.deaths,
    }));
  }

  // The crews' order, best first, by team: in Respawn by the crew's score
  // (then its deaths, then the lower team); in One life the winning crew,
  // the crews still standing by the most health one of them has (when it
  // is cut short), then the crews out, the last out first.
  crewRanking(sim: Sim): number[] {
    const champs = this.champions(sim);
    if (this.variant === 'respawn') {
      return respawnRanking(crewStandings(champs, this.state.crewScores));
    }
    const s = this.state;
    const best = new Map<number, number>();
    for (const u of champs) {
      if (u.dead) continue;
      best.set(u.team, Math.max(best.get(u.team) ?? 0, u.hp));
    }
    const standing = [...best.keys()]
      .filter((t) => t !== s.winnerTeam)
      .sort((a, b) => (best.get(b) ?? 0) - (best.get(a) ?? 0) || a - b);
    const out = [...s.crewsOut].reverse().filter((t) => t !== s.winnerTeam);
    return [...(s.winnerTeam !== null ? [s.winnerTeam] : []), ...standing, ...out];
  }

  // The final order, best first: by score in Respawn, by survival in One
  // life (the ones still standing first, by health, when it is cut short).
  // In Crews crew by crew (crewRanking), and within a crew the same way.
  ranking(sim: Sim): number[] {
    const b = this.state.bout;
    if (b) return boutRanking(this, sim).map((seat) => b.seats[seat]!);
    if (this.crew > 1) return this.crewMembersRanking(sim);
    if (this.variant === 'respawn') return respawnRanking(this.standings(sim));
    const out = oneLifeRanking(this.state.winnerId, this.state.eliminated);
    const listed = new Set(out);
    const standing = this.champions(sim)
      .filter((u) => !listed.has(u.id))
      .sort((a, b) => b.hp - a.hp || a.id - b.id)
      .map((u) => u.id);
    return this.state.winnerId === null
      ? [...standing, ...out]
      : [out[0]!, ...standing, ...out.slice(1)];
  }

  private crewMembersRanking(sim: Sim): number[] {
    const champs = this.champions(sim);
    const byId = new Map(champs.map((u) => [u.id, u]));
    const stand = new Map(this.standings(sim).map((st) => [st.id, st]));
    const outAt = new Map(this.state.eliminated.map((id, i) => [id, i]));
    const within =
      this.variant === 'respawn'
        ? (a: number, b: number) => compareStanding(stand.get(a)!, stand.get(b)!)
        : (a: number, b: number) => {
            const oa = outAt.get(a);
            const ob = outAt.get(b);
            if (oa === undefined && ob === undefined) {
              return (byId.get(b)?.hp ?? 0) - (byId.get(a)?.hp ?? 0) || a - b;
            }
            if (oa === undefined) return -1;
            if (ob === undefined) return 1;
            return ob - oa;
          };
    return byCrews(this.crewRanking(sim), champs, within);
  }

  // The champions still in: alive in One life, every seat in Respawn.
  alive(sim: Sim): number {
    const champs = this.champions(sim);
    return this.variant === 'one_life' ? champs.filter((u) => !u.dead).length : champs.length;
  }

  // The mode's block of a seat's observation (policy.ts ObsRoyale): what
  // every player knows, shared by every seat on the tick, and the seat's
  // own share.
  observe(sim: Sim, u: Unit): ObsRoyale {
    const s = this.state;
    if (this.obsTick !== sim.tickCount || !this.obsShared) {
      this.obsTick = sim.tickCount;
      this.obsShared = {
        dusk: s.dusk,
        caches: s.caches
          .filter((c) => c.present)
          .map((c) => ({
            id: c.id,
            x: c.pos.x,
            y: c.pos.y,
            z: c.pos.z,
            golden: c.kind === 'golden',
            kind: c.kind,
          })),
        pads: s.pads,
        alive: this.alive(sim),
      };
      this.obsAnchors = this.sided ? sideLeads(sim) : this.crew > 1 ? this.anchors(sim) : new Map();
    }
    const opening = openingBy(s.caches, u.id);
    const drop = (s.stage === 'drop' ? s.drops.get(u.id) : s.respawnPicks.get(u.id)) ?? null;
    let leader: ObsRoyale['leader'] = null;
    if (s.leaderId !== null) {
      const lu = sim.units.get(s.leaderId);
      const shown = sim.time - s.leaderShownAt <= MARK_SHOWN_S && s.leaderShownAt > s.dropEndsAt;
      leader = {
        id: s.leaderId,
        score: s.scores.get(s.leaderId) ?? 0,
        ...(shown && lu && lu.pos.y !== undefined
          ? { at: { x: lu.pos.x, y: lu.pos.y, z: lu.pos.z } }
          : {}),
      };
    }
    return {
      variant: s.variant,
      stage: s.stage,
      dropEndsAt: s.dropEndsAt,
      endsAt: s.endsAt,
      ...this.obsShared,
      drop: drop ? { ...drop } : null,
      opening: opening ? { cacheId: opening.id, since: opening.openSince } : null,
      flying: this.flights.has(u.id),
      score: s.scores.get(u.id) ?? 0,
      leader,
      ...observeGrafts(this, sim, u),
      ...observeSeedfalls(this, sim, u),
      ...observeRisings(this, sim, u),
      ...observeMarks(this, sim, u),
      ...observeBurr(this, sim, u),
      ...observeClamors(this, sim, u),
      ...observeGrace(this, sim, u),
      ...(this.crew > 1 || this.sided ? { anchor: this.obsAnchors.get(u.team) ?? null } : {}),
      ...observeBout(this, sim, u),
      ...observeFevertide(this, sim),
    };
  }

  // Each crew's anchor (ObsRoyale.anchor), by team: its first champion
  // standing that a person plays, else its first standing, in unit id
  // order. Nothing outside the crew reads it: the house brain keeps to it
  // (bot/brain.ts regroup).
  anchors(sim: Sim): Map<number, number> {
    const out = new Map<number, number>();
    const person = new Set<number>();
    for (const u of this.champions(sim)) {
      if (u.dead) continue;
      const mine = !sim.policies.has(u.id);
      if (!out.has(u.team) || (mine && !person.has(u.team))) {
        out.set(u.team, u.id);
        if (mine) person.add(u.team);
      }
    }
    return out;
  }

  // The mode's moving parts as plain data, and back (the sim's world
  // checkpoint carries them; snapshot.ts deep-copies).
  snapshot() {
    return {
      state: this.state,
      flights: this.flights,
      padHold: this.padHold,
      builds: this.builds,
      skills: this.skills,
      lastActAt: this.lastActAt,
      graces: this.graces,
      upstarts: this.upstarts,
      graftTally: this.graftTally,
      tally: this.tally,
    };
  }

  restore(s: ReturnType<RoyaleMode['snapshot']>): void {
    this.state = s.state;
    this.flights = s.flights;
    this.padHold = s.padHold;
    this.builds = s.builds;
    this.skills = s.skills;
    this.lastActAt = s.lastActAt;
    this.graces = s.graces;
    this.upstarts = s.upstarts;
    this.graftTally = s.graftTally;
    this.tally = s.tally;
    this.obsTick = -1;
    this.obsShared = null;
  }
}
