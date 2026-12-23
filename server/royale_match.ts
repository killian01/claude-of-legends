// One live battle royale (ADR 0031): the authoritative sim of the mode and
// the people in it, beside server/match.ts's 5v5. Fifty seats, each its own
// team in Solo, in crews of three or five otherwise (ADR 0034); the people
// who started it on the champions they picked, bots on the rest. A newcomer
// takes a bot's seat (ADR 0025), in Crews in the crew with the most people
// that has one, a bot playing the champion they picked when there is one
// (server/royale_join.ts chooseBotSeat): once the match is in play the
// champion arrives fresh (in Respawn the strongest such seat, lifted to the
// field's level and build, beside a fair first fight, else at a quiet
// spot), in its Grace, its tally from zero (CONTEXT.md: Arrival;
// src/sim/royale/grace.ts). A
// person who leaves hands the seat to the mode's bot, held for them when the
// connection only dropped. A Thornfray's bout (ADR 0035) is one of these
// too: its eight seats dealt once for the whole match and handed in, its
// sim built for the bout, and no end award of its own. Transport-agnostic:
// the service hands it what a socket said and sends what it answers.

import { type ClientMsg, type ServerMsg, type WireStepId, wirePoint } from '../src/net/protocol';
import {
  REPLAY_EVENT_CAP,
  REPLAY_VERSION,
  type ReplayEvent,
  type ReplayPick,
  type RoyaleRecord,
} from '../src/net/replay';
import type { RoyaleResult, RoyaleVariant, SeatLabel } from '../src/net/royale_wire';
import { earnedSkinIndex } from '../src/sim/content/skins';
import { crewSeats } from '../src/sim/royale/crews';
import { takesReturnPick } from '../src/sim/royale/return_pick';
import { seatStrength } from '../src/sim/royale/strength';
import type { RoyaleCrew } from '../src/sim/royale/types';
import { hostile } from '../src/sim/unit';
import { BoutWatch } from './bout_watch';
import {
  freshStats,
  noteMoments,
  orderNumber,
  overlapsCast,
  type SeatStats,
  WALK_STEP_MAX,
  withoutOrderNumber,
} from './match';
import { applyRoyaleCommand, ROYALE_VERBS, resolveGraft } from './royale_commands';
import { RoyaleEncounters } from './royale_encounters';
import { chooseBotSeat } from './royale_join';
import { RoyalePoints } from './royale_points';
import {
  crewRanking,
  finalPlaces,
  type RankedSeat,
  royaleRanking,
  royaleResult,
} from './royale_ranking';
import { FirstReturn } from './royale_recovery';
import { type RoyalePerson, type RoyaleSeat, royaleSeats } from './royale_seats';
import type {
  BoutHost,
  RoyaleBoutArgs,
  RoyaleBuild,
  RoyaleSim,
  RoyaleSimEvent,
  RoyaleSimFactory,
} from './royale_sim';
import { buildRoyaleSnapshot, CACHES_EVERY_TICKS } from './royale_snapshot';
import { SkinCount } from './skin_count';

// The scoreboard follows the champion even while a bot is playing it.
// For Solo Respawn progression, count only the changes while connected.
interface CombatTotals {
  kills: number;
  assists: number;
  takedowns: number;
}

interface SoloCredit extends CombatTotals {
  eligible: boolean;
  lastCommandAt: number;
  points: number;
  // The ladder total sent with the latest successful award for this seat.
  pointsTotal?: number;
}

export interface RoyalePlayer {
  clientId: number;
  // The account, or a Guest's negative id: whose points the seat banks and
  // whose rejoin reservation holds it.
  owner: number;
  name: string;
  guest: boolean;
  unitId: number;
  // Its champion's team, followed when it changes sides (followSides).
  team: number;
  known: Set<number>;
  // The champions whose identity is to be sent again with their next
  // record (reidentify).
  again: Set<number>;
  // sim.tickCount of the last command, for the end's "still playing".
  lastCommandAt: number;
  stats: SeatStats;
  // The anonymous seat report still starts afresh on every connection.
  credit?: {
    start: CombatTotals;
    previous?: SoloCredit;
    pointsTotal?: number;
    liveOrder?: true;
    crestChecked?: true;
  };
  // The client's own order numbers (ClientMsg n), told back as in the 5v5.
  ack: number;
  ackAt: number;
  // Took a bot's seat after the start (ADR 0025).
  dropIn: boolean;
  // Respawn, a drop-in into the match in play: when they landed, and every
  // seat's score then. The rank line and the end card count from there
  // (server/royale_ranking.ts windowStanding), so a seat that came in late
  // is ranked on what it played, not against whole-match scores. Null for
  // a seat from the drop; a rejoin gets back the one it left with.
  window: { from: number; base: Map<number, number> } | null;
  // The caches list, and the scoreboard with every seat's name and bot
  // mark, reached this person at least once.
  cachesSent: boolean;
  scoreSent: boolean;
  // The result was told: out for good (One life), or the end.
  resultSent: boolean;
}

interface SeatState {
  unitId: number;
  team: number;
  // Its body as the clients were last told it (followSides).
  radius: number;
  name: string;
  championId: string;
  // A bot plays it now.
  bot: boolean;
  // The person whose dropped connection this seat waits for, by owner.
  heldFor: number | null;
  // A drop-in's window while the seat waits for them: their rejoin keeps
  // counting since they landed, not since the drop.
  heldWindow?: RoyalePlayer['window'];
  heldCredit?: SoloCredit;
}

// A battle royale's replay (src/net/replay.ts ReplayRecord with the mode's
// block): the seed, the picks and every event that steered the sim, the
// variant, whether the bots played softer and the newcomers' seats, so
// buildRoyaleSim rebuilds it, and the royale rules it ran under
// (ROYALE_RULES_VERSION), which a loader checks (src/net/replay.ts
// royaleReplayPlayable).
export interface RoyaleReplay {
  version: number;
  seed: number;
  picks: readonly ReplayPick[];
  events: readonly ReplayEvent[];
  ticks: number;
  royale: RoyaleRecord;
}

// What a match may be handed beyond its people: its seats dealt already
// (a Thornfray deals its eight once for the match, server/thornfray_match.ts),
// none dealt here then; and a Thornfray's bout, for the factory.
export interface RoyaleMatchOptions {
  seats?: readonly RoyaleSeat[];
  bout?: RoyaleBoutArgs;
}

// Every seat of a match this many seats wide, by default the crew size's
// (src/sim/royale/crews.ts crewSeats: fifty, Trios forty-eight).
export class RoyaleMatch {
  readonly sim: RoyaleSim;
  readonly players = new Map<number, RoyalePlayer>();
  // What the seats still owe the earned skins' takedown count.
  readonly skinCount = new SkinCount();
  readonly points: RoyalePoints;
  // The unit each seat became, in seat order.
  readonly unitIds: readonly number[];
  // A Thornfray's bout: what the server reads of it; null in a battle
  // royale.
  readonly bout: BoutHost | null;
  private readonly seats = new Map<number, SeatState>();
  private encounters?: RoyaleEncounters;
  // A Thornfray's bout: whom each champion out for the round watches.
  private readonly watch: BoutWatch | null;
  private readonly standIn: RoyaleBuild['standIn'];
  private readonly replay: RoyaleBuild['replay'];
  // Every event that steered the sim, as the 5v5 records them
  // (server/match.ts): the people's commands, the drop picks among them,
  // and the seats changing hands.
  readonly replayEvents: ReplayEvent[] = [];
  private events: readonly RoyaleSimEvent[] = [];
  // Every seat's place once the match is over, ranked once.
  private places: Map<number, number> | null = null;

  constructor(
    readonly id: number,
    readonly seed: number,
    readonly variant: RoyaleVariant,
    people: readonly RoyalePerson[],
    factory: RoyaleSimFactory,
    seatCount?: number,
    readonly crew: RoyaleCrew = 1,
    options: RoyaleMatchOptions = {},
  ) {
    const seats = options.seats
      ? [...options.seats]
      : royaleSeats(people, seed, seatCount ?? crewSeats(crew), crew);
    const build = options.bout
      ? factory(seed, variant, seats, crew, options.bout)
      : factory(seed, variant, seats, crew);
    this.sim = build.sim;
    this.standIn = build.standIn;
    this.replay = build.replay;
    this.unitIds = [...build.unitIds];
    this.bout = build.bout ?? null;
    this.watch = this.bout ? new BoutWatch() : null;
    this.points = new RoyalePoints(
      this.sim,
      variant,
      crew > 1 ? this.sim.teamCount : null,
      this.bout === null,
    );
    seats.forEach((s, i) => {
      const unitId = build.unitIds[i];
      if (unitId === undefined) return;
      this.seats.set(unitId, {
        unitId,
        // The team the sim seated the champion on: its crew.
        team: this.sim.units.get(unitId)?.team ?? s.team,
        name: s.name,
        championId: s.championId,
        bot: s.clientId === null,
        heldFor: null,
        radius: this.sim.units.get(unitId)?.radius ?? 0,
      });
    });
    seats.forEach((s, i) => {
      const unitId = build.unitIds[i];
      if (s.clientId === null || unitId === undefined) return;
      const person = people.find((p) => p.clientId === s.clientId);
      if (person) this.seat(person, unitId, false);
    });
  }

  get seatCount(): number {
    return this.seats.size;
  }

  private record(ev: ReplayEvent): void {
    if (this.replayEvents.length < REPLAY_EVENT_CAP) this.replayEvents.push(ev);
  }

  // The match's replay, once it stayed within bounds; null past them.
  replayRecord(): RoyaleReplay | null {
    if (this.replayEvents.length >= REPLAY_EVENT_CAP) return null;
    return {
      version: REPLAY_VERSION,
      seed: this.seed,
      picks: this.replay.picks,
      events: this.replayEvents,
      ticks: this.sim.tickCount,
      royale: this.replay.royale,
    };
  }

  get stage(): 'drop' | 'play' | 'over' {
    return this.sim.royale.stage;
  }

  get over(): boolean {
    return this.sim.royale.stage === 'over';
  }

  get lastEvents(): readonly RoyaleSimEvent[] {
    return this.events;
  }

  // Who holds a seat now, for the names on the wire.
  seatLabel(unitId: number): SeatLabel | undefined {
    const s = this.seats.get(unitId);
    return s ? { name: s.name, bot: s.bot } : undefined;
  }

  // How many people play in each crew now, by team.
  private crewPeople(): Map<number, number> {
    const out = new Map<number, number>();
    for (const p of this.players.values()) out.set(p.team, (out.get(p.team) ?? 0) + 1);
    return out;
  }

  // Out for good: fallen in One life (in Crews, the champion; its crew may
  // stand on).
  isOut(unitId: number): boolean {
    return this.variant === 'one_life' && this.sim.royale.eliminated.includes(unitId);
  }

  private takeable(s: SeatState): boolean {
    return s.bot && s.heldFor === null && !this.isOut(s.unitId);
  }

  // Bot seats a newcomer could take now.
  get openBotSeats(): number {
    let n = 0;
    for (const s of this.seats.values()) if (this.takeable(s)) n += 1;
    return n;
  }

  private combatTotals(unitId: number): CombatTotals {
    const u = this.sim.units.get(unitId);
    return {
      kills: u?.kills ?? 0,
      assists: u?.assists ?? 0,
      // The score can award more than one takedown for a single kill.
      takedowns: this.sim.royale.scores.get(unitId) ?? 0,
    };
  }

  // The personal challenge uses the same score as the result, even if a
  // bot scored before a drop-in or during the player's disconnection.
  private personalScore(credit: NonNullable<RoyalePlayer['credit']>, seat: number): number {
    return (credit.previous?.takedowns ?? 0) + Math.max(0, seat - credit.start.takedowns);
  }

  // Read only at disconnect and finish. Keep one running sum across any
  // number of reconnects. Points were already banked as they were earned.
  soloCredit(p: RoyalePlayer): SoloCredit | undefined {
    if (!p.credit) return undefined;
    const { start, previous } = p.credit;
    const end = this.combatTotals(p.unitId);
    return {
      eligible: p.stats.orders > 0 || previous?.eligible === true,
      lastCommandAt: p.lastCommandAt,
      points: (previous?.points ?? 0) + p.stats.points,
      pointsTotal: p.credit.pointsTotal ?? previous?.pointsTotal,
      kills: (previous?.kills ?? 0) + Math.max(0, end.kills - start.kills),
      assists: (previous?.assists ?? 0) + Math.max(0, end.assists - start.assists),
      takedowns: this.personalScore(p.credit, end.takedowns),
    };
  }

  private seat(
    person: RoyalePerson,
    unitId: number,
    dropIn: boolean,
    previous?: SoloCredit,
  ): RoyalePlayer {
    const s = this.seats.get(unitId);
    const u = this.sim.units.get(unitId);
    const stats = freshStats(this.sim.tickCount, u?.pos.x ?? 0, u?.pos.z ?? 0);
    if (u?.pos.y !== undefined) stats.lastY = u.pos.y;
    const r = this.sim.royale;
    const arrived = dropIn && r.stage === 'play';
    // The seat came down fresh (the Arrival): what it scores from here
    // falls inside every other drop-in's window.
    if (arrived) {
      const score = r.scores.get(unitId) ?? 0;
      for (const other of this.players.values()) other.window?.base.set(unitId, score);
      for (const held of this.seats.values()) held.heldWindow?.base.set(unitId, score);
    }
    const player: RoyalePlayer = {
      clientId: person.clientId,
      owner: person.owner,
      name: person.name,
      guest: person.guest,
      unitId,
      team: s?.team ?? 0,
      known: new Set(),
      again: new Set(),
      lastCommandAt: previous?.lastCommandAt ?? this.sim.tickCount,
      stats,
      ack: 0,
      ackAt: 0,
      dropIn,
      // In Crews the crews are ranked from the drop (the rank line and the
      // result read the crew's), the window keeps when the seat landed.
      window:
        arrived && this.variant === 'respawn'
          ? { from: this.sim.time, base: new Map(r.scores) }
          : null,
      cachesSent: false,
      scoreSent: false,
      resultSent: false,
    };
    if (this.variant === 'respawn' && this.crew === 1 && !this.bout) {
      player.credit = { start: this.combatTotals(unitId), previous };
      this.points.noteCounters(player, player.credit.start);
      this.encounters ??= new RoyaleEncounters();
      stats.human = this.encounters.join(unitId, this.sim.tickCount);
    }
    this.players.set(person.clientId, player);
    return player;
  }

  // The seat changed hands, or its champion changed sides: everyone who
  // knows the champion is sent its identity again, the new name, bot mark,
  // team and body with it.
  private reidentify(unitId: number): void {
    for (const p of this.players.values()) p.again.add(unitId);
  }

  // The champions that changed sides this tick (src/sim/change_side.ts, The
  // Hunt): the seat and the person on it go with them, so that person's
  // orders and sight are their new side's from here on. A champion whose body
  // grew or shrank (royale/bouts/stature.ts) is told again too.
  private followSides(): void {
    for (const s of this.seats.values()) {
      const u = this.sim.units.get(s.unitId);
      if (!u || (u.team === s.team && u.radius === s.radius)) continue;
      s.radius = u.radius;
      this.reidentify(s.unitId);
      if (u.team === s.team) continue;
      s.team = u.team;
      for (const p of this.players.values()) if (p.unitId === s.unitId) p.team = u.team;
    }
  }

  // A newcomer takes a bot's seat (ADR 0025), with the sigils and skin they
  // chose; in play, the champion's Arrival (Sim.beginArrival): fresh inside
  // the light (in Respawn the strongest standing seat of their champion,
  // lifted to the field's level and build at least, beside a fair first
  // fight), in its Grace, its score, kills, deaths and assists from zero on
  // the scoreboard, recorded so a replay re-simulates it on the same tick.
  // During the drop the seat simply lands with everyone. Null when no seat
  // is left to take.
  takeBotSeat(person: RoyalePerson): RoyalePlayer | null {
    const candidates = [...this.seats.values()].filter((s) => this.takeable(s));
    const crewPeople = this.crew > 1 ? this.crewPeople() : null;
    const unitId = chooseBotSeat(
      candidates.map((s) => {
        const u = this.sim.units.get(s.unitId);
        return {
          unitId: s.unitId,
          championId: u?.championId ?? s.championId,
          dead: u?.dead === true,
          out: this.isOut(s.unitId),
          ...(crewPeople ? { crewPeople: crewPeople.get(s.team) ?? 0 } : {}),
          ...(u ? seatStrength(u) : { level: 1, build: 0, grafts: 0 }),
        };
      }),
      person.pick.championId,
      this.variant === 'respawn',
    );
    const s = unitId === null ? undefined : this.seats.get(unitId);
    if (unitId === null || !s) return null;
    this.sim.detachPolicy(unitId);
    this.record({ k: this.sim.tickCount, u: unitId, e: 'bot_off' });
    // The person plays the sigils and skin they chose, not the bot's: the
    // seat is one playing their champion whenever the match has one
    // (chooseBotSeat, royaleSeats deals every champion to the bots).
    // A seat of another champion never dresses them in its earned skin.
    const seated = this.sim.units.get(unitId)?.championId ?? s.championId;
    const borrowed =
      seated !== person.pick.championId && person.pick.skin === earnedSkinIndex(seated);
    const kit = {
      sigils: [...person.pick.sigils] as [string, string],
      skin: borrowed ? 0 : person.pick.skin,
    };
    this.sim.setLoadout(unitId, kit.sigils, kit.skin);
    this.record({ k: this.sim.tickCount, u: unitId, e: 'kit', kit });
    if (this.sim.royale.stage === 'play') {
      this.sim.beginArrival(unitId);
      this.record({ k: this.sim.tickCount, u: unitId, e: 'arrive' });
    }
    s.bot = false;
    s.name = person.name;
    this.reidentify(unitId);
    // A fresh seat's score starts from nothing again.
    this.skinCount.seated(person.owner, 0);
    return this.seat(person, unitId, true);
  }

  // A person leaves the seat: the mode's bot plays it from here, and when
  // `hold` (a dropped connection) the seat waits for its owner to return.
  leave(clientId: number, hold: boolean): RoyalePlayer | null {
    const p = this.players.get(clientId);
    if (!p) return null;
    this.players.delete(clientId);
    this.encounters?.leave(p.unitId);
    const s = this.seats.get(p.unitId);
    if (s) {
      s.bot = true;
      s.heldFor = hold ? p.owner : null;
      s.heldWindow = hold ? p.window : null;
      s.heldCredit = hold ? this.soloCredit(p) : undefined;
      this.standIn(p.unitId);
      this.record({ k: this.sim.tickCount, u: p.unitId, e: 'bot_on' });
      this.reidentify(p.unitId);
    }
    return p;
  }

  heldSoloChampion(owner: number, unitId: number): string | undefined {
    if (this.over || this.variant !== 'respawn' || this.crew !== 1 || this.bout) return;
    const seat = this.seats.get(unitId);
    if (seat?.heldFor !== owner || !seat.bot) return;
    return this.sim.units.get(unitId)?.championId ?? undefined;
  }

  // The seat held for `person` (a dropped connection) is theirs again; a
  // drop-in's window with it (a phone put away and taken out again keeps
  // its count since landing).
  rejoin(person: RoyalePerson, unitId: number): RoyalePlayer | null {
    const s = this.seats.get(unitId);
    if (!s || s.heldFor !== person.owner || !s.bot) return null;
    this.sim.detachPolicy(unitId);
    this.record({ k: this.sim.tickCount, u: unitId, e: 'bot_off' });
    s.bot = false;
    s.heldFor = null;
    s.name = person.name;
    this.reidentify(unitId);
    const window = s.heldWindow ?? null;
    s.heldWindow = null;
    const p = this.seat(person, unitId, false, s.heldCredit);
    s.heldCredit = undefined;
    p.window = window;
    return p;
  }

  // A bot's seat held for its owner from the start (a Thornfray's bout
  // built while the seat's person was away): their rejoin takes it back.
  reserve(unitId: number, owner: number): void {
    const s = this.seats.get(unitId);
    if (s?.bot) s.heldFor = owner;
  }

  // The reservation on a seat ran out: a newcomer may take it.
  release(unitId: number): void {
    const s = this.seats.get(unitId);
    if (s) {
      s.heldFor = null;
      s.heldWindow = null;
      s.heldCredit = undefined;
    }
  }

  // The landing point a person picked during the drop, or in Respawn's
  // play the point they picked to come back at while dead (src/sim/royale/
  // return_pick.ts): a pick the sim would refuse is not recorded.
  pickDrop(clientId: number, x: unknown, y: unknown, z: unknown): void {
    const p = this.players.get(clientId);
    if (!p) return;
    const r = this.sim.royale;
    const dead = this.sim.units.get(p.unitId)?.dead === true;
    if (r.stage !== 'drop' && !takesReturnPick(r.variant, r.stage, dead)) return;
    const at = wirePoint(x, z, y);
    if (!at || at.y === undefined) return;
    p.lastCommandAt = this.sim.tickCount;
    const pick = { x: at.x, y: at.y, z: at.z };
    this.record({ k: this.sim.tickCount, u: p.unitId, e: 'cmd', c: { t: 'drop', ...pick } });
    this.sim.pickDrop(p.unitId, pick);
    if (dead && r.respawnPicks.has(p.unitId)) p.stats.recovery?.pick();
  }

  handleCommand(clientId: number, msg: ClientMsg): void {
    const p = this.players.get(clientId);
    if (!p || !ROYALE_VERBS.has(msg.t)) return;
    p.lastCommandAt = this.sim.tickCount;
    p.stats.orders += 1;
    p.stats.kinds[msg.t] = (p.stats.kinds[msg.t] ?? 0) + 1;
    if (p.stats.firstOrderTick === null) p.stats.firstOrderTick = this.sim.tickCount;
    const n = orderNumber(msg);
    if (n !== undefined && Number.isSafeInteger(n) && n > p.ack) {
      p.ack = n;
      p.ackAt = this.sim.time;
    }
    const cmd = msg.t === 'graft' ? resolveGraft(this.sim, p.unitId, msg) : withoutOrderNumber(msg);
    if (!cmd) return;
    if (overlapsCast(this.sim.units.get(p.unitId), cmd, this.sim.time)) return;
    this.record({ k: this.sim.tickCount, u: p.unitId, e: 'cmd', c: cmd });
    const taken = applyRoyaleCommand(this.sim, p.team, p.unitId, cmd);
    if (taken === 'graft' && p.stats.human) p.stats.firstGraftTick ??= this.sim.tickCount;
    if (taken !== 'order' || !p.credit || this.stage !== 'play') return;
    const self = this.sim.units.get(p.unitId);
    if (!self || self.dead) return;
    // Visibility alone includes yourself, teammates and dead teammates.
    if (cmd.t === 'attack') {
      const target = this.sim.units.get(cmd.targetId);
      if (!target || target.dead || !hostile(self, target)) return;
    }
    p.credit.liveOrder = true;
    p.stats.recovery?.order();
  }

  // Answers the seat's champion the first time, null every other time.
  markLoaded(clientId: number, doorMs: number | null = null): string | null {
    const p = this.players.get(clientId);
    if (!p || p.stats.loadedTick !== null) return null;
    p.stats.loadedTick = this.sim.tickCount;
    p.stats.doorMs = doorMs;
    return this.sim.units.get(p.unitId)?.championId ?? null;
  }

  noteStep(clientId: number, id: WireStepId | 'off'): void {
    const p = this.players.get(clientId);
    if (p && !p.stats.steps.includes(id)) p.stats.steps.push(id);
  }

  notePoints(clientId: number, delta: number, total?: number): void {
    const p = this.players.get(clientId);
    if (!p) return;
    p.stats.points += delta;
    if (p.credit && total !== undefined) p.credit.pointsTotal = total;
  }

  tick(): readonly RoyaleSimEvent[] {
    this.events = this.sim.tick();
    if (this.bout) this.followSides();
    this.encounters?.note(this.events, this.sim.tickCount);
    this.watch?.note(this.events);
    for (const p of this.players.values()) {
      const u = this.sim.units.get(p.unitId);
      if (!u) continue;
      const dy = (u.pos.y ?? 0) - (p.stats.lastY ?? 0);
      const step = Math.hypot(u.pos.x - p.stats.lastX, dy, u.pos.z - p.stats.lastZ);
      if (!u.dead && step <= WALK_STEP_MAX) p.stats.walked += step;
      p.stats.lastX = u.pos.x;
      p.stats.lastZ = u.pos.z;
      if (u.pos.y !== undefined) p.stats.lastY = u.pos.y;
      noteMoments(p.stats, p.unitId, this.events, this.sim.tickCount, this.isChampion);
      if (p.stats.human && p.stats.firstDeathTick === this.sim.tickCount)
        p.stats.recovery = new FirstReturn(this.sim, p.unitId);
      else p.stats.recovery?.step(this.sim, p.unitId, u.dead, this.events);
    }
    return this.events;
  }

  private readonly isChampion = (id: number): boolean =>
    this.sim.units.get(id)?.kind === 'champion';

  // Whether the match is over for this person (One life): their champion out
  // for good in Solo, its whole crew out in Crews (a fallen champion whose
  // crew stands watches on). The winner's ends with the match.
  finishedFor(p: RoyalePlayer): boolean {
    if (this.variant !== 'one_life') return false;
    const r = this.sim.royale;
    if (this.crew === 1) return r.eliminated.includes(p.unitId);
    return r.crewsOut.includes(this.sim.units.get(p.unitId)?.team ?? p.team);
  }

  // The people whose One life is over and who have not been told their
  // result: out this tick, or out while they were away and back again
  // (rejoin), when the tick that put them out told nobody.
  resultsDue(): RoyalePlayer[] {
    return [...this.players.values()].filter((p) => !p.resultSent && this.finishedFor(p));
  }

  // `events`: what the snapshot tells, this tick's unless the connection
  // skipped some (server/snap_pace.ts) and their events ride this one.
  snapshotFor(clientId: number, events: readonly RoyaleSimEvent[] = this.events): ServerMsg | null {
    const p = this.players.get(clientId);
    if (!p) return null;
    const caches = !p.cachesSent || this.sim.tickCount % CACHES_EVERY_TICKS === 0;
    p.cachesSent = true;
    if (this.over && !this.places) this.places = this.finalPlaces();
    const finalPlace = this.places?.get(p.unitId);
    const watched = this.watch?.of(this.sim, p.unitId);
    const snapshot = buildRoyaleSnapshot(
      this.sim,
      { unitId: p.unitId, team: p.team, known: p.known, again: p.again, seat: p },
      events,
      {
        seat: (id) => this.seatLabel(id),
        seats: this.seats.size,
        people: this.players.size,
        caches,
        ...(finalPlace !== undefined ? { finalPlace } : {}),
        ...(p.window ? { windowBase: p.window.base } : {}),
        ...(this.bout ? { bout: this.bout } : {}),
        ...(watched ? { watched } : {}),
      },
    );
    if (p.credit && snapshot.t === 'snap' && snapshot.royale?.score !== undefined) {
      const own = this.personalScore(p.credit, snapshot.royale.score);
      if (own !== snapshot.royale.score) snapshot.royale.creditedScore = own;
    }
    return snapshot;
  }

  // This tick's snapshot does not go to the connection (server/
  // snap_pace.ts): a caches list it would have carried comes with the next.
  skipSnapshotFor(clientId: number): void {
    const p = this.players.get(clientId);
    if (p && this.sim.tickCount % CACHES_EVERY_TICKS === 0) p.cachesSent = false;
  }

  // The scoreboard, the seat's name and bot mark on every line.
  buildScore(): ServerMsg {
    const rows = this.sim.scoreboard().map((r) => {
      const s = this.seats.get(r.unitId);
      return { ...r, player: s?.name ?? null, ...(s?.bot ? { b: 1 as const } : {}) };
    });
    return { t: 'score', rows };
  }

  rankedSeats(): RankedSeat[] {
    return [...this.seats.values()].map((s) => ({
      unitId: s.unitId,
      name: s.name,
      championId: this.sim.units.get(s.unitId)?.championId ?? s.championId,
      bot: s.bot,
      deaths: this.sim.units.get(s.unitId)?.deaths ?? 0,
      team: s.team,
    }));
  }

  // Every seat's place at the end: its own in Solo, its crew's in Crews,
  // the bout's ranking in a Thornfray's bout.
  private finalPlaces(): Map<number, number> {
    if (this.bout) {
      const ranking = this.bout.ranking();
      return new Map(ranking.map((seat, i) => [this.unitIds[seat] ?? -1, i + 1]));
    }
    const seats = this.rankedSeats();
    if (this.crew === 1) return finalPlaces(royaleRanking(this.sim.royale, seats));
    const crewPlace = finalPlaces(crewRanking(this.sim.royale, seats));
    return new Map(seats.map((s) => [s.unitId, crewPlace.get(s.team ?? -1) ?? crewPlace.size]));
  }

  resultFor(clientId: number): RoyaleResult | null {
    const p = this.players.get(clientId);
    if (!p) return null;
    const r = this.sim.royale;
    const result = royaleResult(r, this.rankedSeats(), p.unitId, p.window?.base ?? null);
    // Respawn: how long the seat was the person's, for the end card's
    // "in 6:12".
    if (this.variant === 'respawn') {
      result.held = Math.max(0, Math.round(this.sim.time - (p.window?.from ?? r.dropEndsAt)));
    }
    // The Grafts the seat took, in order, for the end card.
    const grafts = r.grafts.get(p.unitId);
    if (grafts && grafts.length > 0) result.grafts = [...grafts];
    return result;
  }
}
