// The battle royale on the server (ADR 0031): entering one, the matches it
// runs, their end, and the next. A person who asks for a variant and a crew
// size (Solo, Trios or Fives, ADR 0034) joins the liveliest running match
// of it that still takes people, in a bot's seat (server/royale_join.ts,
// ADR 0025), else a new match starts at once with them and bots on every
// other seat. Each tick runs every match, banks what the
// people earned (server/royale_points.ts), sends each person their own
// snapshot, and tells a person their result when they are out for good
// (One life) or the match ends. Respawn then lets every person go, and its
// end screen's Play the next match enters anew, dropping into the match
// kept running for visitors; One life lingers on its end screen, whose Play
// again enters anew. A dropped connection leaves the seat to the mode's
// bot, held for its owner for a minute. Transport-agnostic: main.ts hands
// it the socket's messages through one case and its deps.

import { randomBytes } from 'node:crypto';
import { validSoloKey } from '../src/game/solo_invite';
import type { Place } from '../src/net/commons';
import type { Mode, SoloResume } from '../src/net/progress';
import { type ClientMsg, type ServerMsg, stepOnWire } from '../src/net/protocol';
import type { RoyaleResult, RoyaleVariant } from '../src/net/royale_wire';
import type { SoloCrestAward } from '../src/net/solo_crests';
import type { RoyaleCrew } from '../src/sim/royale/types';
import { bankAwards } from './points';
import type { Finish } from './progress';
import { ROYALE_VERBS } from './royale_commands';
import { chooseRoyaleMatch, type RoyaleCandidate, takesPeople } from './royale_join';
import { RoyaleMatch, type RoyalePlayer, type RoyaleReplay } from './royale_match';
import { RoyaleRally } from './royale_rally';
import { respawnSeatTally } from './royale_ranking';
import { type RoyalePerson, type RoyalePick, royalePick } from './royale_seats';
import type { RoyaleSimFactory } from './royale_sim';
import { type ChangedSeat, type SeatChange, seatChangeSends } from './seat_change';
import {
  buildSeatReport,
  doorOnWire,
  type SeatBrowser,
  type SeatEnd,
  type SeatReport,
  type SeatSystem,
  type SeenQuality,
} from './seat_report';
import { dressed, type Wearable } from './skin_door';
import { pacedEvents, type SnapPace } from './snap_pace';
import { SoloRematches } from './solo_again';
import { type SoloChoice, SoloRooms } from './solo_room';

// What a match of fifty champions costs the server, counted in 5v5
// matches against MAX_MATCHES (server/main.ts): its champions are five
// matches' worth, and the champions and their bots are most of a tick.
export const ROYALE_MATCH_WEIGHT = 5;
// Every champion of the roster may be picked in a battle royale (ADR 0031:
// the ten, quick pick), whatever the 5v5's collection holds (ADR 0018): a
// Guest who picked Dain played Torv, the first of the Guests' starters
// (a playtest, 2026-10-03).
const ROYALE_ROSTER = null;
// A dropped connection's seat waits this long for its owner.
export const ROYALE_REJOIN_GRACE_MS = 60_000;
// One life's end screen: the finished match stays this long.
export const ROYALE_LINGER_MS = 20_000;
// The scoreboard every five seconds: fifty lines are heavier than ten.
export const ROYALE_SCORE_EVERY_TICKS = 100;
// A match whose ticks keep failing is closed rather than retried forever.
export const ROYALE_MAX_FAILURES = 200;

// What the service reads of a connection (server/main.ts Client).
export interface RoyaleClient {
  readonly id: number;
  // The account, or a Guest's negative id.
  readonly accountId: number;
  readonly name: string;
  readonly guest: boolean;
  // The match the socket is seated in, set here for a battle royale so the
  // 5v5's doors stay shut while it plays.
  matchId: number | null;
  readonly country: string | null;
  readonly mobile: boolean;
  readonly browser: SeatBrowser;
  readonly system: SeatSystem;
  readonly pings: readonly number[];
  readonly gaps: readonly number[];
  readonly fps: readonly number[];
  readonly quality: SeenQuality | null;
}

export interface RoyaleDeps {
  send(clientId: number, msg: ServerMsg): void;
  // How often a person's connection takes its snapshots (server/
  // snap_pace.ts); unset, every tick.
  pace?(clientId: number): SnapPace | undefined;
  client(clientId: number): RoyaleClient | undefined;
  // The mode's sim builder; null while the mode is not open.
  factory: RoyaleSimFactory | null;
  newMatchId(): number;
  newSeed(matchId: number): number;
  // How many 5v5 matches' worth the server still takes (MAX_MATCHES less
  // what runs).
  capacityLeft(): number;
  // Out of the 5v5's queues: one seat at a time.
  leaveQueues(clientId: number): void;
  // Whether a line holds a seat in another mode (a Thornfray), which keeps
  // it out of the battle royale until it leaves there. Unset, none does.
  seatedElsewhere?(owner: number): boolean;
  // A social block in either direction prevents a meeting.
  blocked?(a: number, b: number): boolean;
  // Banks points on a line (ADR 0027), answering the new total or null.
  bank(owner: number, delta: number): number | null;
  finishProgress?(owner: number, result: Finish): void;
  // A person's match is on their screen, the first time it is.
  started?(owner: number, place: Place, championId: string): void;
  earnSoloCrest?(owner: number, championId: string): SoloCrestAward | undefined;
  // A Respawn end's tally for a line's seat (ADR 0033): raises the line's
  // best when the tally beats it, answering the best held before, or null
  // when the line is gone. Unset, no best is kept.
  raiseBest?(owner: number, tally: number): number | null;
  // Whether an owner never banked a battle royale award: a newcomer, whose
  // escorts the mode deals differently (RoyalePerson.newcomer). Unset, no
  // one is.
  newcomer?(owner: number): boolean;
  // The skin an owner may wear (server/skin_door.ts); absent, nothing earned.
  wearable?: Wearable;
  // Takedowns of a seat left early, toward its champion's skin.
  countTakedowns?(owner: number, championId: string, takedowns: number, mode: Mode): void;
  appendSeat(rec: SeatReport): void;
  // The seat's line is written: what the connection measured for it is
  // the next seat's to start over (server/seat_report.ts).
  seatOver?(clientId: number): void;
  // Keeps a finished match's replay (src/net/replay.ts), when it has one.
  saveReplay(matchId: number, record: RoyaleReplay): void;
  now(): number;
  log(line: string): void;
  // Respawn keeps a match running for the next visitor to drop into, its
  // seats played by the house bots while nobody is in it (server/main.ts
  // turns it on): a visitor lands in a fight under way, and the landing
  // says a match is on. Off, a match starts only with a person.
  readonly standing?: boolean;
}

interface RoyaleEntry {
  match: RoyaleMatch;
  rally: RoyaleRally;
  // Wall clock of the end, and of the last person leaving.
  endedAt: number | null;
  abandonedAt: number | null;
  failures: number;
  // The clients whose seat already wrote its report.
  reported: Set<number>;
  // Whether a person ever held a seat in it: a match the house bots
  // played alone keeps no replay.
  hadPeople: boolean;
  // A seat changed hands since the last tick: the scoreboard, every seat's
  // name and bot mark, goes to everyone with the next one.
  seatChanged: boolean;
}

interface Reservation {
  matchId: number;
  unitId: number;
  until: number;
  ticket?: string;
}

export class RoyaleService {
  readonly matches = new Map<number, RoyaleEntry>();
  // Seats held for a dropped connection, by the owner who may claim them.
  private readonly reservations = new Map<number, Reservation>();
  // Owners whose page said Leave, away, before the server saw their old
  // socket close: until when (ms) that close holds nothing.
  private readonly awayLeft = new Map<number, number>();
  // The last pick each client entered with: a held seat claimed again
  // seats it.
  private readonly picks = new Map<number, RoyalePick>();
  private readonly seated = new Map<number, number>();
  // Only live players are looked up. A rejoin creates a fresh link.
  private readonly links = new WeakMap<RoyalePlayer, string>();

  private readonly rooms: SoloRooms;
  private readonly rematches: SoloRematches;

  constructor(private readonly deps: RoyaleDeps) {
    const free = (c: RoyaleClient) =>
      !this.playing(c.accountId) &&
      !this.reserved(c.accountId) &&
      !this.deps.seatedElsewhere?.(c.accountId);
    this.rooms = new SoloRooms(deps, free);
    this.rematches = new SoloRematches(deps, free);
  }

  waiting(clientId: number): boolean {
    return this.rooms.waiting(clientId) || this.rematches.waiting(clientId);
  }

  // A later unblock must not restore a previous invitation or vote.
  revokeBlocked(): void {
    this.rooms.revokeBlocked();
    this.rematches.revokeBlocked();
    for (const { match } of this.matches.values()) {
      if (match.variant === 'respawn' && match.crew === 1)
        this.rematches.forgetBlocked(match.players.values());
    }
  }

  // Whether this client sits in a battle royale.
  owns(clientId: number): boolean {
    return this.seated.has(clientId);
  }

  // What the matches cost, in 5v5 matches.
  load(): number {
    return this.matches.size * ROYALE_MATCH_WEIGHT;
  }

  // People playing, whether Play now (Respawn, Solo) would drop into a
  // running match, and the seconds left in the match it would drop into,
  // for the landing's line (ADR 0025). People only: the house bots are
  // never counted.
  presence(): { playing: number; soloPlaying: number; joinable: boolean; endsInS: number | null } {
    let playing = 0;
    const candidates = this.candidates();
    for (const c of candidates) {
      if (c.closing) continue;
      playing += c.people;
    }
    // The landing's count and clock belong to the same Solo as enter().
    const id = chooseRoyaleMatch(candidates, 'respawn');
    const into = candidates.find((c) => c.matchId === id);
    const endsInS = into ? Math.max(0, Math.round(into.endsAt - into.time)) : null;
    return { playing, soloPlaying: into?.people ?? 0, joinable: !!into, endsInS };
  }

  // Who plays in the match Play now would drop into, for the Commons
  // (server/commons.ts); nobody when there is none or bots play it alone.
  openToJoin(): number[] {
    const id = chooseRoyaleMatch(this.candidates(), 'respawn');
    const entry = id === null ? undefined : this.matches.get(id);
    return entry ? [...entry.match.players.values()].map((p) => p.owner) : [];
  }

  // The socket's message, when it is the battle royale's to answer: true
  // when it was.
  handle(client: RoyaleClient, msg: ClientMsg): boolean {
    if (msg.t === 'solo_start') {
      const pair = this.rooms.take(client, msg.ticket);
      if (pair) this.launchPair(pair, 'pair');
      return true;
    }
    if (msg.t === 'solo_again') {
      this.rematches.answer(client, msg.ticket, msg.accept);
      return true;
    }
    if (msg.t === 'solo_continue') {
      const pair = this.rematches.ready(client, msg.ticket, this.asked(client, msg));
      if (pair) this.launchPair(pair, 'rematch');
      return true;
    }
    if (this.waiting(client.id)) {
      if (msg.t === 'leave') {
        this.rooms.leave(client.id);
        this.rematches.leave(client.id);
      }
      return msg.t !== 'probe';
    }
    if (msg.t === 'solo_host') {
      if (!this.deps.factory) {
        this.deps.send(client.id, { t: 'error', message: 'The battle royale is not open yet.' });
      } else if (client.matchId === null) {
        this.deps.leaveQueues(client.id);
        this.rooms.host(client, this.asked(client, msg));
      }
      return true;
    }
    if (msg.t === 'royale') {
      this.enter(client, msg);
      return true;
    }
    const entry = this.entryOf(client.id);
    // Leave said, away, with no champion on this socket: the page walked out
    // while its link was down, so the champion held for the account is held no
    // longer and the next Play is a new one. Not answered here: the 5v5's
    // queues hear it too.
    if (msg.t === 'leave' && msg.away === true && !entry) {
      this.leftWhileAway(client);
      return false;
    }
    if (msg.t === 'drop') {
      entry?.match.pickDrop(client.id, msg.x, msg.y, msg.z);
      return true;
    }
    // A request is private UI state, outside the order and activity paths.
    if (msg.t === 'rally') {
      if (typeof msg.seek === 'boolean') entry?.rally.seek(client.id, msg.seek, msg.link, msg);
      return true;
    }
    if (!entry) return false;
    switch (msg.t) {
      case 'leave':
        this.walkOut(client, entry, 'menu');
        return true;
      case 'loaded': {
        const champion = entry.match.markLoaded(client.id, doorOnWire(msg.ms));
        if (champion) this.deps.started?.(client.accountId, entry.match.variant, champion);
        return true;
      }
      case 'step': {
        const step = stepOnWire(msg.id);
        if (step !== null) entry.match.noteStep(client.id, step);
        return true;
      }
      // Chat is handled centrally before dispatch. Map pings stay private to 5v5.
      case 'chat':
      case 'ping':
        return true;
      // The next survivor to watch once out: answered by nothing yet. A
      // Graft's card is a verb (royale_commands.ts), recorded and replayed.
      case 'watch':
        return true;
      default:
        if (!ROYALE_VERBS.has(msg.t)) return false;
        entry.match.handleCommand(client.id, msg);
        return true;
    }
  }

  // A seat of this owner in a match still running, its champion not out.
  playing(owner: number): boolean {
    for (const e of this.matches.values()) {
      if (e.match.over) continue;
      for (const p of e.match.players.values()) {
        if (p.owner === owner && !e.match.isOut(p.unitId)) return true;
      }
    }
    return false;
  }

  private entryOf(clientId: number): RoyaleEntry | undefined {
    const id = this.seated.get(clientId);
    return id === undefined ? undefined : this.matches.get(id);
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

  // The pick a message asks for, in what its owner may wear.
  private asked(client: RoyaleClient, msg: Parameters<typeof royalePick>[0]): RoyalePick {
    return dressed(this.deps.wearable, client.accountId, royalePick(msg, ROYALE_ROSTER));
  }

  private pickOf(client: RoyaleClient): RoyalePick {
    return this.picks.get(client.id) ?? royalePick({}, ROYALE_ROSTER);
  }

  private candidates(): RoyaleCandidate[] {
    const out: RoyaleCandidate[] = [];
    for (const [matchId, e] of this.matches) {
      const r = e.match.sim.royale;
      out.push({
        matchId,
        variant: e.match.variant,
        crew: e.match.crew,
        stage: r.stage,
        time: e.match.sim.time,
        dropEndsAt: r.dropEndsAt,
        endsAt: r.endsAt,
        people: e.match.players.size,
        openSeats: e.match.openBotSeats,
        closing: e.endedAt !== null || e.abandonedAt !== null,
      });
    }
    return out;
  }

  private invitedMatch(
    candidates: RoyaleCandidate[],
    key: string,
    owner: number,
  ): { matchId: number; host: RoyalePlayer } | null {
    if (!validSoloKey(key)) return null;
    for (const c of candidates) {
      if (c.variant !== 'respawn' || c.crew !== 1 || !takesPeople(c)) continue;
      const entry = this.matches.get(c.matchId);
      if (!entry) continue;
      for (const host of entry.match.players.values()) {
        if (this.links.get(host) !== key || host.owner === owner) continue;
        if (this.deps.blocked?.(host.owner, owner)) return null;
        return { matchId: c.matchId, host };
      }
    }
    return null;
  }

  // Entering (the 'royale' message): back into a held seat, else a bot's
  // seat in a running match, else a new match.
  enter(client: RoyaleClient, msg: Extract<ClientMsg, { t: 'royale' }>): void {
    const { send } = this.deps;
    if (this.waiting(client.id)) return;
    if (!this.deps.factory) {
      send(client.id, { t: 'error', message: 'The battle royale is not open yet.' });
      return;
    }
    const variant: RoyaleVariant | null =
      msg.v === 'respawn' || msg.v === 'one_life' ? msg.v : null;
    if (variant === null) return;
    // Trios or Fives; anything else is Solo.
    const crew: RoyaleCrew = msg.c === 3 || msg.c === 5 ? msg.c : 1;
    const current = this.entryOf(client.id);
    if (current) {
      // Play again: a seat whose match is over, or whose champion is out
      // for good, is left for a new one; a seat still playing stays.
      const p = current.match.players.get(client.id);
      if (p && !current.match.over && !current.match.isOut(p.unitId)) return;
      this.walkOut(client, current, 'menu');
    } else if (client.matchId !== null) {
      return;
    }
    // One mode per line: a Thornfray this account plays from another tab
    // keeps it out until that tab leaves.
    if (this.deps.seatedElsewhere?.(client.accountId)) {
      send(client.id, { t: 'error', message: 'You are already in another match.' });
      return;
    }
    const pick = this.asked(client, msg);
    this.deps.leaveQueues(client.id);
    if (
      variant === 'respawn' &&
      msg.c === undefined &&
      validSoloKey(msg.inviteKey) &&
      this.rooms.join(msg.inviteKey, client, pick)
    )
      return;
    this.picks.set(client.id, pick);
    if (this.rejoin(client)) return;
    // One seat per line: a seat this account still plays from another tab
    // keeps it out of every other one until that tab leaves.
    if (this.playing(client.accountId)) {
      this.picks.delete(client.id);
      send(client.id, { t: 'error', message: 'You are already in a battle royale.' });
      return;
    }
    const person = this.person(client, this.pickOf(client));
    const candidates = this.candidates();
    const linked = msg.inviteKey !== undefined;
    const invitation =
      msg.inviteKey !== undefined && variant === 'respawn' && msg.c === undefined
        ? this.invitedMatch(candidates, msg.inviteKey, client.accountId)
        : null;
    const matchId = linked
      ? (invitation?.matchId ?? null)
      : chooseRoyaleMatch(candidates, variant, crew);
    const entry = matchId === null ? undefined : this.matches.get(matchId);
    if (entry) {
      const p = entry.match.takeBotSeat(person);
      if (p) {
        if (invitation) entry.rally.invite(invitation.host, p);
        this.seat(client, entry, p, linked ? 'link' : 'play');
        this.tellSeat(entry, 'joined', p, client.id);
        this.deps.log(`royale ${entry.match.id}: ${client.name} dropped in`);
        return;
      }
    }
    if (linked) {
      this.picks.delete(client.id);
      send(client.id, {
        t: 'error',
        message:
          'That Solo match is unavailable. Ask your friend for a fresh link or start a public game from home.',
      });
      return;
    }
    if (this.deps.capacityLeft() < ROYALE_MATCH_WEIGHT) {
      send(client.id, { t: 'error', message: 'The server is at capacity, try again in a bit.' });
      return;
    }
    this.start(variant, [client], crew);
  }

  // Resolve both seats on the same turn, after the host clicks Start.
  // Never reserve a bot, launch early, or split friends across matches.
  private launchPair(pair: [SoloChoice, SoloChoice], via: 'pair' | 'rematch'): void {
    const [host, guest] = pair;
    const id = chooseRoyaleMatch(
      this.candidates().filter((c) => c.openSeats >= 2),
      'respawn',
    );
    const entry = id === null ? undefined : this.matches.get(id);
    if (!entry && this.deps.capacityLeft() >= ROYALE_MATCH_WEIGHT) {
      const fresh = this.start('respawn', [host.client, guest.client], 1, {
        picks: [host.pick, guest.pick],
        via,
      });
      const a = fresh?.match.players.get(host.client.id);
      const b = fresh?.match.players.get(guest.client.id);
      if (fresh && a && b) {
        this.rematches.remember(a, b);
        fresh.rally.invite(a, b);
      }
      return;
    }
    if (entry) {
      const m = entry.match;
      const a = m.takeBotSeat(this.person(host.client, host.pick));
      const b = a && m.takeBotSeat(this.person(guest.client, guest.pick));
      if (a && b) {
        this.rematches.remember(a, b);
        entry.rally.invite(a, b);
        this.seat(host.client, entry, a, 'play');
        this.seat(guest.client, entry, b, via);
        this.tellSeat(entry, 'joined', a, host.client.id);
        this.tellSeat(entry, 'joined', b, guest.client.id);
        return;
      }
      if (a) m.leave(host.client.id, false);
    }
    for (const { client } of pair) {
      this.deps.send(client.id, {
        t: 'error',
        message: 'No room for two in Solo. Try again in a bit.',
      });
    }
  }

  // A new match with these people and bots on every other seat.
  private start(
    variant: RoyaleVariant,
    clients: readonly RoyaleClient[],
    crew: RoyaleCrew = 1,
    pair?: { picks: [RoyalePick, RoyalePick]; via: 'pair' | 'rematch' },
  ): RoyaleEntry | null {
    const factory = this.deps.factory;
    if (!factory) return null;
    const id = this.deps.newMatchId();
    const seed = this.deps.newSeed(id);
    const people = clients.map((c, i) => this.person(c, pair?.picks[i] ?? this.pickOf(c)));
    let match: RoyaleMatch;
    try {
      match = new RoyaleMatch(id, seed, variant, people, factory, undefined, crew);
    } catch (err) {
      this.deps.log(`royale ${id} failed to start: ${String(err)}`);
      for (const c of clients) {
        this.deps.send(c.id, { t: 'error', message: 'The battle royale could not start.' });
      }
      return null;
    }
    const entry: RoyaleEntry = {
      match,
      rally: new RoyaleRally(match, this.deps.blocked),
      endedAt: null,
      abandonedAt: null,
      failures: 0,
      reported: new Set(),
      hadPeople: clients.length > 0,
      seatChanged: false,
    };
    this.matches.set(id, entry);
    for (const c of clients) {
      const p = match.players.get(c.id);
      if (p) this.seat(c, entry, p, pair && c === clients[1] ? pair.via : 'play');
    }
    const size = crew === 1 ? '' : `, crews of ${crew}`;
    this.deps.log(`royale ${id} (${variant}${size}) started with ${clients.length} person(s)`);
    return entry;
  }

  private seat(
    client: RoyaleClient,
    entry: RoyaleEntry,
    p: RoyalePlayer,
    via: 'play' | 'link' | 'pair' | 'rematch' | 'rejoin',
  ): void {
    const linked = via === 'link' || via === 'pair' || via === 'rematch';
    const soloKey =
      entry.match.variant === 'respawn' && entry.match.crew === 1
        ? randomBytes(12).toString('base64url')
        : undefined;
    if (soloKey) this.links.set(p, soloKey);
    if (linked && p.stats.human) {
      p.stats.human.joinedByLink = true;
      p.stats.human.linkOrigin = via === 'pair' ? 'before' : via === 'rematch' ? 'rematch' : 'live';
      p.stats.human.linkDuel = 'admitted';
    }
    client.matchId = entry.match.id;
    this.seated.set(client.id, entry.match.id);
    entry.abandonedAt = null;
    entry.hadPeople = true;
    // Only the owner reclaiming a held Solo Respawn seat has prior credit.
    const previous = p.credit?.previous;
    this.deps.send(client.id, {
      t: 'match_start',
      ...(soloKey ? { soloKey } : {}),
      ...(linked ? { joinedByLink: true as const } : {}),
      selfUnitId: p.unitId,
      team: p.team,
      ...(p.dropIn ? { dropIn: true as const } : {}),
      // One team per crew (ADR 0030, ADR 0034): every champion's own in Solo.
      teams: entry.match.sim.teamCount,
      royale: {
        v: entry.match.variant,
        seats: entry.match.seatCount,
        ...(entry.match.crew !== 1 ? { c: entry.match.crew } : {}),
        ...(via === 'rejoin' ? { resumed: true as const } : {}),
        ...(previous?.pointsTotal !== undefined && previous.points > 0
          ? { resumedPoints: { earned: previous.points, total: previous.pointsTotal } }
          : {}),
      },
    });
  }

  // A seat changed hands: everyone else in the match reads who, and the
  // scoreboard with the seat's new name and bot mark follows at once. A
  // seat out for good (One life) is told nothing: no bot plays it on.
  private tellSeat(
    entry: RoyaleEntry,
    change: SeatChange,
    seat: ChangedSeat & { unitId: number },
    about: number | null,
  ): void {
    entry.seatChanged = true;
    if (entry.match.isOut(seat.unitId)) return;
    const audience = [...entry.match.players.keys()];
    const playing = !entry.match.over;
    for (const s of seatChangeSends(change, seat, audience, about, playing)) {
      this.deps.send(s.to, s.msg);
    }
  }

  private unseat(clientId: number): void {
    this.seated.delete(clientId);
    const c = this.deps.client(clientId);
    if (c) c.matchId = null;
  }

  private report(client: RoyaleClient, entry: RoyaleEntry, how: SeatEnd): void {
    if (entry.reported.has(client.id)) return;
    const p = entry.match.players.get(client.id);
    if (!p) return;
    entry.reported.add(client.id);
    const u = entry.match.sim.units.get(p.unitId);
    try {
      this.deps.appendSeat(
        buildSeatReport({
          at: this.deps.now(),
          how,
          queue: 'royale',
          variant: entry.match.variant,
          ...(entry.match.crew !== 1 ? { crew: entry.match.crew } : {}),
          guest: client.guest,
          dropIn: p.dropIn,
          mobile: client.mobile,
          browser: client.browser,
          system: client.system,
          country: client.country,
          stats: p.stats,
          tickCount: entry.match.sim.tickCount,
          unit: u
            ? { level: u.level, kills: u.kills, deaths: u.deaths, assists: u.assists, cs: u.cs }
            : null,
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

  private noteEmpty(entry: RoyaleEntry): void {
    if (entry.match.players.size !== 0 || entry.abandonedAt !== null) return;
    // The match kept for the next visitor plays on with its bots.
    if (this.deps.standing && this.onlyOpen(entry.match.id)) return;
    entry.abandonedAt = this.deps.now();
  }

  // The Respawn matches in Solo that take people: Play now's.
  private standingOpen(): RoyaleCandidate[] {
    return this.candidates().filter(
      (c) => c.variant === 'respawn' && (c.crew ?? 1) === 1 && takesPeople(c),
    );
  }

  // Whether this match is the one Respawn match in Solo that takes people.
  private onlyOpen(matchId: number): boolean {
    const open = this.standingOpen();
    return open.length === 1 && open[0]!.matchId === matchId;
  }

  // Respawn in Solo always has a match to drop into: when none takes
  // people, one starts with nobody in it and house bots in every seat. The
  // one before runs out its clock (Respawn takes nobody in its last
  // minutes). Crews start with the person who asks (ADR 0034).
  private keepOneOpen(): void {
    if (!this.deps.factory) return;
    const open = this.standingOpen().length > 0;
    if (open || this.deps.capacityLeft() < ROYALE_MATCH_WEIGHT) return;
    this.start('respawn', []);
  }

  // Leaving for good (the pause menu, Play again): the bot plays on, and
  // nothing is held.
  private walkOut(client: RoyaleClient, entry: RoyaleEntry, how: SeatEnd): void {
    this.report(client, entry, how);
    this.countSeat(client, entry);
    const left = entry.match.leave(client.id, false);
    entry.rally.step();
    this.unseat(client.id);
    this.forget(client.accountId);
    if (left) this.tellSeat(entry, 'left', left, client.id);
    this.noteEmpty(entry);
  }

  // The socket closed with no word: the seat waits for its owner.
  disconnect(client: RoyaleClient): void {
    this.rooms.leave(client.id);
    this.rematches.leave(client.id);
    const entry = this.entryOf(client.id);
    if (!entry) return;
    this.report(client, entry, 'closed');
    this.countSeat(client, entry);
    // A One life result already told: nothing to come back to.
    const told = entry.match.players.get(client.id)?.resultSent === true;
    // Its page already said Leave from another socket: nothing to hold.
    const away = (this.awayLeft.get(client.accountId) ?? 0) >= this.deps.now();
    this.awayLeft.delete(client.accountId);
    const hold = !entry.match.over && !told && !away;
    if (away) this.deps.log(`royale ${entry.match.id}: ${client.name} left while away`);
    const left = entry.match.leave(client.id, hold);
    entry.rally.step();
    this.unseat(client.id);
    if (left && hold) {
      this.forget(client.accountId);
      this.reservations.set(client.accountId, {
        matchId: entry.match.id,
        unitId: left.unitId,
        until: this.deps.now() + ROYALE_REJOIN_GRACE_MS,
        ...(entry.match.heldSoloChampion(client.accountId, left.unitId)
          ? { ticket: randomBytes(12).toString('base64url') }
          : {}),
      });
      this.tellSeat(entry, 'left', left, client.id);
    }
    this.picks.delete(client.id);
    this.noteEmpty(entry);
  }

  // An owner holds one seat at most: the one held before is anyone's to
  // take again, as when its grace runs out.
  private forget(owner: number): void {
    const r = this.reservations.get(owner);
    if (!r) return;
    this.reservations.delete(owner);
    this.matches.get(r.matchId)?.match.release(r.unitId);
  }

  // The held champion let go by its owner's Leave from another socket. When the
  // old socket's close has not been seen yet (a link that went quiet), the
  // account is marked instead, and that close holds nothing.
  private leftWhileAway(client: RoyaleClient): void {
    if (this.owns(client.id) || client.matchId !== null) return;
    const r = this.reservations.get(client.accountId);
    if (r) {
      this.forget(client.accountId);
      this.deps.log(`royale ${r.matchId}: ${client.name} left while away`);
    } else if (this.playing(client.accountId)) {
      this.awayLeft.set(client.accountId, this.deps.now() + ROYALE_REJOIN_GRACE_MS);
    }
  }

  // Test without claiming a seat or advancing the grace period. A hello
  // can arrive between expiry and the next tick that sweeps reservations.
  reserved(owner: number): boolean {
    const r = this.reservations.get(owner);
    if (!r) return false;
    const entry = this.matches.get(r.matchId);
    return !!entry && !entry.match.over && this.deps.now() <= r.until;
  }

  // Only for the owner's private menu. Reading this never renews the hold.
  // A ticket distinguishes even two consecutive drops of the same unit.
  soloResume(owner: number): SoloResume | undefined {
    const r = this.reservations.get(owner);
    if (!r?.ticket) return;
    const graceMs = r.until - this.deps.now();
    if (graceMs <= 0 || graceMs > ROYALE_REJOIN_GRACE_MS) return;
    const match = this.matches.get(r.matchId)?.match;
    if (!match) return;
    const championId = match.heldSoloChampion(owner, r.unitId);
    if (!championId) return;
    // Limit the menu timer only. The clock can reach the last light one
    // tick before the match ends, while the ticket is still valid.
    const playMs = Math.max(1, Math.floor((match.sim.royale.endsAt - match.sim.time) * 1000));
    return { ticket: r.ticket, championId, remainingMs: Math.min(graceMs, playMs) };
  }

  resumeSolo(client: RoyaleClient, ticket: string): boolean {
    if (!ticket || this.soloResume(client.accountId)?.ticket !== ticket) return false;
    return this.rejoin(client);
  }

  // A reconnected socket claims the seat held for its owner (the 'hello'
  // message, or entering again): true when it did.
  rejoin(client: RoyaleClient): boolean {
    if (this.owns(client.id) || client.matchId !== null) return false;
    const r = this.reservations.get(client.accountId);
    if (!r) return false;
    if (!this.reserved(client.accountId)) {
      this.forget(client.accountId);
      return false;
    }
    this.reservations.delete(client.accountId);
    const entry = this.matches.get(r.matchId);
    if (!entry || entry.match.over) return false;
    const p = entry.match.rejoin(this.person(client, this.pickOf(client)), r.unitId);
    if (!p) return false;
    this.seat(client, entry, p, 'rejoin');
    this.tellSeat(entry, 'back', p, client.id);
    // Out for good while away (One life): the next tick tells the result.
    const fell = entry.match.finishedFor(p) ? ' after their fall' : '';
    this.deps.log(`royale ${entry.match.id}: ${client.name} reconnected${fell}`);
    return true;
  }

  // One step of every match, at the server's 20 Hz.
  tick(): void {
    const now = this.deps.now();
    this.rooms.tick(now);
    this.rematches.tick(now);
    for (const entry of [...this.matches.values()]) {
      try {
        this.tickOne(entry, now);
        entry.failures = 0;
      } catch (err) {
        this.deps.log(`royale ${entry.match.id} tick failed: ${String(err)}`);
        entry.failures += 1;
        if (entry.failures > ROYALE_MAX_FAILURES) {
          this.close(entry, true);
          this.deps.log(`royale ${entry.match.id} force-closed after repeated tick failures`);
        }
      }
    }
    for (const [owner, r] of this.reservations) {
      if (now <= r.until) continue;
      this.reservations.delete(owner);
      this.matches.get(r.matchId)?.match.release(r.unitId);
    }
    for (const entry of [...this.matches.values()]) {
      if (entry.abandonedAt !== null && now - entry.abandonedAt > ROYALE_REJOIN_GRACE_MS) {
        this.close(entry, false);
        this.deps.log(`royale ${entry.match.id} reaped: nobody came back`);
      }
    }
    if (this.deps.standing) this.keepOneOpen();
  }

  private checkCrest(match: RoyaleMatch, clientId: number): SoloCrestAward | undefined {
    const player = match.players.get(clientId);
    if (!this.deps.earnSoloCrest || !player?.credit?.liveOrder || player.credit.crestChecked)
      return;
    const champion = match.sim.units.get(player.unitId)?.championId;
    if (!champion) return;
    try {
      const award = this.deps.earnSoloCrest(player.owner, champion);
      player.credit.crestChecked = true;
      return award;
    } catch (error) {
      // The points already landed. Keep their message and retry on the next kill.
      this.deps.log(`royale ${match.id} crest failed: ${String(error)}`);
      return;
    }
  }

  // One match's tick.
  private tickOne(entry: RoyaleEntry, now: number): void {
    const { send } = this.deps;
    const m = entry.match;
    m.tick();
    entry.rally.step(m.lastEvents);
    // In Crews the seat's crew, so a crewmate is no opponent (ADR 0034).
    const seats = [...m.players.values()].map((p) => ({
      clientId: p.clientId,
      owner: p.owner,
      unitId: p.unitId,
      lastCommandAt: p.lastCommandAt,
      ...(m.crew > 1 ? { team: p.team } : {}),
    }));
    bankAwards(m.points.observe(m.sim, m.lastEvents, seats), this.deps.bank, (cid, msg) => {
      m.notePoints(cid, msg.delta, msg.total);
      if (msg.reason === 'kill') {
        const crest = this.checkCrest(m, cid);
        if (crest) msg.soloCrest = crest;
      }
      send(cid, msg);
    });
    // The scoreboard every few seconds, to a person just seated, and to
    // everyone once a seat changed hands: the names and bot marks the kill
    // feed and the nameplates read, a seat out of sight's included.
    const toAll = m.sim.tickCount % ROYALE_SCORE_EVERY_TICKS === 0 || entry.seatChanged;
    entry.seatChanged = false;
    let score = toAll ? m.buildScore() : null;
    // Out for good (One life), this tick or while away and back now: its
    // result follows below, so its snapshot always goes first, even to a
    // paced link, carrying the fall.
    const out = new Set(m.resultsDue());
    for (const p of m.players.values()) {
      const pace = this.deps.pace?.(p.clientId);
      const events = pacedEvents(pace, m, m.lastEvents, m.over || out.has(p));
      if (out.has(p) && pace?.isBehind === true)
        this.deps.log(`royale ${m.id} result flushed past the pace for a champion out`);
      if (events) {
        const snap = m.snapshotFor(p.clientId, events);
        if (snap?.t === 'snap' && snap.royale) {
          entry.rally.writeView(p, snap.royale);
        }
        if (snap) send(p.clientId, snap);
      } else m.skipSnapshotFor(p.clientId);
      if (!score && !p.scoreSent) score = m.buildScore();
      if (score && (!p.scoreSent || toAll)) send(p.clientId, score);
      p.scoreSent = true;
    }
    // Out for good (One life): the result now, the end screen's Play again.
    // Told once: marked before it is built, so one that throws is not
    // tried again every tick.
    for (const p of out) {
      p.resultSent = true;
      const result = m.resultFor(p.clientId);
      if (result) this.finishSeat(m, p, result);
    }
    if (m.over && entry.endedAt === null) {
      entry.endedAt = now;
      this.end(entry);
      return;
    }
    if (entry.endedAt !== null && now - entry.endedAt > ROYALE_LINGER_MS) this.close(entry, true);
  }

  // The last light went out, or the last champion stands: every person
  // still in hears their result, a Respawn one with the best their line
  // held before it, raised by this seat's tally (ADR 0033). Respawn then
  // closes at once and tells each person the match ended; nobody is
  // moved. The end screen's Play the next match enters anew with the same
  // pick, into the match kept running for visitors (keepOneOpen) with an
  // Arrival, fresh and graced. Moving the
  // people at once landed their champion behind the end screen, where it
  // stood idle and was taken down (the second playtest, 2026-10-04); and a
  // tab left open plays no match for nobody.
  private end(entry: RoyaleEntry): void {
    const m = entry.match;
    if (m.variant === 'respawn' && m.crew === 1) this.rematches.offer(m.players);
    let people = 0;
    // The end runs once (endedAt is set before it), so each person's part
    // is kept on its own: one that throws costs nobody else their card,
    // nor the replay, nor Respawn's close.
    for (const p of m.players.values()) {
      if (!p.resultSent) {
        p.resultSent = true;
        try {
          const result = m.resultFor(p.clientId);
          if (result) {
            const rematch = this.rematches.onCard(p.clientId);
            if (rematch) result.rematch = rematch;
            this.finishSeat(m, p, result);
          }
        } catch (err) {
          this.deps.log(`royale ${m.id} result failed for a seat: ${String(err)}`);
        }
      }
      const c = this.deps.client(p.clientId);
      if (!c) continue;
      this.report(c, entry, 'ended');
      people += 1;
    }
    try {
      const replay = entry.hadPeople ? m.replayRecord() : null;
      if (replay) this.deps.saveReplay(m.id, replay);
    } catch (err) {
      this.deps.log(`royale ${m.id} replay save failed: ${String(err)}`);
    }
    this.deps.log(`royale ${m.id} ended with ${people} person(s) in`);
    if (m.variant === 'respawn') this.close(entry, true);
  }

  // The person's own takedowns in a seat, as its end card counts them.
  private tally(m: RoyaleMatch, p: RoyalePlayer, result: RoyaleResult): number {
    const credit = m.soloCredit(p);
    // Keep the seat's score and place on the ranking. The record and
    // missions use only the person's own score if a stand-in scored.
    if (credit && credit.takedowns < (result.window?.score ?? result.score))
      result.creditedScore = credit.takedowns;
    return respawnSeatTally(result);
  }

  // A seat left before its end still counts toward the skin.
  private countSeat(client: RoyaleClient, entry: RoyaleEntry): void {
    if (!this.deps.countTakedowns) return;
    const p = entry.match.players.get(client.id);
    const result = entry.match.resultFor(client.id);
    if (!p || !result) return;
    const champion = entry.match.sim.units.get(p.unitId)?.championId;
    if (!champion || !(entry.match.soloCredit(p)?.eligible ?? p.stats.orders > 0)) return;
    const fresh = entry.match.skinCount.take(p.owner, this.tally(entry.match, p, result));
    if (fresh > 0) this.deps.countTakedowns(p.owner, champion, fresh, entry.match.variant);
  }

  private finishSeat(m: RoyaleMatch, p: RoyalePlayer, result: RoyaleResult): void {
    const credit = m.soloCredit(p);
    const takedowns = this.tally(m, p, result);
    if (result.v === 'respawn') this.noteBest(m.id, p.owner, result, takedowns);
    this.deps.send(p.clientId, result);
    const u = m.sim.units.get(p.unitId);
    if ((credit?.eligible ?? p.stats.orders > 0) && u?.championId)
      this.deps.finishProgress?.(p.owner, {
        mode: result.v,
        champion: u.championId,
        won: result.place === 1,
        kills: credit?.kills ?? u.kills,
        assists: credit?.assists ?? u.assists,
        takedowns,
        ...m.skinCount.rest(p.owner, takedowns),
        points: credit?.points ?? p.stats.points,
      });
  }

  // A store that fails still lets the card go, without the best before.
  private noteBest(matchId: number, owner: number, result: RoyaleResult, tally: number): void {
    try {
      const before = this.deps.raiseBest?.(owner, tally) ?? null;
      if (before !== null) result.bestBefore = before;
    } catch (err) {
      this.deps.log(`royale ${matchId} best raise failed: ${String(err)}`);
    }
  }

  private close(entry: RoyaleEntry, notify: boolean): void {
    // Each seat on its own: one send that throws leaves no one else seated.
    for (const p of entry.match.players.values()) {
      this.unseat(p.clientId);
      if (!notify) continue;
      try {
        this.deps.send(p.clientId, { t: 'match_end' });
      } catch (err) {
        this.deps.log(`royale ${entry.match.id} match_end failed for a seat: ${String(err)}`);
      }
    }
    for (const [owner, r] of this.reservations) {
      if (r.matchId === entry.match.id) this.reservations.delete(owner);
    }
    this.matches.delete(entry.match.id);
  }
}
