// The online mirror world: implements IWorld by applying server snapshots.
// It never decides outcomes (ADR 0001): commands go up the wire, state comes
// back down. Everything received is visible by construction, because the
// server scopes snapshots to this client's team before sending.
// Transport-agnostic: give it a send function, feed it server messages.

import { normalizeJoinCode } from '../game/invite';
import { ChampionRegistry } from '../sim/champion_registry';
import { castSlot, occupiedUntil } from '../sim/combat/cast_lock';
import { specForRank } from '../sim/combat/casting';
import { flightRefused } from '../sim/combat/dash_line';
import type { Status } from '../sim/combat/status';
import { boutKindOf } from '../sim/content/bouts';
import { frayGameOf } from '../sim/content/bouts/games';
import type { ChampionDef } from '../sim/content/champions';
import { ITEMS } from '../sim/content/items';
import type { GameMap, WardenPit } from '../sim/content/map';
import { creatureOfRing } from '../sim/content/rings';
import { SILTWIGHTS } from '../sim/content/wights';
import { DECISION_CAP, hasDecisionToken, spendDecisionToken } from '../sim/decision_budget';
import { draughtLeft } from '../sim/draught';
import { type FavorStacks, NO_FAVORS } from '../sim/favors';
import type { ForgedChampionDef } from '../sim/forge/forged_def';
import { copy, point, type Vec3 } from '../sim/geo';
import { type Ground, PlaneGround } from '../sim/ground';
import type { NavGrid } from '../sim/navgrid';
import type { Projectile } from '../sim/projectiles';
import type { RingClock } from '../sim/rings';
import { yardGround } from '../sim/royale/bouts/plan';
import { padSites, padUnder } from '../sim/royale/pads';
import { JOIN_UNTIL_END_S } from '../sim/royale/types';
import type { DriftView } from '../sim/snowfall';
import { TWO_TEAMS } from '../sim/teams';
import { type AbilityKey, DT, type ScoreRow, type TeamId, type Vec2 } from '../sim/types';
import type { Unit } from '../sim/unit';
import type { Wall } from '../sim/walls';
import type { Zone } from '../sim/zones';
import type { IWorld } from '../world_api';
import type { FrayStart } from './fray_wire';
import { NamedHunter } from './hunter_side';
import type { ClientMsg, SelfSnap, ServerMsg, SnapUnit } from './protocol';
import type {
  RallyChoice,
  RoyaleVariant,
  RoyaleView,
  SeatLabel,
  SnapCache,
  SnapRoyale,
  SnapWatch,
  WirePoint,
} from './royale_wire';
import { type DrawnSelf, pathOfPairs, SelfPredictor } from './self_predict';
import { watchRecord } from './watch_body';
import { applyWight } from './wight_wire';

const SAP = ITEMS.sapdraught?.drink;
const DRAUGHT_PER_SECOND = SAP ? SAP.heal / SAP.seconds : 1;

// Rebuilds a displayable Status from its wire chip.
function toStatus(k: string, until: number, v: number | undefined): Status | null {
  switch (k) {
    case 'stun':
      return { kind: 'stun', until };
    case 'root':
      return v === 1 ? { kind: 'root', until, chains: true } : { kind: 'root', until };
    case 'recall':
      return { kind: 'recall', until };
    case 'airborne':
      return { kind: 'airborne', until };
    case 'untargetable':
      return { kind: 'untargetable', until };
    case 'stealth':
      return { kind: 'stealth', until };
    case 'fumble':
      return { kind: 'fumble', until };
    case 'snowball':
      return { kind: 'snowball', until };
    case 'hunted':
      return { kind: 'hunted', until };
    case 'stillward':
      return { kind: 'stillward', until };
    case 'sworn':
      // Display-only mirror: whose oath it is stays server business.
      return { kind: 'sworn', until, sourceId: 0 };
    case 'slow':
      return { kind: 'slow', until, pct: v ?? 0 };
    case 'shield':
      return { kind: 'shield', until, remaining: v ?? 0 };
    case 'mark':
      // Display-only mirror: the source pool is server business.
      return { kind: 'mark', until, stacks: v ?? 1, sourceId: 0 };
    case 'dot':
      return { kind: 'dot', until, perSecond: v ?? 0, sourceId: 0, dtype: 'magic' };
    case 'grievous':
      return { kind: 'grievous', until, factor: v ?? 0 };
    case 'taunt':
      return { kind: 'taunt', until, sourceId: 0 };
    case 'buff':
      return { kind: 'buff', until, msPct: 0, asPct: 0, armor: 0, mr: 0 };
    case 'draught':
      // The health still to drink; the pace is the one drink's (draught.ts).
      return { kind: 'draught', until, perSecond: DRAUGHT_PER_SECOND, left: v ?? 0 };
    default:
      return null;
  }
}

// match_start's x and z pairs as drifts, full until a snapshot says.
function driftsFrom(flat: readonly number[]): DriftView[] {
  const out: DriftView[] = [];
  for (let i = 0; i + 1 < flat.length; i += 2) {
    out.push({ x: flat[i]!, z: flat[i + 1]!, full: true });
  }
  return out;
}

function applyWireStatuses(
  u: Unit,
  st: { k: string; v?: number }[] | undefined,
  until: number,
): void {
  u.statuses = [];
  if (!st) return;
  for (const entry of st) {
    const status = toStatus(entry.k, until, entry.v);
    if (status) u.statuses.push(status);
  }
}

function materializeUnit(s: SnapUnit): Unit {
  return {
    id: s.i,
    team: s.t ?? 0,
    neutral: s.k === 'warden' || s.k === 'camp' || s.k === 'creature',
    kind: s.k ?? 'champion',
    championId: s.c ?? null,
    // Resolved against the match registry by the caller (applyServer).
    champion: null,
    pos: s.y !== undefined ? { x: s.x, y: s.y, z: s.z } : { x: s.x, z: s.z },
    radius: s.r ?? 0.6,
    moveSpeed: 0,
    hp: s.h,
    maxHp: s.m,
    mana: 0,
    maxMana: 0,
    stats: {
      ad: 0,
      ap: 0,
      armor: 0,
      mr: 0,
      attackRange: s.rg ?? 0,
      attackSpeed: 0,
      hpRegen: 0,
      manaRegen: 0,
      armorPen: 0,
      mrPen: 0,
      armorPenPct: 0,
      mrPenPct: 0,
    },
    statuses: [],
    cooldowns: {},
    charges: {},
    abilityRanks: { Q: 1, W: 1, E: 1, R: 0 },
    skillPoints: 0,
    skin: s.sk ?? 0,
    passiveStacks: 0,
    actedAt: -999,
    lurk: null,
    pack: null,
    ownerId: s.o ?? 0,
    bornAt: s.bn ?? 0,
    mourner: false,
    facing: null,
    wight: null,
    gate: null,
    leaf: null,
    lastDamagedAt: -999,
    lastDealtDamageAt: -999,
    outOfCombatBonus: 0,
    marchBonus: 0,
    aimUntil: 0,
    underTowerAt: -999,
    hpScale: 1,
    dmgScale: 1,
    stature: s.sta ?? 0,
    seenByAll: false,
    steady: null,
    // The battle royale's Heartwood the record carries (hw), all the
    // mirror knows of a champion's Grafts.
    grafts: s.hw ? [s.hw] : [],
    graftHits: 0,
    graftShieldAt: 0,
    graftThornAt: 0,
    graftRushAt: 0,
    graftRootAt: [],
    favors: NO_FAVORS,
    creatureId: s.cr ?? null,
    aspect: s.a ?? null,
    ascendant: s.asc === 1,
    campKind: s.ck ?? null,
    // The Range runs in the tab alone: no Strikepost comes over the wire.
    postKind: null,
    bitePct: 0,
    voidmaulAttackCount: 0,
    play: null,
    coachOrder: null,
    coachOrderSeenAt: 0,
    lanePrefer: null,
    pickedLanes: null,
    attackTargetId: null,
    attackReadyAt: 0,
    attackMoveTarget: null,
    holding: false,
    pendingSpell: null,
    activeDash: null,
    recastArmed: null,
    pendingAttack: null,
    path: [],
    level: s.l ?? 1,
    xp: 0,
    gold: 0,
    items: [],
    kills: 0,
    deaths: 0,
    assists: 0,
    cs: 0,
    killStreak: 0,
    recentDamagers: [],
    dead: false,
    respawnAt: 0,
    lastHitByChampion: 0,
    lastHitAt: -999,
    // Mirrors the sim's per-kind sight so the client fog overlay matches.
    sightRange:
      s.k === 'champion' ? 12 : s.k === 'tower' ? 10 : s.k === 'wight' ? SILTWIGHTS.sightRange : 8,
    goldBounty: 0,
    xpBounty: 0,
    sigils: [],
    sigilCooldowns: [],
    decisionTokens: DECISION_CAP,
    decisionRefillAt: 0,
    structure: s.s ?? null,
    lane: null,
    laneProgress: 0,
  };
}

// The planet as the own champion's prediction walks it (ADR 0029): the
// ground the server's sim walks (its grid, the walls a match raises
// blocked on it as the snapshots tell them), and the launch pads, which
// throw a champion whose walk ends on one (src/sim/royale/pads.ts).
export interface PlanetWalk {
  ground: Ground;
  pads: readonly { at: Vec3; to: Vec3 }[];
}

// A unit as the mirror holds it: in a battle royale a champion carries the
// bot mark of its seat (the identity block's b, ADR 0031), beside the
// sim's own fields.
export type MirrorUnit = Unit & {
  bot?: boolean;
  fire?: SnapUnit['fire'];
  trail?: SnapUnit['trail'];
};

export class ClientWorld implements IWorld {
  readonly units = new Map<number, MirrorUnit>();
  private readonly deaths = new Set<number>();
  readonly projectiles = new Map<number, Projectile>();
  readonly zones = new Map<number, Zone>();
  readonly walls = new Map<number, Wall>();
  time = 0;
  winner: TeamId | null = null;
  selfUnitId = 0;
  selfDashEnd = 0;
  private lastLiveSnap: number | null = null;
  // Bridge only the gap before the snapshot acknowledges our first cast.
  // No predictor means no order numbers, so fall back to a short timeout
  // or evidence that the first cast arrived. Never predict a hit or cost.
  private readonly sentCasts = new Map<
    'windup' | 'dash',
    {
      key: AbilityKey;
      n: number | undefined;
      expires: number;
    }
  >();
  // The round's ring has been told to the ground the prediction walks.
  private yardTold = false;
  // The first hunter of The Hunt, on its side from the moment it is named.
  private named = new NamedHunter();
  // The viewer's side now: match_start's, then its own champion's, which
  // moves in The Hunt.
  selfTeam: TeamId = 0;
  // The match's team count (ADR 0030), told by match_start.
  teamCount = TWO_TEAMS;
  // A coach seat (ADR 0013): the orders translate into coach orders and
  // the hands-on verbs are refused here already; the bot plays by itself.
  coach = false;
  // The private lobby this seat came from, which lives on after the match
  // (ADR 0036), and whether the match banks points on the ladder (ADR
  // 0027): both from the latest match_start, a rejoin's included. The end
  // screen's first button and its ladder box read them.
  lobby: string | null = null;
  scores = false;
  private scoreRows: readonly ScoreRow[] = [];
  private objAt: number | null = null;
  private rings: RingClock[] = [];
  private drifts: DriftView[] | null = null;
  private objPit: number | null = null;
  private favors: FavorStacks = NO_FAVORS;
  private enemyFavors: FavorStacks = NO_FAVORS;
  private boon: { until: number; stacks: number } | null = null;
  private enemyBoon: { until: number; stacks: number } | null = null;
  private wrathUntil: number | null = null;
  private enemyWrathUntil: number | null = null;
  // The battle royale (ADR 0031): the match's variant and seats, the mode as
  // the last snapshot told it, the last caches list and drop picks (sent
  // once a second), and who holds each champion's seat as the wire named
  // it (identity blocks, the kill feed, the scoreboard).
  private royaleMatch: { v: RoyaleVariant; seats: number; tf?: FrayStart } | null = null;
  private royaleBlock: RoyaleView | null = null;
  private soloKey?: string;
  private graftSession = 0;
  private caches: SnapCache[] = [];
  private dropPicks: WirePoint[] = [];
  // In Crews (ADR 0034), the crewmates' landing picks, kept like the others'.
  private dropMates: WirePoint[] = [];
  // The blocks sent on change (the Seedfalls, the Risings, the marks, the
  // Clamors, the own Grafts, a Thornfray bout's line): the last of each,
  // kept between sends.
  private kept: Pick<SnapRoyale, 'sf' | 'ri' | 'mk' | 'cl' | 'gr' | 'tf'> = {};
  private readonly seats = new Map<number, SeatLabel>();
  // The killer's body drawn from the mode block's wa through a Respawn
  // wait (net/watch_body.ts), by unit id; null when none is.
  private watched: number | null = null;
  // When the launch pad's throw that carries the own champion ends (0 for
  // none): the snapshot of that very time no longer lists its statuses,
  // yet the champion has a tick of its flight still to go.
  private flightEnds = 0;

  // Match-scoped champion resolution, mirroring the server sim's registry:
  // the Forge queue delivers the match's forged definitions at setup and
  // registerForged() loads them before the first snapshot arrives.
  readonly champions = new ChampionRegistry();

  // The own champion drawn where it is going (src/net/self_predict.ts,
  // ADR 0028), when the host hands in what the server's sim walks: the
  // map's walkability grid, or the planet's ground and pads (ADR 0029). A
  // spectator's mirror has none and draws what the server says.
  private readonly predictor: SelfPredictor | null;
  // The predictor walks the planet's sphere, not the plane's grid.
  private readonly predictsOnSphere: boolean;
  // The ground the server's sim walks, when the host handed it in: the
  // flight check reads it (flightRefused).
  private readonly walkGround: Ground | null;

  // The map the match is played on (ADR 0021): the mirror renders and
  // reasons on the record the server's sim runs, handed in by the host.
  constructor(
    private readonly send: (msg: ClientMsg) => void,
    readonly map: GameMap,
    walk: NavGrid | PlanetWalk | null = null,
    private readonly clock: () => number = () => performance.now(),
  ) {
    // A unit the sim's chase can strike, as the mirror sees it: in sight,
    // alive, neither hidden nor untargetable (src/sim/combat/auto_attack.ts).
    const target = (id: number) => {
      const u = this.units.get(id);
      if (!u || u.dead) return null;
      if (u.statuses.some((s) => s.kind === 'untargetable' || s.kind === 'stealth')) return null;
      return u.pos.y === undefined
        ? { x: u.pos.x, z: u.pos.z, radius: u.radius }
        : { x: u.pos.x, y: u.pos.y, z: u.pos.z, radius: u.radius };
    };
    this.predictsOnSphere = walk !== null && 'ground' in walk;
    // The Star Orchard's sim walks with strict navigation; the planet's
    // walks its paths as they are, and throws from its pads.
    if (walk === null) {
      this.predictor = null;
      this.walkGround = null;
    } else if ('ground' in walk) {
      const pads = padSites(walk.pads);
      this.walkGround = walk.ground;
      this.predictor = new SelfPredictor(walk.ground, target, {
        throws: (pos, dest) => padUnder(pads, pos, dest) !== null,
      });
    } else {
      this.walkGround = new PlaneGround(walk);
      this.predictor = new SelfPredictor(this.walkGround, target, { strict: true });
    }
  }

  // Where the renderer draws a unit this frame when it is not where the
  // newest snapshot put it: the own champion, ahead by the orders on
  // their way (IWorld). Null draws the snapshot's position.
  predictedPos(unitId: number, now: number): DrawnSelf | null {
    if (unitId !== this.selfUnitId || !this.predicting) return null;
    return this.predictor?.drawnAt(now) ?? null;
  }

  // The prediction walks the ground it was handed (src/net/self_predict.ts):
  // the plane's grid outside a battle royale, the planet's in one; on any
  // other the own champion is drawn where the server says.
  private get predicting(): boolean {
    return this.predictor !== null && (this.royaleMatch !== null) === this.predictsOnSphere;
  }

  // The battle royale's state (IWorld): null outside one.
  royaleView(): RoyaleView | null {
    return this.royaleBlock;
  }

  // The held seat needs a new consent and link after reconnect. The last
  // frame can stay on screen while the client redials.
  clearSoloActions(): void {
    this.soloKey = undefined;
    this.graftSession++;
    if (this.royaleBlock) {
      this.royaleBlock.graftSession = this.graftSession;
      delete this.royaleBlock.rally;
      delete this.royaleBlock.rallyLink;
      delete this.royaleBlock.rallyUntil;
      delete this.royaleBlock.rallyAsk;
      delete this.royaleBlock.inviteKey;
      delete this.royaleBlock.offer;
    }
  }

  // The drop: the landing point picked on the globe (IWorld).
  pickDrop(_unitId: number, p: Vec3): void {
    this.send({ t: 'drop', x: p.x, y: p.y, z: p.z });
  }

  // A card of the open Graft offer (IWorld).
  pickGraft(_unitId: number, pick: number, offer?: string): void {
    this.send({ t: 'graft', pick, ...(offer !== undefined ? { offer } : {}) });
  }

  seekRally(seek: boolean, link?: number, choice?: RallyChoice): void {
    this.send({
      t: 'rally',
      seek,
      ...(link !== undefined ? { link } : {}),
      ...(seek ? choice : undefined),
    });
  }

  // Who holds a champion's seat, as the wire named it (IWorld).
  seat(unitId: number): SeatLabel | null {
    return this.seats.get(unitId) ?? null;
  }

  private noteSeat(unitId: number, name: string | undefined, bot: boolean): void {
    if (name === undefined || name === '') return;
    this.seats.set(unitId, { name, bot });
  }

  // A new match on the same socket (Respawn's next one): nothing of the last
  // one stays in the mirror.
  private resetMatch(): void {
    this.units.clear();
    this.projectiles.clear();
    this.zones.clear();
    this.walls.clear();
    this.time = 0;
    this.winner = null;
    this.scoreRows = [];
    this.royaleBlock = null;
    this.caches = [];
    this.dropPicks = [];
    this.dropMates = [];
    this.kept = {};
    this.seats.clear();
    this.watched = null;
    this.named = new NamedHunter();
    this.yardTold = false;
    this.walkGround?.enclose?.(null);
    this.flightEnds = 0;
  }

  // The killer the fallen champion watches through its wait (the mode
  // block's wa), after the snapshot's own units: drawn from wa while the
  // snapshot sends no record of it, moved with each wa, let go when wa
  // ends. A record of its own (the killer back in sight) takes over the
  // body in place.
  private applyWatch(w: SnapWatch | undefined, sent: ReadonlySet<number>): void {
    const held = this.watched;
    if (held !== null && (sent.has(held) || !w || w.i !== held)) {
      if (!sent.has(held)) this.units.delete(held);
      this.watched = null;
    }
    if (!w || sent.has(w.i)) return;
    const rec = watchRecord(w);
    const body = this.units.get(w.i);
    if (this.watched === w.i && body) {
      body.pos.x = rec.x;
      body.pos.y = rec.y;
      body.pos.z = rec.z;
      body.hp = rec.h;
      body.maxHp = rec.m;
      body.stature = rec.sta ?? 0;
      return;
    }
    if (body) return;
    const unit: MirrorUnit = materializeUnit(rec);
    unit.champion = unit.championId ? this.champions.get(unit.championId) : null;
    this.units.set(w.i, unit);
    this.watched = w.i;
  }

  // The prediction walks a Thornfray's round as the sim does (royale/bouts/
  // plan.ts yardGround). Told once a round.
  private encloseYard(r: SnapRoyale): void {
    if (this.yardTold) return;
    this.yardTold = true;
    const kind = boutKindOf(frayGameOf(this.royaleMatch?.tf?.g)?.kind ?? '');
    const [x, y, z] = r.dusk.c;
    const yard = { center: { x, y, z }, radius: r.dusk.r };
    this.walkGround?.enclose?.(kind ? yardGround(kind, yard) : null);
  }

  private applyRoyale(r: SnapRoyale): void {
    if (r.caches) this.caches = r.caches;
    if (r.st !== 'drop') {
      this.dropPicks = [];
      this.dropMates = [];
    } else if (r.picks) {
      this.dropPicks = r.picks;
      this.dropMates = r.cp ?? [];
    }
    if (r.sf) this.kept.sf = r.sf;
    if (r.ri) this.kept.ri = r.ri;
    if (r.mk) this.kept.mk = r.mk;
    if (r.cl) this.kept.cl = r.cl;
    if (r.gr) this.kept.gr = r.gr;
    if (r.tf) this.kept.tf = r.tf;
    this.royaleBlock = {
      ...r,
      ...this.kept,
      ...(this.graftSession ? { graftSession: this.graftSession } : {}),
      ...(this.soloKey &&
      r.v === 'respawn' &&
      !r.cw &&
      !r.tf &&
      r.st !== 'over' &&
      this.time < r.end - JOIN_UNTIL_END_S
        ? { inviteKey: this.soloKey }
        : {}),
      caches: this.caches,
      picks: this.dropPicks,
      ...(this.dropMates.length > 0 ? { cp: this.dropMates } : {}),
    };
  }

  championDef(championId: string): ChampionDef | null {
    return this.champions.get(championId);
  }

  // Idempotent on purpose: match_start can arrive again on a rejoin, and
  // re-registering the same match's definitions must not throw the mirror
  // down mid-claim.
  registerForged(defs: readonly ForgedChampionDef[]): void {
    for (const def of defs) {
      if (this.champions.get(def.id) === null) this.champions.addForged(def);
    }
  }

  scoreboard(): readonly ScoreRow[] {
    return this.scoreRows;
  }

  // Both teams' Boons ride the wire (the HUD shows the enemy's threat too).
  teamBuff(team: TeamId): { until: number; stacks: number } | null {
    const b = team === this.selfTeam ? this.boon : this.enemyBoon;
    return b && b.until > this.time ? b : null;
  }

  // Both teams' Wraths ride the wire, like the Boons (IWorld).
  teamWrath(team: TeamId): number | null {
    const until = team === this.selfTeam ? this.wrathUntil : this.enemyWrathUntil;
    return until !== null && until > this.time ? until : null;
  }

  // The live Warden's pit as the last snapshot named it, on the map's
  // list (IWorld); null while none stands.
  wardenPit(): Readonly<WardenPit> | null {
    return this.objPit === null ? null : (this.map.wardenPits[this.objPit] ?? null);
  }

  objectiveSpawnAt(): number | null {
    return this.objAt;
  }

  // The rings' clocks as the last snapshot carried them, placed by the
  // map's rings (IWorld).
  ringClocks(): readonly RingClock[] {
    return this.rings;
  }

  // The snowdrifts match_start placed, filled as the last snapshot told
  // (IWorld); null when it does not snow.
  snowDrifts(): readonly DriftView[] | null {
    return this.drifts;
  }

  // Both teams' favors ride the wire, like the Boons (IWorld).
  teamFavors(team: TeamId): FavorStacks {
    return team === this.selfTeam ? this.favors : this.enemyFavors;
  }

  // The server already scoped the snapshot to this team's vision.
  isVisible(_team: TeamId, unitId: number): boolean {
    return this.units.has(unitId);
  }

  wasKilled(unitId: number): boolean {
    return this.deaths.has(unitId);
  }

  // Each order the hands send carries its number for the prediction, which
  // walks it at once; a coach's orders are the bot's to follow.
  orderMove(_unitId: number, x: number, z: number, y?: number): void {
    if (this.coach) {
      this.send({ t: 'order', kind: 'goto', x, z });
      return;
    }
    const n = this.predicting ? this.predictor?.move(point(x, z, y), this.clock()) : undefined;
    const msg: ClientMsg = y === undefined ? { t: 'move', x, z } : { t: 'move', x, y, z };
    this.send(n === undefined ? msg : { ...msg, n });
  }

  orderAttack(_unitId: number, targetId: number): void {
    if (this.coach) {
      this.send({ t: 'order', kind: 'focus', targetId });
      return;
    }
    const n = this.predicting ? this.predictor?.chase(targetId, this.clock()) : undefined;
    this.send(n === undefined ? { t: 'attack', targetId } : { t: 'attack', targetId, n });
  }

  // Walked like a move: the server stops it at the first enemy it meets,
  // which the next snapshots tell.
  orderAttackMove(_unitId: number, x: number, z: number, y?: number): void {
    if (this.coach) {
      this.send({ t: 'order', kind: 'goto', x, z });
      return;
    }
    const n = this.predicting
      ? this.predictor?.move(point(x, z, y), this.clock(), true)
      : undefined;
    const msg: ClientMsg =
      y === undefined ? { t: 'attack_move', x, z } : { t: 'attack_move', x, y, z };
    this.send(n === undefined ? msg : { ...msg, n });
  }

  // A recall stands the champion still to channel (src/sim/recall.ts). A
  // battle royale has none (server/royale_commands.ts): nothing answers
  // it there, so nothing is predicted of it.
  startRecall(_unitId: number): void {
    if (this.coach) {
      this.send({ t: 'order', kind: 'back' });
      return;
    }
    const n =
      this.predicting && this.royaleMatch === null ? this.predictor?.stop(this.clock()) : undefined;
    this.send(n === undefined ? { t: 'recall' } : { t: 'recall', n });
  }

  orderStop(_unitId: number): void {
    if (this.coach) {
      this.send({ t: 'order', kind: 'hold' });
      return;
    }
    const n = this.predicting ? this.predictor?.stop(this.clock()) : undefined;
    this.send(n === undefined ? { t: 'stop' } : { t: 'stop', n });
  }

  castAbility(_unitId: number, key: AbilityKey, aim: Vec2): boolean {
    if (this.coach) return false;
    const now = this.clock();
    const self = this.units.get(this.selfUnitId);
    const slot = self && castSlot(self, key, this.time);
    if (slot && self) {
      if (occupiedUntil(self, key, this.time, this.selfDashEnd) > this.time) return false;
      if ((this.sentCasts.get(slot)?.expires ?? 0) > now) return false;
    }
    const n = this.predicting ? this.predictor?.cast(this.windupOf(key, now), now) : undefined;
    if (slot) this.sentCasts.set(slot, { key, n, expires: now + 500 });
    const msg: ClientMsg =
      aim.y === undefined
        ? { t: 'cast', key, x: aim.x, z: aim.z }
        : { t: 'cast', key, x: aim.x, y: aim.y, z: aim.z };
    this.send(n === undefined ? msg : { ...msg, n });
    return true;
  }

  // A cast aimed where its flight's line is blocked (IWorld), read on the
  // ground the server's sim walks: the server refuses it, and the press is
  // told why before it is sent. On the ground the server's sim walks only:
  // outside a battle royale the plane's grid, in one the planet's.
  flightRefused(_unitId: number, key: AbilityKey, aim: Vec2): boolean {
    const self = this.units.get(this.selfUnitId);
    const def = self?.champion?.abilities[key];
    if (!self || !def || !this.walkGround) return false;
    if ((this.royaleMatch !== null) !== this.predictsOnSphere) return false;
    const spec = specForRank(def, Math.max(1, self.abilityRanks[key] ?? 0));
    return flightRefused(this.walkGround, self.pos, spec, aim);
  }

  // The windup a cast sent now will plant the champion for, when the
  // mirror can tell the sim will start it (src/sim/combat/casting.ts): the
  // rank, the cooldown and the mana allow it, no stun stops it, and it
  // needs no unit to aim at, which only the server's sight settles. Null
  // when it will not plant the champion, or when that cannot be told.
  private windupOf(key: AbilityKey, now: number): number | null {
    const self = this.units.get(this.selfUnitId);
    const def = self?.champion?.abilities[key];
    if (!self || !def?.windup || def.windup <= 0 || !this.predictor) return null;
    const rank = self.abilityRanks[key] ?? 0;
    if (rank <= 0) return null;
    const at = this.predictor.landsAt(now);
    if ((self.cooldowns[key] ?? 0) > at || self.mana < def.manaCost) return null;
    if (self.statuses.some((s) => (s.kind === 'stun' || s.kind === 'airborne') && s.until > at)) {
      return null;
    }
    const kind = specForRank(def, rank).kind;
    if (kind === 'enemy_target' || kind === 'dash') return null;
    return def.windup;
  }

  castSigil(_unitId: number, slot: number, aim: Vec2): boolean {
    if (this.coach) return false;
    this.send(
      aim.y !== undefined
        ? { t: 'sigil', slot, x: aim.x, y: aim.y, z: aim.z }
        : { t: 'sigil', slot, x: aim.x, z: aim.z },
    );
    return true;
  }

  buyItem(_unitId: number, itemId: string): boolean {
    if (this.coach) return false;
    this.send({ t: 'buy', itemId });
    return true;
  }

  sellItem(_unitId: number, slot: number): boolean {
    if (this.coach) return false;
    this.send({ t: 'sell', slot });
    return true;
  }

  drinkItem(_unitId: number, slot: number): boolean {
    if (this.coach) return false;
    // The sim's own rule (draught.ts): one draught at a time. Refused here,
    // the HUD says so, as it does offline.
    const self = this.units.get(this.selfUnitId);
    if (self && draughtLeft(self, this.time) > 0) return false;
    this.send({ t: 'drink', slot });
    return true;
  }

  levelAbility(_unitId: number, key: AbilityKey): boolean {
    if (this.coach) return false;
    this.send({ t: 'skill', key });
    return true;
  }

  // Returns true when the message changed world state (a new snapshot).
  applyServer(msg: ServerMsg): boolean {
    if (msg.t === 'match_start') {
      // A battle royale's start is a new match even on the same socket.
      if (msg.royale) this.resetMatch();
      this.royaleMatch = msg.royale ?? null;
      this.soloKey =
        msg.royale?.v === 'respawn' && !msg.royale.c && !msg.royale.tf ? msg.soloKey : undefined;
      // Alone against everyone: neither a crew nor a Thornfray's side.
      this.champions.soloRoyale =
        !!msg.royale && msg.royale.c === undefined && typeof msg.royale.tf?.t[0]?.[4] !== 'number';
      this.sentCasts.clear();
      this.selfDashEnd = 0;
      this.lastLiveSnap = null;
      this.selfUnitId = msg.selfUnitId;
      this.selfTeam = msg.team;
      this.teamCount = msg.teams ?? TWO_TEAMS;
      this.drifts = msg.snow ? driftsFrom(msg.snow) : null;
      this.coach = msg.coach === true;
      this.lobby = typeof msg.lobby === 'string' ? normalizeJoinCode(msg.lobby) : null;
      this.scores = msg.scores === true;
      // Forge queue: the match's forged definitions land here, before any
      // snapshot can name one of them.
      if (msg.forged) this.registerForged(msg.forged);
      return false;
    }
    if (msg.t === 'score') {
      this.scoreRows = msg.rows;
      if (this.royaleMatch) {
        for (const r of msg.rows) this.noteSeat(r.unitId, r.player ?? undefined, r.b === 1);
      }
      return false;
    }
    if (msg.t !== 'snap') return false;

    // Where the prediction walks the own champion, before the snapshot
    // moves the unit it may be chasing: the ease starts from there.
    const now = this.clock();
    const walked = this.predicting ? (this.predictor?.walkedAt(now) ?? null) : null;

    this.time = msg.time;
    this.winner = msg.winner;

    for (const id of msg.gone) this.units.delete(id);
    const ccUntil = msg.time + 0.35;
    for (const s of msg.units) {
      let unit = this.units.get(s.i);
      if (!unit) {
        unit = materializeUnit(s);
        unit.champion = unit.championId ? this.champions.get(unit.championId) : null;
        this.units.set(s.i, unit);
      } else {
        unit.pos.x = s.x;
        unit.pos.z = s.z;
        if (s.y !== undefined) unit.pos.y = s.y;
        unit.hp = s.h;
        unit.maxHp = s.m;
        if (s.l !== undefined) unit.level = s.l;
        // An identity sent again: a champion that changed sides (The Hunt)
        // is on its new team, in its new body.
        if (s.t !== undefined) unit.team = s.t;
        if (s.r !== undefined) unit.radius = s.r;
      }
      if (s.i === this.selfUnitId && s.t !== undefined) this.selfTeam = s.t;
      // The seat's name and bot mark, with the identity block: sent again
      // when the seat changes hands.
      if (s.k !== undefined && s.n !== undefined) {
        this.noteSeat(s.i, s.n, s.b === 1);
        unit.bot = s.b === 1;
      }
      unit.dead = s.d === 1;
      if (unit.kind === 'champion') unit.respawnAt = s.backAt ?? 0;
      if (unit.kind === 'champion') unit.grafts = s.hw ? [s.hw] : [];
      if (unit.kind === 'champion') unit.stature = s.sta ?? 0;
      unit.play = s.p ?? null;
      unit.coachOrder = s.co ?? null;
      if (unit.championId === 'dain') unit.fire = s.fire;
      unit.trail = s.trail;
      if (unit.championId === 'ashvyn') unit.passiveStacks = s.twin ? 2 : 0;
      applyWireStatuses(unit, s.st, ccUntil);
      if (unit.kind === 'wight') applyWight(unit, s);
      // Windup telegraph mirror: the renderer reads pendingSpell to draw
      // the charge and its aim for every visible champion.
      unit.pendingSpell = s.w
        ? {
            key: s.w.k,
            aim: s.w.y !== undefined ? { x: s.w.x, y: s.w.y, z: s.w.z } : { x: s.w.x, z: s.w.z },
            resolveAt: s.w.u,
          }
        : null;
    }

    this.objAt = msg.objAt ?? null;
    this.objPit = msg.objPit ?? null;
    const full = msg.sn ?? 0;
    this.drifts?.forEach((d, i) => {
      d.full = (full & (1 << i)) !== 0;
    });
    this.rings = (msg.rings ?? []).flatMap((r) => {
      const site = this.map.rings?.find((ring) => ring.id === r.r);
      if (!site) return [];
      return [
        {
          ring: r.r,
          creature: creatureOfRing(r.r).id,
          x: site.x,
          z: site.z,
          unitId: r.u,
          riseAt: r.at,
          roseAt: r.ro ?? null,
          aspect: r.a,
          ascendant: r.asc === 1,
        },
      ];
    });
    if (msg.self) {
      const snap = msg.self;
      this.selfDashEnd = snap.dash ? this.time + (snap.dashMs ?? 250) / 1000 : 0;
      for (const [slot, sent] of this.sentCasts) {
        const received =
          sent.n === undefined ? (snap.cooldowns[sent.key] ?? 0) > this.time : snap.ack >= sent.n;
        if (snap.dead || received) this.sentCasts.delete(slot);
      }
      this.favors = msg.self.favors ?? NO_FAVORS;
      this.enemyFavors = msg.self.enemyFavors ?? NO_FAVORS;
      this.boon =
        msg.self.boonUntil !== undefined
          ? { until: msg.self.boonUntil, stacks: msg.self.boonStacks ?? 1 }
          : null;
      this.enemyBoon =
        msg.self.enemyBoonUntil !== undefined
          ? { until: msg.self.enemyBoonUntil, stacks: msg.self.enemyBoonStacks ?? 1 }
          : null;
      this.wrathUntil = msg.self.wrathUntil ?? null;
      this.enemyWrathUntil = msg.self.enemyWrathUntil ?? null;
      const self = this.units.get(this.selfUnitId);
      if (self) {
        self.mana = msg.self.mana;
        self.maxMana = msg.self.maxMana;
        self.stats.ad = msg.self.ad ?? 0;
        self.gold = msg.self.gold;
        self.level = msg.self.level;
        self.xp = msg.self.xp;
        self.dead = msg.self.dead;
        self.respawnAt = msg.self.respawnAt;
        self.cooldowns = msg.self.cooldowns;
        self.attackTargetId = msg.self.tgt ?? null;
        if (self.championId === 'dain' || self.championId === 'ashvyn') {
          self.passiveStacks =
            msg.self.stacks ?? (self.championId === 'ashvyn' ? self.passiveStacks : 0);
        }
        self.recastArmed = msg.self.recast ?? null;
        // The charge stores (CONTEXT.md: Charge), for the HUD's count.
        self.charges = {};
        for (const [key, pair] of Object.entries(msg.self.ch ?? {})) {
          if (pair) self.charges[key as AbilityKey] = { count: pair[0], nextAt: pair[1] };
        }
        self.abilityRanks = msg.self.abilityRanks;
        self.skillPoints = msg.self.skillPoints;
        self.sigilCooldowns = msg.self.sigilCooldowns;
        self.items = msg.self.items;
        self.sigils = msg.self.sigils;
        // The seat's assigned lane (ADR 0026): the mirror holds no other
        // unit's lane, but its own is the in-match guidance's to read.
        self.lane = msg.self.lane;
        self.statuses = [];
        for (const entry of msg.self.statuses) {
          const status = toStatus(entry.k, entry.until, entry.v);
          if (status) self.statuses.push(status);
        }
      }
    }

    const seenP = new Set<number>();
    for (const p of msg.projectiles) {
      seenP.add(p.i);
      const existing = this.projectiles.get(p.i);
      if (existing) {
        existing.pos.x = p.x;
        existing.pos.z = p.z;
        // A bolt goes with its caster when they change sides.
        existing.team = p.t;
        if (p.y !== undefined) existing.pos.y = p.y;
        // A bolt born in the fog can come into sight with its victim later.
        if (existing.homingTargetId === null && p.h !== undefined) existing.homingTargetId = p.h;
      } else {
        this.projectiles.set(p.i, {
          id: p.i,
          sourceId: p.s ?? 0,
          team: p.t,
          pos: p.y !== undefined ? { x: p.x, y: p.y, z: p.z } : { x: p.x, z: p.z },
          dir: { x: 1, z: 0 },
          speed: 0,
          radius: p.r,
          maxRange: 0,
          traveled: 0,
          // What the renderer needs to draw a tower's shot as the authored
          // missile (renderer.ts crownFlight); the sim's own flight is
          // server-side and nothing here steers.
          homingTargetId: p.h ?? null,
          pierce: false,
          hitIds: new Set(),
          power: { ad: 0, ap: 0 },
          onHit: [],
          allyEffects: [],
          chain: null,
          leaveWall: null,
          aftershock: null,
          splashOnHit: null,
          vfx: p.v ?? null,
          ...(p.sk === undefined ? {} : { casterSkin: p.sk }),
        });
      }
    }
    for (const id of [...this.projectiles.keys()]) {
      if (!seenP.has(id)) this.projectiles.delete(id);
    }

    const seenZ = new Set<number>();
    for (const z of msg.zones) {
      seenZ.add(z.i);
      const existingZone = this.zones.get(z.i);
      if (existingZone) {
        // Zones rarely move today, but a frozen mirror would silently
        // misplace any future moving zone.
        existingZone.pos.x = z.x;
        existingZone.pos.z = z.z;
        existingZone.team = z.t;
        if (z.y !== undefined) existingZone.pos.y = z.y;
      } else {
        this.zones.set(z.i, {
          id: z.i,
          sourceId: 0,
          team: z.t,
          pos: z.y !== undefined ? { x: z.x, y: z.y, z: z.z } : { x: z.x, z: z.z },
          radius: z.r,
          until: z.until ?? 0,
          tickEvery: 0,
          nextTickAt: 0,
          power: { ad: 0, ap: 0 },
          onEnter: [],
          onTick: [],
          allyOnTick: [],
          detonateAt: null,
          onDetonate: [],
          entered: new Set(),
          reveal: false,
          boundary: null,
          boundaryNextAt: new Map(),
          insideIds: new Set(),
          leaveZone: null,
          vfx: z.v ?? null,
          ...(z.sk === undefined ? {} : { casterSkin: z.sk }),
        });
      }
    }
    for (const id of [...this.zones.keys()]) {
      if (!seenZ.has(id)) this.zones.delete(id);
    }

    const seenW = new Set<number>();
    for (const w of msg.walls ?? []) {
      seenW.add(w.i);
      const standing = this.walls.get(w.i);
      if (standing) standing.team = w.t;
      else {
        this.walls.set(w.i, {
          id: w.i,
          sourceId: 0,
          team: w.t,
          a: w.y1 !== undefined ? { x: w.x1, y: w.y1, z: w.z1 } : { x: w.x1, z: w.z1 },
          b: w.y2 !== undefined ? { x: w.x2, y: w.y2, z: w.z2 } : { x: w.x2, z: w.z2 },
          until: w.u,
          // The mirror's record blocks nothing: pathing is server truth, and
          // the prediction blocks its own grid (standWalls, below).
          samples: [],
          ...(w.rg
            ? {
                ring: {
                  center:
                    w.rg.y !== undefined
                      ? { x: w.rg.x, y: w.rg.y, z: w.rg.z }
                      : { x: w.rg.x, z: w.rg.z },
                  radius: w.rg.r,
                },
              }
            : {}),
        });
      }
    }
    for (const id of [...this.walls.keys()]) {
      if (!seenW.has(id)) this.walls.delete(id);
    }
    // The prediction walks round the walls standing, as the sim does, on
    // the plane's grid as on the planet's (src/net/self_predict.ts).
    if (this.predicting) this.predictor?.standWalls(this.walls.values());

    if (msg.royale) this.applyRoyale(msg.royale);
    const fray = this.royaleBlock?.tf;
    if (fray && msg.royale) this.encloseYard(msg.royale);
    if (fray) {
      this.named.step(fray, this.units, this.projectiles.values());
      this.selfTeam = this.units.get(this.selfUnitId)?.team ?? this.selfTeam;
    }
    if (this.royaleMatch) this.applyWatch(msg.royale?.wa, new Set(msg.units.map((s) => s.i)));
    // A cast event confirms the spend at the start of this tick, including
    // a recast or a sigil. An ack alone also covers refused orders. A batch
    // spanning several ticks has no individual cast times, so start fresh.
    const self = msg.self && this.units.get(this.selfUnitId);
    const previous = this.lastLiveSnap;
    this.lastLiveSnap = self && !self.dead ? this.time : null;
    const consecutive = previous !== null && Math.abs(this.time - previous - DT) < 1e-6;
    if (self && (self.dead || !consecutive)) {
      self.decisionTokens = DECISION_CAP;
      self.decisionRefillAt = this.time;
    }
    // A unit in gone may have simply walked into fog. Only a scoped
    // death event confirms that a visible body should play its fall.
    this.deaths.clear();
    for (const e of msg.events) {
      if (e.e === 'cast' && self && e.unitId === self.id && !self.dead && consecutive)
        spendDecisionToken(self, previous);
      if (e.e === 'death') this.deaths.add(e.unitId);
      if (e.e === 'death' || e.e === 'royale_out') {
        this.noteSeat(e.unitId, e.n, e.vb === 1);
        if (e.kn) this.noteSeat(e.killerId, e.kn, e.kb === 1);
      }
    }

    if (self && !self.dead && consecutive && self.decisionTokens < DECISION_CAP) {
      // Refill the mirror by the same floating-point step as the sim.
      // The wire rounds the clock and can put the last token a tick early.
      hasDecisionToken(self, previous + DT);
      self.decisionRefillAt = this.time;
    }

    if (this.predicting && msg.self) {
      this.observeSelf(msg.self, msg.time, msg.winner !== null, now, walked);
    }
    return true;
  }

  // The newest state of the own champion's walk, for the prediction. On
  // the planet the snapshot does not carry the path (the predictor
  // remembers the walk it answered), and the prediction rests through the
  // drop and a launch pad's throw, where the server carries the champion
  // in ways no walk draws.
  private observeSelf(
    snap: SelfSnap,
    time: number,
    over: boolean,
    now: number,
    walked: Vec2 | null,
  ): void {
    const self = this.units.get(this.selfUnitId);
    if (!self || !this.predictor) return;
    let stillUntil = self.pendingSpell?.resolveAt ?? 0;
    let airborne = 0;
    let untargetable = 0;
    for (const s of snap.statuses) {
      if (s.k === 'root' || s.k === 'stun' || s.k === 'airborne') {
        stillUntil = Math.max(stillUntil, s.until);
      }
      if (s.k === 'airborne') airborne = Math.max(airborne, s.until);
      if (s.k === 'untargetable') untargetable = Math.max(untargetable, s.until);
    }
    const planet = this.royaleMatch !== null;
    // A pad's throw: airborne and untargetable to the same end
    // (src/sim/royale/mode.ts stepPads).
    if (planet && airborne > time && airborne === untargetable) this.flightEnds = airborne;
    const flying = planet && time <= this.flightEnds + 1e-6;
    const resting = planet && (this.royaleBlock?.st !== 'play' || flying);
    this.predictor.observe(
      {
        time,
        pos: copy(self.pos),
        path: planet ? null : pathOfPairs(snap.path),
        speed: snap.ms,
        stillUntil,
        chaseId: snap.tgt ?? null,
        range: snap.rg,
        radius: self.radius,
        // A server that does not tell the walk has nothing to predict on.
        off:
          self.dead ||
          snap.dash === 1 ||
          over ||
          resting ||
          this.coach ||
          typeof snap.ms !== 'number' ||
          typeof snap.ack !== 'number',
        ack: snap.ack ?? 0,
        ackAt: snap.ackAt ?? 0,
        ...(planet
          ? { windupEnds: self.pendingSpell?.resolveAt ?? 0, airborneEnds: airborne }
          : {}),
      },
      now,
      walked,
    );
  }
}
