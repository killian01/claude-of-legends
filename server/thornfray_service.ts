// A Thornfray on the server (CONTEXT.md: Thornfray, Bout; ADR 0035;
// docs/design/thornfray.md), hosted beside the battle royale and not inside
// it. A person enters one game by its id and joins that game's gathering,
// or opens it (server/thornfray_gather.ts). A gathering starts full, at its
// clock or on its opener's Start now: the eight seats are dealt once for
// the match (server/thornfray_match.ts), and each round of its game is a
// RoyaleMatch of those seats built by the factory with the bout
// (src/net/replay.ts buildBoutSim), its drop the countdown. Once a round is
// decided its result stands a few seconds on its sim, nothing counting any
// more: no points are banked from there. Its sim over, its result goes to
// the ledger, its replay is saved under its own numeric id, and the next
// round is built at once; every person is moved onto its unit ids with a
// match_start that carries the seats, their connection's matchId kept on
// the Thornfray's id. The last round's end pays the match's places
// (server/thornfray_points.ts) and tells each person their
// thornfray_result; no round sends a royale_result. A person who leaves
// keeps their seat for the match, played by its bot until they come back.
// Transport-agnostic: main.ts hands it the socket's messages first and its
// deps.

import type { Place } from '../src/net/commons';
import type { FrayResult } from '../src/net/fray_wire';
import type { Mode } from '../src/net/progress';
import { type ClientMsg, type ServerMsg, stepOnWire } from '../src/net/protocol';
import type { FrayGame, FrayGameId } from '../src/sim/content/bouts/games';
import { matchOver, recordBout } from '../src/sim/royale/bouts/ledger';
import { sideOfSeat } from '../src/sim/royale/bouts/sides';
import { bankAwards } from './points';
import type { Finish } from './progress';
import { ROYALE_VERBS } from './royale_commands';
import { RoyaleMatch, type RoyalePlayer, type RoyaleReplay } from './royale_match';
import { type RoyalePerson, type RoyalePick, royalePick } from './royale_seats';
import {
  ROYALE_MAX_FAILURES,
  ROYALE_REJOIN_GRACE_MS,
  ROYALE_SCORE_EVERY_TICKS,
  type RoyaleClient,
} from './royale_service';
import type { RoyaleSimFactory } from './royale_sim';
import { type ChangedSeat, type SeatChange, seatChangeSends } from './seat_change';
import { buildSeatReport, doorOnWire, type SeatEnd, type SeatReport } from './seat_report';
import { SkinCount } from './skin_count';
import { dressed, type Wearable } from './skin_door';
import { pacedEvents, type SnapPace } from './snap_pace';
import {
  type Gathering,
  gatheringStarts,
  gatherSecondsLeft,
  gatherStatus,
  joinGathering,
  leaveGathering,
  openGathering,
  pressStartNow,
} from './thornfray_gather';
import {
  dealThornfray,
  endRows,
  matchPlaces,
  nextBoutBuild,
  type SeatShown,
  seatOfOwner,
  sideResult,
  type ThornfrayMatch,
} from './thornfray_match';
import { type ThornfrayPointsSeat, thornfrayEndAwards } from './thornfray_points';
import {
  countersOf,
  foldStint,
  newTally,
  type SeatTally,
  type UnitCounters,
} from './thornfray_seat';
import { boutStartBlock } from './thornfray_snapshot';

// What a Thornfray costs the server, in 5v5 matches against MAX_MATCHES
// (server/main.ts): eight champions, one bout at a time.
export const THORNFRAY_MATCH_WEIGHT = 1;
// Every champion of the roster may be picked, as in the battle royale.
const THORNFRAY_ROSTER = null;
// The messages that take a person into another door: one in a gathering
// leaves it on the way.
const ENTERING: ReadonlySet<string> = new Set([
  'royale',
  'queue',
  'create_lobby',
  'join_lobby',
  'spectate',
]);

export interface ThornfrayDeps {
  send(clientId: number, msg: ServerMsg): void;
  // How often a person's connection takes its snapshots (server/
  // snap_pace.ts); unset, every tick.
  pace?(clientId: number): SnapPace | undefined;
  client(clientId: number): RoyaleClient | undefined;
  // The bouts' sim builder (the battle royale's factory, handed the bout);
  // null while the mode is not open.
  factory: RoyaleSimFactory | null;
  // The games a person may enter (server/thornfray_pool.ts): none, and the
  // mode is not open.
  games: readonly FrayGame[];
  newMatchId(): number;
  newSeed(matchId: number): number;
  // How many 5v5 matches' worth the server still takes.
  capacityLeft(): number;
  // Out of the 5v5's queues: one seat at a time.
  leaveQueues(clientId: number): void;
  // Whether a line holds a seat in another mode (the battle royale), which
  // keeps it out of a Thornfray until it leaves there. Unset, none does.
  seatedElsewhere?(owner: number): boolean;
  // Banks points on a line (ADR 0027), answering the new total or null.
  bank(owner: number, delta: number): number | null;
  finishProgress?(owner: number, result: Finish): void;
  // A person's match is on their screen, the first time it is.
  started?(owner: number, place: Place, championId: string): void;
  // Whether an owner never banked a battle royale award.
  newcomer?(owner: number): boolean;
  appendSeat(rec: SeatReport): void;
  // The seat's line is written: what the connection measured for it is
  // the next seat's to start over (server/seat_report.ts).
  seatOver?(clientId: number): void;
  // Keeps a bout's replay under its own id.
  saveReplay(matchId: number, record: RoyaleReplay): void;
  now(): number;
  log(line: string): void;
  // The skin an owner may wear (server/skin_door.ts); absent, nothing earned.
  wearable?: Wearable;
  // Takedowns of a seat left early, toward its champion's skin.
  countTakedowns?(owner: number, championId: string, takedowns: number, mode: Mode): void;
}

// A person's seat in a Thornfray, kept across its bouts.
interface SeatHolder {
  owner: number;
  name: string;
  guest: boolean;
  pick: RoyalePick;
  newcomer: boolean;
  // The connection in the seat now; null while away, the seat's bot playing.
  clientId: number | null;
  // The match's tick of the last order given (the end's "still playing").
  lastOrderAt: number;
  // The ladder points banked over the match.
  banked: number;
  // The seat report's stints, and where the current one's counters began.
  tally: SeatTally;
  stintFrom: UnitCounters | null;
}

// A round built: its match and its index.
interface BuiltBout {
  match: RoyaleMatch;
  index: number;
}

interface ThornfrayEntry {
  id: number;
  m: ThornfrayMatch;
  // The round being played: its countdown (the drop), its play, then its
  // result.
  match: RoyaleMatch;
  index: number;
  // Every champion's counters as the round was decided, by unit id: what a
  // seat's stint is read from past it. Null while the round plays.
  settled: Map<number, UnitCounters> | null;
  // The replays kept so far, one per bout, in order.
  replayIds: number[];
  // The ticks of the bouts before this one: the match's clock.
  ticksBefore: number;
  // The people's seats, by seat index.
  holders: Map<number, SeatHolder>;
  abandonedAt: number | null;
  failures: number;
  // A seat changed hands since the last tick: the scoreboard follows.
  seatChanged: boolean;
  // The connections whose seat already wrote its report.
  reported: Set<number>;
  // The match's end was begun: one that failed is not paid again.
  ending: boolean;
  // What the seats still owe the earned skins' takedown count.
  skinCount: SkinCount;
}

export class ThornfrayService {
  readonly entries = new Map<number, ThornfrayEntry>();
  // One gathering a game, and its seconds left as last told.
  private readonly gatherings = new Map<FrayGameId, { g: Gathering; told: number }>();
  // The last pick each client entered with.
  private readonly picks = new Map<number, RoyalePick>();
  // The Thornfray each seated client is in, by connection.
  private readonly seated = new Map<number, number>();

  constructor(private readonly deps: ThornfrayDeps) {}

  // Whether this client sits in a Thornfray.
  owns(clientId: number): boolean {
    return this.seated.has(clientId);
  }

  // The game whose gathering this client waits in, null for none.
  private gatheringOf(clientId: number): FrayGameId | null {
    for (const [id, { g }] of this.gatherings) if (g.people.includes(clientId)) return id;
    return null;
  }

  // Whether this client waits in a gathering.
  gathers(clientId: number): boolean {
    return this.gatheringOf(clientId) !== null;
  }

  // Whether a line waits in a gathering or plays a seat in a Thornfray,
  // from any of its tabs. A seat left to its bot does not count: its owner
  // may play elsewhere and come back to it later.
  holds(owner: number): boolean {
    for (const { g } of this.gatherings.values()) {
      if (g.people.some((id) => this.deps.client(id)?.accountId === owner)) return true;
    }
    for (const e of this.entries.values()) {
      for (const h of e.holders.values()) if (h.owner === owner && h.clientId !== null) return true;
    }
    return false;
  }

  // What the Thornfrays cost, in 5v5 matches.
  load(): number {
    return this.entries.size * THORNFRAY_MATCH_WEIGHT;
  }

  // People in a Thornfray and in a gathering, for the landing's line.
  presence(): { playing: number; gathering: number } {
    let playing = 0;
    for (const e of this.entries.values()) {
      for (const h of e.holders.values()) if (h.clientId !== null) playing += 1;
    }
    let gathering = 0;
    for (const { g } of this.gatherings.values()) gathering += g.people.length;
    return { playing, gathering };
  }

  // Who waits in each gathering that still has a seat, for the Commons
  // (server/commons.ts), the first to come first.
  openGatherings(): { place: FrayGameId; owners: number[] }[] {
    const now = this.deps.now();
    return [...this.gatherings].flatMap(([place, { g }]) =>
      gatheringStarts(g, now) === null
        ? [{ place, owners: g.people.flatMap((id) => this.deps.client(id)?.accountId ?? []) }]
        : [],
    );
  }

  // The replays of the Thornfrays still running: held from the prune.
  heldReplayIds(): number[] {
    const out: number[] = [];
    for (const e of this.entries.values()) out.push(...e.replayIds);
    return out;
  }

  // The socket's message, when it is the Thornfray's to answer: true when
  // it was. Asked before the battle royale's.
  handle(client: RoyaleClient, msg: ClientMsg): boolean {
    if (msg.t === 'thornfray') {
      this.enter(client, msg);
      return true;
    }
    const waiting = this.gatheringOf(client.id);
    if (msg.t === 'thornfray_start') {
      const g = waiting === null ? undefined : this.gatherings.get(waiting)?.g;
      if (g && waiting !== null && pressStartNow(g, client.id)) this.startGathered(waiting);
      return true;
    }
    if (waiting !== null) {
      if (msg.t === 'leave') {
        this.leaveGathering(client.id);
        return true;
      }
      if (ENTERING.has(msg.t)) this.leaveGathering(client.id);
      return false;
    }
    const entry = this.entryOf(client.id);
    if (!entry) return false;
    const m = entry.match;
    switch (msg.t) {
      // Nobody picks where to land nor where to come back, nor a Graft.
      case 'drop':
      case 'graft':
        return true;
      case 'leave':
        this.leaveSeat(client, entry, 'menu');
        return true;
      case 'loaded': {
        const champion = m.markLoaded(client.id, doorOnWire(msg.ms));
        if (champion) this.deps.started?.(client.accountId, entry.m.game.id, champion);
        return true;
      }
      case 'step': {
        const step = stepOnWire(msg.id);
        if (step !== null) m.noteStep(client.id, step);
        return true;
      }
      case 'chat':
      case 'ping':
      case 'watch':
        return true;
      default:
        if (!ROYALE_VERBS.has(msg.t)) return false;
        m.handleCommand(client.id, msg);
        this.noteOrder(entry, client.id);
        return true;
    }
  }

  private entryOf(clientId: number): ThornfrayEntry | undefined {
    const id = this.seated.get(clientId);
    return id === undefined ? undefined : this.entries.get(id);
  }

  private holderOf(entry: ThornfrayEntry, clientId: number): SeatHolder | undefined {
    for (const h of entry.holders.values()) if (h.clientId === clientId) return h;
    return undefined;
  }

  private matchTick(entry: ThornfrayEntry): number {
    return entry.ticksBefore + entry.match.sim.tickCount;
  }

  private noteOrder(entry: ThornfrayEntry, clientId: number): void {
    const h = this.holderOf(entry, clientId);
    if (h) h.lastOrderAt = this.matchTick(entry);
  }

  private pickOf(client: RoyaleClient): RoyalePick {
    return this.picks.get(client.id) ?? royalePick({}, THORNFRAY_ROSTER);
  }

  private person(client: RoyaleClient, pick: RoyalePick): RoyalePerson {
    return {
      clientId: client.id,
      owner: client.accountId,
      name: client.name,
      guest: client.guest,
      pick,
      ...(this.deps.newcomer?.(client.accountId) ? { newcomer: true } : {}),
    };
  }

  private holder(person: RoyalePerson): SeatHolder {
    return {
      owner: person.owner,
      name: person.name,
      guest: person.guest,
      pick: person.pick,
      newcomer: person.newcomer === true,
      clientId: person.clientId,
      lastOrderAt: 0,
      banked: 0,
      tally: newTally(),
      stintFrom: null,
    };
  }

  // Entering a game (the 'thornfray' message): back into a seat held in a
  // match of it, else its gathering, joined or opened. A seat held in
  // another game's match is let go: its bot plays it to the end.
  enter(client: RoyaleClient, msg: Extract<ClientMsg, { t: 'thornfray' }>): void {
    const { send } = this.deps;
    const game = this.deps.games.find((g) => g.id === msg.game);
    if (!this.deps.factory || !game) {
      send(client.id, { t: 'error', message: 'This game is not open.' });
      return;
    }
    if (this.owns(client.id) || this.gathers(client.id) || client.matchId !== null) return;
    // One mode per line: a seat this account plays in the battle royale
    // from another tab keeps it out until that tab leaves.
    if (this.deps.seatedElsewhere?.(client.accountId)) {
      send(client.id, { t: 'error', message: 'You are already in another match.' });
      return;
    }
    const asked = royalePick(msg, THORNFRAY_ROSTER);
    this.picks.set(client.id, dressed(this.deps.wearable, client.accountId, asked));
    this.deps.leaveQueues(client.id);
    this.releaseOthers(client.accountId, game.id);
    if (this.rejoin(client)) return;
    // One Thornfray per line: a seat this account holds from another tab
    // keeps it out of every other match until that tab leaves.
    if ([...this.entries.values()].some((e) => seatOfOwner(e.m, client.accountId) !== null)) {
      this.picks.delete(client.id);
      send(client.id, { t: 'error', message: 'You are already in a Thornfray.' });
      return;
    }
    // One seat per line: the same account in two tabs gathers once.
    for (const { g } of this.gatherings.values()) {
      if (g.people.some((id) => this.deps.client(id)?.accountId === client.accountId)) return;
    }
    const open = this.gatherings.get(game.id)?.g;
    if (open && joinGathering(open, client.id)) {
      this.tellGathering(game.id);
      if (gatheringStarts(open, this.deps.now()) === 'full') this.startGathered(game.id);
      return;
    }
    if (this.deps.capacityLeft() < THORNFRAY_MATCH_WEIGHT) {
      send(client.id, { t: 'error', message: 'The server is at capacity, try again in a bit.' });
      return;
    }
    if (open) this.startGathered(game.id);
    this.gatherings.set(game.id, { g: openGathering(client.id, this.deps.now()), told: -1 });
    this.tellGathering(game.id);
  }

  // Where a game's gathering stands, to everyone in it.
  private tellGathering(game: FrayGameId): void {
    const open = this.gatherings.get(game);
    if (!open) return;
    const now = this.deps.now();
    open.told = gatherSecondsLeft(open.g, now);
    for (const id of open.g.people) {
      this.deps.send(id, { t: 'thornfray_gather', game, ...gatherStatus(open.g, now, id) });
    }
  }

  private leaveGathering(clientId: number): void {
    const game = this.gatheringOf(clientId);
    const g = game === null ? undefined : this.gatherings.get(game)?.g;
    if (!g || game === null || !leaveGathering(g, clientId)) return;
    if (g.people.length === 0) this.gatherings.delete(game);
    else this.tellGathering(game);
  }

  // A gathering starts: its people's seats dealt, the first round built.
  private startGathered(gameId: FrayGameId): void {
    const g = this.gatherings.get(gameId)?.g;
    const game = this.deps.games.find((x) => x.id === gameId);
    this.gatherings.delete(gameId);
    if (!g || !game) return;
    const clients: RoyaleClient[] = [];
    for (const id of g.people) {
      const c = this.deps.client(id);
      if (c && c.matchId === null && !clients.some((o) => o.accountId === c.accountId)) {
        clients.push(c);
      }
    }
    if (clients.length === 0) return;
    const refuse = (message: string): void => {
      for (const c of clients) this.deps.send(c.id, { t: 'error', message });
    };
    if (!this.deps.factory || this.deps.capacityLeft() < THORNFRAY_MATCH_WEIGHT) {
      refuse('The server is at capacity, try again in a bit.');
      return;
    }
    const id = this.deps.newMatchId();
    const seed = this.deps.newSeed(id);
    const people = clients.map((c) => this.person(c, this.pickOf(c)));
    let entry: ThornfrayEntry;
    try {
      const m = dealThornfray(people, seed, game);
      const holders = new Map<number, SeatHolder>();
      m.owners.forEach((owner, seat) => {
        const p = people.find((q) => q.owner === owner);
        if (owner !== null && p) holders.set(seat, this.holder(p));
      });
      const built = this.buildBout(m, holders, this.deps.newMatchId());
      entry = {
        id,
        m,
        match: built.match,
        index: built.index,
        settled: null,
        replayIds: [],
        ticksBefore: 0,
        ending: false,
        skinCount: new SkinCount(),
        holders,
        abandonedAt: null,
        failures: 0,
        seatChanged: false,
        reported: new Set(),
      };
    } catch (err) {
      this.deps.log(`thornfray ${id} failed to start: ${String(err)}`);
      refuse('The Thornfray could not start.');
      return;
    }
    this.entries.set(id, entry);
    for (const c of clients) this.seatClient(c, entry);
    this.startStints(entry);
    this.deps.log(`thornfray ${id} (${game.id}) started with ${clients.length} person(s)`);
  }

  // The next bout of a match, built over its seats as they stand: every
  // person in it is seated on it, every seat whose person is away held for
  // them.
  private buildBout(
    m: ThornfrayMatch,
    holders: ReadonlyMap<number, SeatHolder>,
    boutId: number,
  ): BuiltBout {
    const factory = this.deps.factory;
    if (!factory) throw new Error('the Thornfray is not open');
    const clientOf = (owner: number): number | null => {
      for (const h of holders.values()) if (h.owner === owner) return h.clientId;
      return null;
    };
    const build = nextBoutBuild(m, clientOf);
    if (!build) throw new Error('the match is over');
    const people: RoyalePerson[] = [];
    for (const h of holders.values()) {
      if (h.clientId === null) continue;
      people.push({
        clientId: h.clientId,
        owner: h.owner,
        name: h.name,
        guest: h.guest,
        pick: h.pick,
        ...(h.newcomer ? { newcomer: true } : {}),
      });
    }
    const match = new RoyaleMatch(
      boutId,
      build.seed,
      build.kind.base,
      people,
      factory,
      build.seats.length,
      1,
      { seats: build.seats, bout: build.bout },
    );
    holders.forEach((h, seat) => {
      const unitId = match.unitIds[seat];
      if (h.clientId === null && unitId !== undefined) match.reserve(unitId, h.owner);
    });
    return { match, index: build.index };
  }

  private seatClient(client: RoyaleClient, entry: ThornfrayEntry): void {
    client.matchId = entry.id;
    this.seated.set(client.id, entry.id);
    entry.abandonedAt = null;
  }

  // Every person in the bout begins a stint and hears its start, each on
  // its own: one that fails costs only its own, never the people after it.
  // A person whose start failed never heard of the bout, so they leave it
  // once everyone else has heard theirs: the seat's bot plays on, entering
  // again takes the seat back, and the seat is reported when it truly ends.
  private startStints(entry: ThornfrayEntry): void {
    const failed: number[] = [];
    for (const h of entry.holders.values()) {
      if (h.clientId === null) continue;
      try {
        this.beginStint(entry, h);
        this.sendStart(entry, h.clientId);
      } catch (err) {
        failed.push(h.clientId);
        this.deps.log(`thornfray ${entry.id} bout start failed for ${h.name}: ${String(err)}`);
      }
    }
    for (const id of failed) {
      const client = this.deps.client(id);
      if (!client) continue;
      try {
        this.leaveSeat(client, entry, null);
        this.deps.send(id, {
          t: 'error',
          message:
            'The next bout could not start for you. Enter Thornfray again to take your seat back.',
        });
      } catch (err) {
        this.deps.log(`thornfray ${entry.id}: leaving after a failed start: ${String(err)}`);
      }
    }
  }

  private beginStint(entry: ThornfrayEntry, h: SeatHolder): void {
    const p = h.clientId !== null ? entry.match.players.get(h.clientId) : undefined;
    h.stintFrom = p
      ? (entry.settled?.get(p.unitId) ?? countersOf(entry.match.sim.units.get(p.unitId)))
      : null;
  }

  // A stint ends (the round's end, a leave): folded into the seat's tally,
  // nothing past the round's decision counted.
  private foldPlayer(entry: ThornfrayEntry, p: RoyalePlayer): void {
    const h = this.holderOf(entry, p.clientId);
    if (!h) return;
    const unit = entry.settled?.get(p.unitId) ?? countersOf(entry.match.sim.units.get(p.unitId));
    foldStint(h.tally, p.stats, entry.ticksBefore, h.stintFrom ?? unit, unit);
    h.stintFrom = null;
  }

  // A seat left before its end still counts toward the skin.
  private countSeat(entry: ThornfrayEntry, p: RoyalePlayer): void {
    const h = this.holderOf(entry, p.clientId);
    if (!this.deps.countTakedowns || !h?.tally.stats?.orders) return;
    const total = h.tally.unit.kills + h.tally.unit.assists;
    const fresh = entry.skinCount.take(p.owner, total);
    if (fresh > 0) this.deps.countTakedowns(p.owner, h.pick.championId, fresh, 'thornfray');
  }

  private shown(entry: ThornfrayEntry): (seat: number) => SeatShown {
    return (seat) => {
      const unitId = entry.match.unitIds[seat] ?? -1;
      const label = entry.match.seatLabel(unitId);
      const who = label ?? { name: entry.m.seats[seat]?.name ?? '', bot: true };
      if (entry.m.kind.sides !== 'hunter') return who;
      return { ...who, side: entry.match.sim.units.get(unitId)?.team === 1 ? 1 : 0 };
    };
  }

  // The round's start to one person: their champion, the round's variant and
  // the seats (also what a rejoin is told).
  private sendStart(entry: ThornfrayEntry, clientId: number): void {
    const m = entry.match;
    const p = m.players.get(clientId);
    if (!p) return;
    const seat = m.unitIds.indexOf(p.unitId);
    this.deps.send(clientId, {
      t: 'match_start',
      selfUnitId: p.unitId,
      team: p.team,
      teams: m.sim.teamCount,
      royale: {
        v: m.variant,
        seats: m.seatCount,
        tf: boutStartBlock(entry.m, entry.index, m.unitIds, seat, this.shown(entry)),
      },
    });
  }

  // A person who enters another game gives up the seats they left in the
  // matches of the others.
  private releaseOthers(owner: number, game: FrayGameId): void {
    for (const entry of this.entries.values()) {
      if (entry.m.game.id === game) continue;
      const seat = seatOfOwner(entry.m, owner);
      if (seat === null || entry.holders.get(seat)?.clientId !== null) continue;
      entry.holders.delete(seat);
      entry.m.owners[seat] = null;
      const unitId = entry.match.unitIds[seat];
      if (unitId !== undefined) entry.match.release(unitId);
    }
  }

  // A person entering again takes back the seat they own in a running
  // Thornfray, left by the menu or by a closed socket alike: true when they
  // did. Entering is the only way back: every flow's socket says hello on
  // opening (the 5v5, the battle royale, a spectate), and a seat taken back
  // on it sent the bout to a client that never asked for a Thornfray.
  private rejoin(client: RoyaleClient): boolean {
    if (this.owns(client.id) || client.matchId !== null) return false;
    for (const entry of this.entries.values()) {
      const seat = seatOfOwner(entry.m, client.accountId);
      if (seat === null) continue;
      const h = entry.holders.get(seat);
      const unitId = entry.match.unitIds[seat];
      if (!h || h.clientId !== null || unitId === undefined) continue;
      const person: RoyalePerson = {
        clientId: client.id,
        owner: h.owner,
        name: h.name,
        guest: h.guest,
        pick: h.pick,
      };
      const p = entry.match.rejoin(person, unitId);
      if (!p) continue;
      h.clientId = client.id;
      this.seatClient(client, entry);
      this.beginStint(entry, h);
      this.sendStart(entry, client.id);
      this.tellSeat(entry, 'back', p, client.id);
      this.deps.log(`thornfray ${entry.id}: ${client.name} came back`);
      return true;
    }
    return false;
  }

  // Leaving (the pause menu's Leave, or the socket closing): the seat's bot
  // plays on and the seat stays the person's for the match. No `how` when
  // the seat is not over (a failed start): it is reported at the end.
  private leaveSeat(client: RoyaleClient, entry: ThornfrayEntry, how: SeatEnd | null): void {
    const p = entry.match.players.get(client.id);
    if (p) {
      this.foldPlayer(entry, p);
      this.countSeat(entry, p);
    }
    if (how !== null) this.report(client, entry, how);
    const left = entry.match.leave(client.id, true);
    const h = this.holderOf(entry, client.id);
    if (h) h.clientId = null;
    this.unseat(client.id);
    if (left) this.tellSeat(entry, 'left', left, client.id);
    this.noteEmpty(entry);
  }

  // The socket closed with no word.
  disconnect(client: RoyaleClient): void {
    this.leaveGathering(client.id);
    this.picks.delete(client.id);
    const entry = this.entryOf(client.id);
    if (entry) this.leaveSeat(client, entry, 'closed');
  }

  private unseat(clientId: number): void {
    this.seated.delete(clientId);
    const c = this.deps.client(clientId);
    if (c) c.matchId = null;
  }

  private noteEmpty(entry: ThornfrayEntry): void {
    if (entry.abandonedAt !== null) return;
    for (const h of entry.holders.values()) if (h.clientId !== null) return;
    entry.abandonedAt = this.deps.now();
  }

  // A seat changed hands: everyone else in the bout reads who.
  private tellSeat(
    entry: ThornfrayEntry,
    change: SeatChange,
    seat: ChangedSeat & { unitId: number },
    about: number | null,
  ): void {
    entry.seatChanged = true;
    if (entry.match.isOut(seat.unitId)) return;
    const audience = [...entry.match.players.keys()];
    for (const s of seatChangeSends(change, seat, audience, about, !entry.match.over)) {
      this.deps.send(s.to, s.msg);
    }
  }

  private report(client: RoyaleClient, entry: ThornfrayEntry, how: SeatEnd): void {
    if (entry.reported.has(client.id)) return;
    const h = this.holderOf(entry, client.id);
    if (!h?.tally.stats) return;
    entry.reported.add(client.id);
    try {
      this.deps.appendSeat(
        buildSeatReport({
          at: this.deps.now(),
          how,
          queue: 'thornfray',
          game: entry.m.game.id,
          replays: entry.replayIds,
          guest: client.guest,
          dropIn: false,
          mobile: client.mobile,
          browser: client.browser,
          system: client.system,
          country: client.country,
          stats: h.tally.stats,
          tickCount: this.matchTick(entry),
          unit: h.tally.unit,
          pings: client.pings,
          gaps: client.gaps,
          fps: client.fps,
          quality: client.quality,
        }),
      );
    } catch (err) {
      this.deps.log(`seat report append failed: ${String(err)}`);
    }
    this.deps.seatOver?.(client.id);
  }

  // One step of the gatherings and of every Thornfray, at the server's
  // 20 Hz.
  tick(): void {
    const now = this.deps.now();
    for (const [game, { g, told }] of [...this.gatherings]) {
      if (gatheringStarts(g, now) !== null) this.startGathered(game);
      else if (gatherSecondsLeft(g, now) !== told) this.tellGathering(game);
    }
    for (const entry of [...this.entries.values()]) {
      try {
        this.tickOne(entry);
        entry.failures = 0;
      } catch (err) {
        this.deps.log(`thornfray ${entry.id} tick failed: ${String(err)}`);
        entry.failures += 1;
        if (entry.failures > ROYALE_MAX_FAILURES) {
          this.close(entry, true);
          this.deps.log(`thornfray ${entry.id} force-closed after repeated tick failures`);
        }
      }
    }
    for (const entry of [...this.entries.values()]) {
      if (entry.abandonedAt !== null && now - entry.abandonedAt > ROYALE_REJOIN_GRACE_MS) {
        this.close(entry, false);
        this.deps.log(`thornfray ${entry.id} reaped: nobody came back`);
      }
    }
  }

  // The round's actions paid as they come, up to the tick that decides it.
  private bankRound(entry: ThornfrayEntry): void {
    const m = entry.match;
    const seats = [...m.players.values()].map((p) => ({
      clientId: p.clientId,
      owner: p.owner,
      unitId: p.unitId,
      lastCommandAt: p.lastCommandAt,
      // Where a side scores together an ally is no opponent to the points'
      // weight.
      ...(entry.m.kind.sides === 'halves' ? { team: p.team } : {}),
    }));
    bankAwards(m.points.observe(m.sim, m.lastEvents, seats), this.deps.bank, (cid, msg) => {
      m.notePoints(cid, msg.delta);
      const h = this.holderOf(entry, cid);
      if (h) h.banked += msg.delta;
      this.deps.send(cid, msg);
    });
    if (!m.bout?.outcome()) return;
    entry.settled = new Map(m.unitIds.map((id) => [id, countersOf(m.sim.units.get(id))]));
  }

  private tickOne(entry: ThornfrayEntry): void {
    const { send } = this.deps;
    const m = entry.match;
    m.tick();
    if (entry.settled === null) this.bankRound(entry);
    const toAll = m.sim.tickCount % ROYALE_SCORE_EVERY_TICKS === 0 || entry.seatChanged;
    entry.seatChanged = false;
    let score = toAll ? m.buildScore() : null;
    for (const p of m.players.values()) {
      const events = pacedEvents(this.deps.pace?.(p.clientId), m, m.lastEvents, m.over);
      if (events) {
        const snap = m.snapshotFor(p.clientId, events);
        if (snap) send(p.clientId, snap);
      } else m.skipSnapshotFor(p.clientId);
      if (!score && !p.scoreSent) score = m.buildScore();
      if (score && (!p.scoreSent || toAll)) send(p.clientId, score);
      p.scoreSent = true;
    }
    if (m.over) this.endBout(entry);
  }

  // The round's first tick over: its result to the ledger, its replay kept,
  // then the next round at once, or the match's end after the last. A round
  // is kept once: an end that failed after its result went to the ledger
  // goes on from there on the next tick instead of keeping it again, and a
  // match's end that failed closes the match rather than paying it twice.
  private endBout(entry: ThornfrayEntry): void {
    const m = entry.match;
    const host = m.bout;
    if (!host) throw new Error('a Thornfray plays bouts only');
    if (entry.m.ledger.results.length === entry.index) {
      const result = host.result();
      recordBout(entry.m.ledger, result);
      // Each person's stint on its own: one that fails costs only its own.
      for (const p of [...m.players.values()]) {
        try {
          this.foldPlayer(entry, p);
        } catch (err) {
          this.deps.log(`thornfray ${entry.id} stint fold failed: ${String(err)}`);
        }
      }
      entry.ticksBefore += m.sim.tickCount;
      try {
        const replay = m.replayRecord();
        if (replay) {
          this.deps.saveReplay(m.id, replay);
          entry.replayIds.push(m.id);
        }
      } catch (err) {
        this.deps.log(`thornfray ${entry.id} bout ${m.id} replay save failed: ${String(err)}`);
      }
      const winner = entry.m.seats[result.ranking[0] ?? -1]?.name ?? '';
      this.deps.log(
        `thornfray ${entry.id}: round ${entry.index + 1} (${result.kind}) to ${winner}`,
      );
    }
    if (matchOver(entry.m.ledger)) {
      if (entry.ending) {
        this.close(entry, true);
        return;
      }
      entry.ending = true;
      this.endMatch(entry);
      return;
    }
    try {
      const built = this.buildBout(entry.m, entry.holders, this.deps.newMatchId());
      entry.match = built.match;
      entry.index = built.index;
      entry.settled = null;
    } catch (err) {
      this.deps.log(`thornfray ${entry.id} could not build its next round: ${String(err)}`);
      for (const h of entry.holders.values()) {
        if (h.clientId === null) continue;
        this.deps.send(h.clientId, { t: 'error', message: 'The Thornfray could not go on.' });
      }
      this.close(entry, true);
      return;
    }
    entry.seatChanged = true;
    this.startStints(entry);
  }

  // After the last round: the match's places paid to the ladder, each
  // person still in told their result, then let go.
  private endMatch(entry: ThornfrayEntry): void {
    const m = entry.m;
    const places = matchPlaces(m);
    const matchTick = entry.ticksBefore;
    const sides = sideResult(m);
    const people: ThornfrayPointsSeat[] = [];
    entry.holders.forEach((h, seat) => {
      if (h.clientId !== null) {
        people.push({
          clientId: h.clientId,
          owner: h.owner,
          seat,
          lastOrderAt: h.lastOrderAt,
          side: sideOfSeat(m.kind, seat),
        });
      }
    });
    const awards = thornfrayEndAwards(places, people, matchTick, sides?.won ?? null);
    bankAwards(awards, this.deps.bank, (cid, msg) => {
      const h = this.holderOf(entry, cid);
      if (h) {
        h.banked += msg.delta;
        if (h.tally.stats) h.tally.stats.points += msg.delta;
      }
      this.deps.send(cid, msg);
    });
    const shown = (seat: number): SeatShown => {
      const h = entry.holders.get(seat);
      return { name: m.seats[seat]?.name ?? '', bot: !h || h.clientId === null };
    };
    const table = endRows(m, shown);
    for (const p of people) {
      const h = entry.holders.get(p.seat)!;
      const place = places[p.seat] ?? m.seats.length;
      const result: FrayResult = {
        t: 'thornfray_result',
        g: m.game.id,
        won: sides ? sides.won === p.side : place === 1,
        place,
        of: m.seats.length,
        seat: p.seat,
        ...(sides ? { ss: sides.ss } : {}),
        points: h.banked,
        table,
        replays: [...entry.replayIds],
      };
      this.deps.send(p.clientId, result);
      if (h.tally.stats?.orders)
        this.deps.finishProgress?.(p.owner, {
          mode: 'thornfray',
          game: entry.m.game.id,
          champion: h.pick.championId,
          won: result.won,
          kills: h.tally.unit.kills,
          assists: h.tally.unit.assists,
          takedowns: h.tally.unit.kills + h.tally.unit.assists,
          ...entry.skinCount.rest(p.owner, h.tally.unit.kills + h.tally.unit.assists),
          points: h.banked,
        });
      const c = this.deps.client(p.clientId);
      if (c) this.report(c, entry, 'ended');
    }
    this.deps.log(`thornfray ${entry.id} ended with ${people.length} person(s) in`);
    this.close(entry, true);
  }

  private close(entry: ThornfrayEntry, notify: boolean): void {
    for (const h of entry.holders.values()) {
      if (h.clientId === null) continue;
      this.unseat(h.clientId);
      if (notify) this.deps.send(h.clientId, { t: 'match_end' });
      h.clientId = null;
    }
    this.entries.delete(entry.id);
  }
}
