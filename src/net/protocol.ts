// The wire protocol, shared verbatim by the server and the client. JSON over
// one WebSocket. Snapshots are team-scoped: the server only sends what the
// client's team can see (the fog of war is enforced server-side), with
// full identity fields sent once per unit per client ("full" vs "lite"
// records, the world-of-claudecraft pattern).

import type { CoachOrder, CoachOrderKind } from '../sim/coach';
import type { VoidmaulSlamEvent } from '../sim/combat/voidmaul_slam';
import type { CampKind } from '../sim/content/camps';
import type { LaneId } from '../sim/content/map';
import type { AspectId, CreatureId, RingId } from '../sim/content/rings';
import type { VoidmaulAttackKind } from '../sim/content/voidmaul_slam';
import type { FavorStacks } from '../sim/favors';
import type { ForgedDisplay } from '../sim/forge/display';
import type { ForgedChampionDef } from '../sim/forge/forged_def';
import type { LanePreference } from '../sim/playbook/types';
import type { AbilityKey, ScoreRow, TeamId, Vec2 } from '../sim/types';
import type { StructureMeta, UnitKind } from '../sim/unit';
import type { CombatNote, HitNote } from './combat_notes';
import type { FrayClientMsg, FrayGather, FrayResult, FrayStart } from './fray_wire';
import type {
  FevertideStep,
  LastLightStep,
  MarkKind,
  RisingKind,
  RoyaleClientMsg,
  RoyaleResult,
  RoyaleVariant,
  SnapRoyale,
  SoloRoom,
  WirePoint,
} from './royale_wire';
import type { SoloCrestAward } from './solo_crests';
import type { VisibleTrail } from './visible_dash';

// The sealed asset pointers a match carries per forged champion, so every
// client in it can load the generated model: the model path is relative to
// the asset route, family picks the default weapon prop, display is the
// workshop's saved tuning.
export interface ForgedMatchAssets {
  model: string | null;
  family: string | null;
  // The champion's own generated weapon GLB (relative asset path), if built.
  weapon: string | null;
  // The exact baked clip name per renderer role (idle, run, attack, cast,
  // death), as the creator picked them; null on models sealed before the
  // pick existed (the renderer then falls back to name matching).
  clips: Record<string, string> | null;
  // Per-role animation-only GLBs riding beside a rigged model (relative
  // asset paths): the per-clip bake architecture. Null when the model is
  // a single self-contained file (pre-split bakes, and the mock).
  clipFiles: Record<string, string> | null;
  display: ForgedDisplay | null;
  // The creator's chosen spell icon per slot (Q W E R), relative asset
  // paths, so the champion's HUD wears its own art; empty when none was
  // chosen (the procedural painting stands in). Absent on blocks saved
  // before icons traveled: the client then keeps the painting.
  icons?: Record<string, string>;
}

// How finely the page draws its match (src/game/quality_ladder.ts), for
// the seat report (server/seat_report.ts): the step on the device's ladder
// (0 its best), the lean level the context was made with
// (src/game/quality_memory.ts), the canvas's pixels per CSS pixel, the
// picture's size in pixels, and whether the ground shows shadows.
export interface DrawnQualityWire {
  step: number;
  lean: number;
  ratio: number;
  w: number;
  h: number;
  shadows: boolean;
  // The browser draws its 3D without a graphics card (game/page_start.ts);
  // absent when it draws with one.
  soft?: true;
  // The player's own choice in the settings (game/quality_start.ts);
  // absent on Auto.
  set?: 'low' | 'high';
}

export type ClientMsg =
  // Carries no identity: the session cookie settled that on the upgrade
  // (ADR 0006). It only asks whether a live match is still holding this
  // account's seat, so a dropped connection can claim it back.
  // The screen says which map the client has loaded. Older clients omit it.
  | { t: 'hello'; screen?: 'classic' | 'royale' | 'spectate'; resumeSolo?: string }
  // forge: enter the Forge queue instead (plan-forge phase 6), where
  // select also offers the account's finalized forged champions.
  | { t: 'queue'; forge?: boolean }
  | { t: 'start_now' }
  // away: said on a socket of its own by a page that left while its link
  // was down (src/net/royale_redial.ts): the battle royale champion held for
  // the account is let go.
  | { t: 'leave'; away?: true }
  | { t: 'create_lobby' }
  | { t: 'join_lobby'; code: string }
  // Pick your side in a private lobby (duo vs bots needs a team choice;
  // seats used to alternate by join order with no way to play together).
  | { t: 'lobby_team'; team: TeamId }
  | { t: 'start_lobby' }
  // Host only: the whole lobby enters the public queue as one party,
  // landing on the same side of whatever match forms.
  | { t: 'queue_party' }
  // Host only, in an open lobby: remove a member by its number in the
  // lobby (LobbyPlayer.n); the code refuses that account or Guest from
  // then on, by its id (ADR 0036).
  | { t: 'lobby_remove'; member: number }
  // Watch a live match from one team's point of view (fog included): the
  // server answers with match_start carrying selfUnitId 0, then streams
  // that team's snapshots with self null.
  | { t: 'spectate'; matchId: number; team: TeamId }
  // bot: lock the account's own bot into this seat (ADR 0013); the bot's
  // champion, sigils and skin replace the three fields, which still ride
  // for the fallback when the resolver says no. lane: the seat's lane
  // preference (ADR 0026), claimed with the lock when it was not before;
  // a full lane keeps the seat's earlier claim.
  | {
      t: 'pick';
      championId: string;
      sigils: [string, string];
      skin?: number;
      bot?: string;
      lane?: LanePreference;
    }
  // A lane claim at champion select, before Lock in (ADR 0026): first come,
  // first served inside the team, answered with a select_update either
  // way, so a refused claim reverts. Meaningless once the match runs.
  | { t: 'lane'; lane: LanePreference }
  // The match's first picture is on screen (src/main.ts): what the seat
  // report's load time reads (server/seat_report.ts). ms: how long the
  // player waited for it in view, by the page's clock, from the moment
  // they were sent to wait (game/door_clock.ts). Never a match command.
  | { t: 'loaded'; ms?: number }
  // The echo of the server's round-trip probe, sent back at once, with the
  // frames a second the page drew since the last one (null while hidden),
  // how finely it draws them (null outside a match), and the longest it
  // stood still between two paints since the last one, in ms (null while
  // hidden). The frames and the standstill are told only for a stretch a
  // match was drawn all along (game/match_span.ts); the echo of a probe
  // sent between the regular ones carries its number alone.
  | {
      t: 'probe';
      n: number;
      fps?: number | null;
      q?: DrawnQualityWire | null;
      gap?: number | null;
    }
  // A first step done in this match, or 'off' when the player hid the
  // guide (src/ui/first_steps.ts): what the seat report says of how far
  // a newcomer was led (server/seat_report.ts). Never a match command.
  | { t: 'step'; id: string }
  // A coach order for the account's own bot seat (ADR 0013): one at a
  // time, free releases it. Refused on any other seat.
  | { t: 'order'; kind: CoachOrderKind; x?: number; z?: number; targetId?: number }
  // n: the order's number in this connection's sequence, for the own
  // champion's prediction (src/net/self_predict.ts): the server tells which
  // it has applied (SelfSnap ack), so the client knows which of its orders
  // the newest state already holds. Never recorded in a replay.
  // y: a point on the planet's sphere carries it beside x and z (ADR 0029);
  // a point on the plane never does.
  | { t: 'move'; x: number; z: number; y?: number; n?: number }
  | { t: 'attack'; targetId: number; n?: number }
  | { t: 'attack_move'; x: number; z: number; y?: number; n?: number }
  | { t: 'stop'; n?: number }
  | { t: 'recall'; n?: number }
  | { t: 'cast'; key: AbilityKey; x: number; z: number; y?: number; n?: number }
  | { t: 'sigil'; slot: number; x: number; z: number; y?: number }
  | { t: 'buy'; itemId: string }
  | { t: 'sell'; slot: number }
  | { t: 'drink'; slot: number }
  | { t: 'skill'; key: AbilityKey }
  | { t: 'chat'; text: string }
  | { t: 'ping'; x: number; z: number }
  // The battle royale's own (src/net/royale_wire.ts, ADR 0031): entering
  // one, and the landing point picked during the drop.
  | RoyaleClientMsg
  // A Thornfray's own (net/fray_wire.ts, ADR 0035): entering one of its
  // games, and the gathering's Start now.
  | FrayClientMsg;

// Lite fields ride every snapshot; the optional identity block only on the
// first snapshot after the unit (re)enters this client's vision.
export interface SnapUnit {
  // Visible flight only. No destination or return point on a public unit.
  trail?: VisibleTrail;
  // Ashvyn's visible second arrow is ready, including after Hunter's Step.
  twin?: 1;
  // Dain only, while a visible guard or charged attack is active.
  fire?: import('./ember').EmberTimes;
  i: number;
  x: number;
  z: number;
  // On the planet's sphere (ADR 0029): the third coordinate. Never on the
  // plane, so the Star Orchard's records keep their shape.
  y?: number;
  h: number;
  m: number;
  l?: number;
  // Dead flag (champions linger while dead for their own team).
  d?: 1;
  // Allied champion return time on the match clock, only while down.
  backAt?: number;
  // Active display-relevant statuses (crowd control), with an optional value.
  st?: { k: string; v?: number }[];
  k?: UnitKind;
  t?: TeamId;
  c?: string | null;
  // Cosmetic skin index (champions), identity block only.
  sk?: number;
  r?: number;
  rg?: number;
  s?: StructureMeta;
  // Pending windup cast: ability key, aim point, and resolve time. Rides
  // every snapshot while the champion charges, so BOTH teams see the
  // telegraph (the counterplay window is only fair if it is visible).
  w?: { k: AbilityKey; x: number; z: number; y?: number; u: number };
  // The active play of an ALLIED bot (ADR 0013), for the overlay. Never
  // sent for the other team: a bot's decisions are its own team's business.
  p?: string;
  // The coach order an ALLIED bot stands under (ADR 0013), for the coach
  // bar to answer with what the sim holds rather than what was clicked.
  // Team-scoped like the play.
  co?: CoachOrder;
  // A ring creature's identity and the aspect it carries (ADR 0022),
  // identity block only: both are fixed for the creature's life.
  cr?: CreatureId;
  a?: AspectId;
  // 1 on an Ascendant (CONTEXT.md): the bigger body, the Wrath on its death.
  asc?: 1;
  // A camp body's kind (content/camps.ts), in the identity block.
  ck?: CampKind;
  // A Siltwight (ADR 0038, net/wight_wire.ts): its summoner and the match
  // time it climbed out, identity block; 1 while it is a Mourner and the
  // way it faces (0 to 255 turns from east toward north), every record.
  o?: number;
  bn?: number;
  mo?: 1;
  f?: number;
  // The battle royale (ADR 0031), identity block only: the seat's name,
  // a person's or an invented one, and 1 when a bot holds the seat. Sent
  // again whenever the seat changes hands (a drop in, a person leaving).
  n?: string;
  b?: 1;
  // The battle royale: the Heartwood Graft a champion carries (CONTEXT.md:
  // Graft), shown on it to everyone who sees it; every record while held.
  hw?: string;
  // A Thornfray: what a champion's takedowns made of it, in steps and halves
  // of one (CONTEXT.md: Stature); every record while it has any.
  sta?: number;
}

// A ring's clock on the wire (ADR 0022): the ring, the live creature's id
// or null, when the next rises or null, and the aspect in play. The
// creature and the ring's place are the map's (ClientWorld.map.rings).
export interface SnapRing {
  r: RingId;
  u: number | null;
  at: number | null;
  // The aspect in play, null when the rise is the Ascendant's.
  a: AspectId | null;
  // 1 when the live creature, or the next to rise, is the Ascendant.
  asc?: 1;
  // When the live creature rose; absent between rises.
  ro?: number;
}

export interface SnapMobile {
  // Expiry of a timed shower in simulation seconds for late observers.
  until?: number;
  i: number;
  x: number;
  z: number;
  // On the planet's sphere, like a unit's.
  y?: number;
  r: number;
  t: TeamId;
  // Cosmetic ability tag ('championId_KEY' or 'sigil_id'); absent for auto
  // attacks. Clients pick per-ability visuals from it.
  v?: string;
  // Shooter's unit id (projectiles only), so renderers can spawn the bolt
  // at the weapon's muzzle. Cosmetic: hit tests stay on the sim positions.
  s?: number;
  // The caster's skin, only when it is one that repaints spells (the earned
  // skin), so a bolt or a field reads right with its caster out of sight.
  sk?: number;
  // The unit a homing bolt flies at (projectiles only), when that unit is in
  // the recipient's sight: what lets the renderer tell a tower's shot and
  // draw its authored missile rather than a plain bolt. Cosmetic.
  h?: number;
}

// An ability wall (kits-v2): terrain both teams always see, so it never
// fog-scopes. Endpoints plus expiry; the client draws and drops it.
export interface SnapWall {
  i: number;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  // On the planet's sphere, each endpoint's third coordinate.
  y1?: number;
  y2?: number;
  t: TeamId;
  u: number;
  // A chord of an Oathfield: the ring's center and radius, drawn as the
  // oath's stone and walked round as the sim does.
  rg?: { x: number; z: number; y?: number; r: number };
}

export interface SelfSnap {
  // Private charge meter on Heat and Twinshot.
  stacks?: number;
  recast?: { key: AbilityKey; until: number; origin: Vec2 };
  mana: number;
  maxMana: number;
  // Current attack damage, for the client's last-hit indicator.
  ad: number;
  gold: number;
  level: number;
  xp: number;
  dead: boolean;
  respawnAt: number;
  cooldowns: Partial<Record<AbilityKey, number>>;
  // The stores of the abilities cast from charges (CONTEXT.md: Charge), per
  // key: the charges in store and when the next comes back. Absent when
  // the kit carries none.
  ch?: Partial<Record<AbilityKey, [count: number, nextAt: number]>>;
  // Effective ability ranks and unspent skill points, for the HUD pips.
  abilityRanks: Record<AbilityKey, number>;
  skillPoints: number;
  sigilCooldowns: number[];
  items: string[];
  sigils: string[];
  // The client's own full status list, for the HUD chips.
  statuses: { k: string; until: number; v?: number }[];
  // The seat's assigned lane (CONTEXT.md; ADR 0026), null for a seat in
  // the forest. Every snapshot, so setup, a rejoin, a drop-in and a seat
  // changing hands all tell it with no message of their own. Never on
  // anything the other team receives.
  lane: LaneId | null;
  // The viewer team's Warden's Boon, absent when inactive.
  boonUntil?: number;
  boonStacks?: number;
  // The ENEMY team's Boon, absent when inactive. A team-wide +8 percent per
  // stack is exactly the kind of fact a player must SEE to respect; no
  // vision question applies, the claim is announced to both teams anyway.
  enemyBoonUntil?: number;
  enemyBoonStacks?: number;
  // Both teams' Wraths (CONTEXT.md), when each ends; absent when none.
  wrathUntil?: number;
  enemyWrathUntil?: number;
  // The favors each team holds (ADR 0022), absent while a team holds
  // none. The enemy's too, like the Boon: a permanent +5 percent armor is
  // a fact a player must see to respect.
  favors?: FavorStacks;
  enemyFavors?: FavorStacks;
  // What the own champion's prediction walks on (src/net/self_predict.ts,
  // ADR 0028): the speed the champion walks at once no root holds it, its
  // attack range, the path it still has to walk as x, z pairs (absent
  // when none), the unit it is set on attacking (absent when none), and
  // whether a dash carries it. ack is the number of the last order of
  // this connection the server applied (0 before any) and ackAt the match
  // time it applied it.
  ms: number;
  rg: number;
  path?: number[];
  tgt?: number;
  dash?: 1;
  // Remaining flight time in milliseconds, private to the moving seat.
  dashMs?: number;
  ack: number;
  ackAt: number;
}

export type SnapEvent =
  | CombatNote
  // In a battle royale a champion's death carries the names the kill feed
  // shows, the victim's and the killer's when a champion landed it, and
  // which of them a bot holds: the feed names champions the recipient has
  // never seen.
  | {
      e: 'death';
      unitId: number;
      killerId: number;
      n?: string;
      kn?: string;
      vb?: 1;
      kb?: 1;
    }
  | { e: 'gold'; amount: number }
  // The ability key rides along so clients can pick per-spell cast visuals
  // and sounds; sigil casts relay without one.
  | { e: 'cast'; unitId: number; k?: AbilityKey; recast?: true }
  // Personal: damage THIS client dealt to another unit, for its own
  // floating combat numbers only.
  | ({ e: 'dmg' } & HitNote)
  | { e: 'crescent'; team: TeamId; targetId: number; x: number; z: number }
  // A visible unit fired an auto-attack; drives swing animations.
  | { e: 'atk'; unitId: number; targetId: number; voidmaulAttack?: VoidmaulAttackKind }
  // A visible tower takes aim at a champion (CONTEXT.md: Tower aim).
  | { e: 'aim'; unitId: number; targetId: number }
  // Resolved ground contact, including its committed position and area.
  | ({ e: 'voidmaul_slam' } & Omit<VoidmaulSlamEvent, 'type'>)
  // A visible unit's strike landed nothing: it fumbled (CONTEXT.md:
  // Fumble). Told to whoever sees the striker or the target.
  | { e: 'miss'; unitId: number; targetId: number }
  // Two units traded places (CONTEXT.md: Trade places), for the thread of
  // light between the two spots. Told to whoever sees either of them.
  | { e: 'swap'; unitId: number; otherId: number }
  | { e: 'victory'; team: TeamId }
  | RoyaleSnapEvent;

// The battle royale's events on the wire, named as the sim names them
// (src/sim/royale/types.ts RoyaleEvent, server/royale_snapshot.ts): a landing, a piece of loot, a
// cache opened and a launch pad taken, when the recipient's champion did
// it or the recipient sees who did; and to everyone, the Dusk's phase, a
// champion out for good with its place (One life), the score leader
// (Respawn), and the end. Names ride along for the kill feed. Then, to
// everyone: a Seedfall called and landed, a Rising called, the Wrath
// passed, a mark shown, a run snuffed out, a Reprieve, the Dusk hastening
// and the Last light's steps; a Pad slam only to who sees the slammer.
export type RoyaleSnapEvent =
  | { e: 'royale_land'; unitId: number }
  | { e: 'royale_loot'; unitId: number; itemId: string; source: 'cache' | 'camp' | 'takedown' }
  | { e: 'royale_cache'; unitId: number; cacheId: number }
  | { e: 'royale_pad'; unitId: number; padId: number }
  | { e: 'royale_dusk'; phase: number }
  | {
      e: 'royale_out';
      unitId: number;
      killerId: number;
      place: number;
      n: string;
      kn: string | null;
      vb?: 1;
      kb?: 1;
    }
  | { e: 'royale_leader'; unitId: number; n: string; b?: 1 }
  | { e: 'royale_end'; winnerId: number | null; n: string | null; b?: 1 }
  | { e: 'royale_seedfall'; id: number; at: WirePoint; landsAt: number }
  | { e: 'royale_seedfall_land'; id: number; at: WirePoint }
  | { e: 'royale_rising'; kind: RisingKind; at: WirePoint; risesAt: number }
  | { e: 'royale_wrath_passed'; from: number; to: number | null; n: string | null; b?: 1 }
  | { e: 'royale_mark'; unitId: number; kind: MarkKind; n: string; b?: 1 }
  | {
      e: 'royale_snuffed';
      unitId: number;
      killerId: number;
      streak: number;
      n: string;
      kn: string | null;
      vb?: 1;
      kb?: 1;
    }
  | { e: 'royale_reprieve'; unitId: number; backAt: number }
  | { e: 'royale_dusk_hastens'; by: number; alive: number }
  | { e: 'royale_last_light'; step: LastLightStep }
  | { e: 'royale_fevertide'; step: FevertideStep; endsAt: number }
  | { e: 'royale_pad_slam'; unitId: number; at: WirePoint; hit: number[] };

// A scoreboard line as the wire carries it: the sim's, the seat's player
// filled in by the server. Battle royale marks bots with b. Classic
// marks connected players controlling a champion by hand with h.
// Neither mark is inferred from a name or from the other being absent.
export type WireScoreRow = ScoreRow & { b?: 1; h?: 1 };

export interface SelectPlayer {
  name: string;
  team: TeamId;
}

// One seat of the recipient's own team at champion select (ADR 0026): its
// index in select_start's players (names are not unique: two Guests can
// share one), the lane it claimed, and whether it locked in.
export interface SelectClaim {
  seat: number;
  lane: LanePreference | null;
  locked: boolean;
}

// One person of a private lobby (ADR 0036). Names are not unique (two
// Guests can share one), so the row carries what a name cannot: n, the
// member's number in this lobby (stable for the lobby's life, never an
// account id, what the host's Remove names); host, who hosts; you, the
// recipient's own row; back, coming back from the lobby's last match and
// not here yet; away, a connection that dropped, held for a short grace
// (a reload, a phone that slept); playing, seated in the lobby's running
// queue, select or match, shown to whoever waits in the lobby for the next
// one.
export interface LobbyPlayer {
  n: number;
  name: string;
  team: TeamId;
  host?: true;
  you?: true;
  back?: true;
  away?: true;
  playing?: true;
}

// The recipient's already banked points in this Solo Respawn seat and
// the ladder total from its latest award. A rejoin never awards them again.
export interface ResumedPoints {
  earned: number;
  total: number;
}

// Why a seat earned points (server/points.ts, ADR 0027): a minion or camp
// last hit, a champion kill or an assist, a tower the team took, a ring
// creature or the Warden, an Ascendant, the win, or a loss played through.
// The battle royale adds (server/royale_points.ts, ADR 0031): a cache
// opened, and the end, One life's last standing, top five and top ten,
// Respawn's best score. A Thornfray adds its end (server/thornfray_points.ts,
// ADR 0035): its first, and its second and third.
export type PointsReason =
  | 'last_hit'
  | 'kill'
  | 'assist'
  | 'tower'
  | 'creature'
  | 'ascendant'
  | 'victory'
  | 'finish'
  | 'cache'
  | 'last_standing'
  | 'top_five'
  | 'top_ten'
  | 'best_score'
  | 'thornfray_first'
  | 'thornfray_top_three';

export type ServerMsg =
  | SoloRoom
  | { t: 'solo_again'; ticket: number; state: 'waiting' | 'asked' | 'launch' | 'closed' }
  // The account this socket belongs to, so the client can show who it is
  // logged in as without a second round trip.
  | { t: 'welcome'; clientId: number; name: string }
  | {
      t: 'queue_status';
      count: number;
      needed: number;
      // Seconds until the queue starts with bots by itself (counted from its
      // oldest group's arrival, server/matchmaker.ts QUEUE_START_MS), null
      // with nobody queued; `ready` is whether THIS client pressed Start.
      startsIn: number | null;
      ready: boolean;
    }
  // team is the recipient's own side; players carry everyone's. phase:
  // the lobby's members are in its queue, select or match, and the
  // recipient waits for the next one (ADR 0036). seat: the recipient's own
  // seat in that select or match is held for them, and hello takes it
  // back. notice: a refusal that leaves the lobby standing (Start at a full
  // server, a party with a member still locked out), shown on the lobby
  // screen; 'error' stays for a lobby that is gone, full or expired, which
  // ends the session.
  | {
      t: 'lobby';
      code: string;
      host: boolean;
      team: TeamId;
      players: LobbyPlayer[];
      phase?: 'queue' | 'select' | 'match';
      seat?: true;
      notice?: string;
    }
  // forge marks a Forge-queue select, so the client also offers the
  // account's own finalized forged champions. self is the recipient's own
  // index in players.
  | {
      t: 'select_start';
      team: TeamId;
      players: SelectPlayer[];
      self: number;
      deadline: number;
      forge?: boolean;
    }
  // taken and claims are the recipient's own team only, never the other
  // side's: its locked champions, and every seat's lane claim (ADR 0026).
  | { t: 'select_update'; locked: number; total: number; taken: string[]; claims: SelectClaim[] }
  // forged: the match's forged champion definitions, embedded whole
  // (ADR 0010), so every client and spectator can resolve them before the
  // first snapshot names one. Absent for roster-only matches. forgedAssets
  // rides beside it, keyed by forged id: the sealed model path (relative,
  // for the asset route), the weapon family, and the workshop's display
  // tuning, so every client renders the generated model, not the figure.
  | {
      t: 'match_start';
      selfUnitId: number;
      team: TeamId;
      // This seat is the account's own bot: the client coaches it and the
      // hands-on verbs are refused (ADR 0013).
      coach?: true;
      // A bot's seat taken in a match already under way (ADR 0025).
      dropIn?: true;
      // The recipient's own Solo Respawn link, valid only while seated.
      soloKey?: string;
      joinedByLink?: true;
      // The match's team count (ADR 0030); absent for the 5v5's two.
      teams?: number;
      // It snows (CONTEXT.md: Snowfall): where the drifts lie, x and z pairs.
      snow?: number[];
      // A battle royale on the Wanderseed (ADR 0031): its variant and how
      // many seats it holds, and in Crews the crew size (ADR 0034; absent
      // in Solo). A new one on the same socket (Respawn's next match)
      // starts the mirror over. In a Thornfray (ADR 0035) every round starts
      // with one, its variant the round's, and `tf` says which game, which
      // round and who sits where, sent again on a rejoin.
      royale?: {
        v: RoyaleVariant;
        seats: number;
        c?: 3 | 5;
        tf?: FrayStart;
        // A held battle royale seat reclaimed by its owner, even without points.
        resumed?: true;
        resumedPoints?: ResumedPoints;
      };
      forged?: ForgedChampionDef[];
      forgedAssets?: Record<string, ForgedMatchAssets>;
      // The private lobby this seat came from, which lives on after the
      // match (ADR 0036): a lobby's own match, or a party it sent into the
      // Ranked queue. The end screen's first button goes back to it. Sent
      // again on a rejoin; absent for a queued seat, a drop-in, a spectator.
      lobby?: string;
      // The match banks points on the ladder (ADR 0027): the classic public
      // queue's. Absent for a private lobby's match and the Forge queue's.
      scores?: true;
    }
  | {
      t: 'snap';
      time: number;
      units: SnapUnit[];
      gone: number[];
      projectiles: SnapMobile[];
      zones: SnapMobile[];
      // Ability walls; optional so pre-wall replays still parse.
      walls?: SnapWall[];
      self: SelfSnap | null;
      events: SnapEvent[];
      winner: TeamId | null;
      // When the next Warden rises; null while one is alive.
      objAt?: number | null;
      // The live Warden's pit, an index into the map's pits (ADR 0023);
      // absent while none stands, since the next pit is told at the rise.
      objPit?: number;
      // The rings' clocks (ADR 0022); absent on a map without rings.
      rings?: SnapRing[];
      // The Snowfall's drifts lying full, a bit each in match_start's order;
      // absent in a match without snow.
      sn?: number;
      // The battle royale's state for this recipient (ADR 0031), every
      // snapshot of one; absent in the 5v5.
      royale?: SnapRoyale;
    }
  | { t: 'score'; rows: WireScoreRow[] }
  | { t: 'chat'; from: string; team: TeamId; text: string }
  | { t: 'ping'; from: string; team: TeamId; x: number; z: number }
  // A seat changing hands while the match plays (server/seat_change.ts),
  // told to everyone else in the match, spectators too, by the name the
  // match shows and nothing more; the HUD's kill feed reads it
  // (src/ui/seat_lines.ts). Never recorded in a replay.
  // A person left their seat, by the menu or a dropped connection: a house
  // bot plays it on, or with own the seat's own bot (a coach's) that was
  // playing already; own is additive, absent on a house bot.
  | { t: 'player_left'; name: string; team: TeamId; own?: 1 }
  // A person whose connection dropped took their seat back.
  | { t: 'player_back'; name: string; team: TeamId }
  // The round-trip probe (server/seat_report.ts): the client echoes it at
  // once, and the time to the echo is the round trip the player lives.
  // x: one sent between the regular ones (server/snap_pace.ts), echoed
  // with nothing of the page's own, which the next regular one tells whole.
  | { t: 'probe'; n: number; x?: true }
  // Someone took a bot's seat mid-match (ADR 0025); sent to everyone else.
  | { t: 'player_joined'; name: string; team: TeamId }
  // Sent once to each human player when the finished match is recorded:
  // this player's rating movement (zero and rated:false when unrated).
  // queue 'forge' means the numbers are the Forge queue's own rating
  // (ADR 0011), not the classic ladder's.
  // way 'bot' means the numbers are the account's bot rating, live.
  | {
      t: 'match_result';
      rated: boolean;
      delta: number;
      rating: number;
      queue?: 'forge';
      way?: 'bot';
    }
  // Points this player's seat just banked on the ladder (ADR 0027), sent
  // to that player alone: what landed, the ladder total it makes, and why.
  | { t: 'points'; delta: number; total: number; reason: PointsReason; soloCrest?: SoloCrestAward }
  // A battle royale's end for this person, or their elimination (One life).
  | RoyaleResult
  // A Thornfray's gathering, to the people in it, and its end, to each
  // person still in it (ADR 0035). A round's end sends no royale_result.
  | FrayGather
  | FrayResult
  | { t: 'match_end' }
  // A 5v5 seat silent long enough to be nearly swept as AFK (server/afk.ts):
  // any order within s seconds keeps it; sent to that player alone, once a
  // silence.
  | { t: 'afk_warn'; s: number }
  | { t: 'error'; message: string };

// The first steps a newcomer is led through, in the order they are tried
// (src/ui/first_steps.ts, CONTEXT.md: First steps). Here because the
// server reads them off the wire for the seat report.
export const STEP_IDS = [
  'learn',
  'low_health',
  'spell',
  'last_hit',
  'recall',
  'tower',
  'level_up',
  'go_shop',
  'gold',
  'goal',
] as const;
export type StepId = (typeof STEP_IDS)[number];
// The battle royale's own first steps (src/ui/royale_steps.ts), told on
// the same wire: its seats reported none while they were left off it.
export const ROYALE_STEP_IDS = [
  'br_fight',
  'br_cache',
  'br_dusk',
  'br_takedown',
  'br_pad',
  'br_ult',
  'br_low',
] as const;
export type RoyaleStepId = (typeof ROYALE_STEP_IDS)[number];
export type WireStepId = StepId | RoyaleStepId;

// A step's id off the wire: a known step of either guide, or 'off' for the
// guide hidden; anything else is nothing.
export function stepOnWire(id: unknown): WireStepId | 'off' | null {
  if (id === 'off') return 'off';
  if (typeof id !== 'string') return null;
  if ((STEP_IDS as readonly string[]).includes(id)) return id as StepId;
  if ((ROYALE_STEP_IDS as readonly string[]).includes(id)) return id as RoyaleStepId;
  return null;
}

// Loose structural parse; each handler validates its own fields before use.
export function parseClientMsg(raw: string): ClientMsg | null {
  try {
    const m: unknown = JSON.parse(raw);
    if (typeof m === 'object' && m !== null && typeof (m as { t?: unknown }).t === 'string') {
      return m as ClientMsg;
    }
  } catch {
    // fall through
  }
  return null;
}

// The select's own messages: they mean something before the match only,
// so one that arrives late (a click racing match_start) is never a match
// command, neither recorded on the replay nor counted as play.
export function isSelectMsg(msg: { t: string }): boolean {
  return msg.t === 'pick' || msg.t === 'lane';
}

export function isFiniteVec(x: unknown, z: unknown): boolean {
  return typeof x === 'number' && Number.isFinite(x) && typeof z === 'number' && Number.isFinite(z);
}

// A ground point off the wire: x and z, and y beside them when the client
// sent one (a point on the planet's sphere, ADR 0029); null when any
// coordinate given is not a finite number.
export function wirePoint(x: unknown, z: unknown, y?: unknown): Vec2 | null {
  if (!isFiniteVec(x, z)) return null;
  const px = x as number;
  const pz = z as number;
  if (y === undefined) return { x: px, z: pz };
  if (typeof y !== 'number' || !Number.isFinite(y)) return null;
  return { x: px, y, z: pz };
}
