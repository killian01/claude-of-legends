// The shared unit model. Champions, minions, towers, and Sanctums are all

// units; what varies is data (stats, kind), not the entity shape.

import type { CoachOrder } from './coach';
import type { ChargeState } from './combat/charges';
import type { Status } from './combat/status';
import type { Steady } from './combat/steady';
import type { StoneArena, StoneRain } from './combat/voidmaul_stones';
import type { CampDef, CampKind } from './content/camps';
import type { ChampionDef } from './content/champions';
import type { LaneId } from './content/map';
import {
  type AspectId,
  biteGrowth,
  bodyGrowth,
  type CreatureBody,
  type CreatureDef,
  type CreatureId,
} from './content/rings';
import type { StrikepostDef, StrikepostKind } from './content/strikeposts';
import type { VoidmaulAttackKind } from './content/voidmaul_slam';
import { WARDEN_BODY, WARDEN_GOLD_BOUNTY } from './content/warden';
import type { PackSpec } from './content/wights';
import type { DashState } from './dashes';
import { type FavorStacks, NO_FAVORS } from './favors';
import { type GateLeaf, type GateState, newGateState } from './gate';
import { basis, copy } from './geo';
import { type LurkState, newLurkState } from './lurk';
import type { LanePreference } from './playbook/types';
import type { AbilityKey, TeamId, Vec2 } from './types';
import { newPackState, type PackState, type WightState } from './wights/state';

export type UnitKind =
  | 'champion'
  | 'minion'
  | 'tower'
  | 'sanctum'
  | 'warden'
  | 'camp'
  | 'creature'
  | 'post'
  // A summoned body (ADR 0038): a Siltwight or a Mourner.
  | 'wight'
  // The door a champion planted (ADR 0039).
  | 'gate';

export type MinionVariant = 'melee' | 'caster' | 'siege' | 'vanguard';

export interface UnitStats {
  ad: number;
  ap: number;
  armor: number;
  mr: number;
  attackRange: number;
  attackSpeed: number;
  hpRegen: number;
  manaRegen: number;
  // Penetration from items: pct shreds the resist first, flat subtracts.
  armorPen: number;
  mrPen: number;
  armorPenPct: number;
  mrPenPct: number;
}

export interface StructureMeta {
  lane: LaneId | 'sanctum';
  tier: 1 | 2 | 3;
}

export interface Unit {
  id: number;
  team: TeamId;
  // Neutral units (the Warden) carry a nominal team but are hostile to
  // everyone; use hostile() instead of comparing teams directly.
  neutral: boolean;
  kind: UnitKind;
  championId: string | null;
  // The resolved definition this champion was created from, roster or
  // forged: stats, passives, casting, and observations read it from here,
  // so nothing downstream consults a global table (champion resolution is
  // match-scoped, plan-forge phase 2). Data only; safe to share.
  champion: ChampionDef | null;
  pos: Vec2;
  radius: number;
  moveSpeed: number;
  hp: number;
  maxHp: number;
  mana: number;
  maxMana: number;
  stats: UnitStats;
  statuses: Status[];
  // Ready-at sim times per ability key.
  cooldowns: Partial<Record<AbilityKey, number>>;
  // The stores of the abilities cast from charges (combat/charges.ts),
  // per key, from the moment the ability is learned; empty for a champion
  // whose kit carries none.
  charges: Partial<Record<AbilityKey, ChargeState>>;
  // Ability ranks (basics start at 1, R unlocks at champion level 6) and
  // unspent skill points (one per level-up past 1).
  abilityRanks: Record<AbilityKey, number>;
  skillPoints: number;
  // Cosmetic skin index (champions; CONTEXT.md "Skin"). Never read by the
  // sim or by Policies.
  skin: number;
  // Generic per-champion passive counter (Heat, Twinshot...).
  passiveStacks: number;
  // The last sim time this unit acted: began an attack, cast an ability or
  // a sigil, or pressed a recast (every act that breaks stealth).
  actedAt: number;
  // The lurk of a champion whose passive hides it when it keeps still
  // (lurk.ts): where and since when it has kept still, and the brush it
  // hides in while hidden (-1 for hidden in the open). Null for every
  // champion whose passive declares no lurk.
  lurk: LurkState | null;
  // The pack of a champion whose passive raises one (wights/), null for
  // every other unit.
  pack: PackState | null;
  // A summoned body's summoner (ADR 0038), 0 for every unit nobody
  // summoned; then when it climbed out, whether it stands as a Mourner,
  // the unit direction it faces (null on every other unit) and the pack's
  // own state on it.
  ownerId: number;
  bornAt: number;
  mourner: boolean;
  facing: Vec2 | null;
  wight: WightState | null;
  // The gate of a champion whose passive bears one (gate.ts), and the
  // planted door's own state on the door; null on every other unit.
  gate: GateState | null;
  leaf: GateLeaf | null;
  // Last time ANY damage landed (Shieldskin-style passives).
  lastDamagedAt: number;
  // Per intruder, so one diver cannot soak the entire terrace defence.
  nextCrescentHitAt?: number;
  // Last time this unit's damage landed on anyone; with lastDamagedAt,
  // what "out of combat" means (favors.ts outOfCombat).
  lastDealtDamageAt: number;
  // The speed share a mode's rules give out of combat, on top of the
  // favor's (the battle royale's 40 percent, ADR 0031); zero everywhere
  // else, where the sum it joins is the one it always was.
  outOfCombatBonus: number;
  // The Opening march's share of speed (opening_march.ts), zero in a match
  // without one.
  marchBonus: number;
  // The Tower aim (tower_aim.ts): until when a tower holds its first shot,
  // and the last time a tower had this champion as its target.
  aimUntil: number;
  underTowerAt: number;
  // The share a mode's rules scale a champion's maximum health by (the
  // battle royale's sturdier champions, ADR 0031); 1 everywhere else,
  // where the product is the sum it always was.
  hpScale: number;
  // The share a mode's rules scale a champion's damage to champions by (the
  // battle royale's planet tuning, per champion); 1 everywhere else, where
  // x * 1 is the number it always was. The damage step (combat/damage.ts)
  // multiplies a champion's hit on a champion by it, after the passives.
  dmgScale: number;
  // What its takedowns made of it, in steps and halves of one (CONTEXT.md:
  // Stature; royale/bouts/stature.ts): 0 outside a Thornfray.
  stature: number;
  // Seen by every team wherever it stands, fog and brush alike (vision.ts):
  // the hunter of The Hunt (royale/bouts/hunter.ts), false everywhere else.
  seenByAll: boolean;
  // How hard it is to hold (combat/steady.ts): the hunter's again, null
  // everywhere else, where a hold lasts its whole time.
  steady: Steady | null;
  // The battle royale's Grafts this champion holds (CONTEXT.md: Graft;
  // content/grafts.ts), in the order taken, a Sprout once per stack; empty
  // everywhere else, where every graft hook and multiplier is skipped. The
  // clocks beside it are the Grafts' own: chainsap's attack count,
  // stoneblood's next shield, thornburst's and last_rush's next trigger,
  // and rootbound's last root per target, [target id, ready again at],
  // at most GRAFT_ROOT_MEMORY of them.
  grafts: string[];
  graftHits: number;
  graftShieldAt: number;
  graftThornAt: number;
  graftRushAt: number;
  graftRootAt: [number, number][];
  // The favors the unit's team holds (CONTEXT.md: Favor), mirrored from
  // the sim's Favors record whenever one is granted, so the stat
  // recalculation and the effect seam read the unit alone. Champions
  // only; everything else carries none.
  favors: FavorStacks;
  // A ring creature's identity and the aspect it carries (content/rings.ts);
  // null on every other unit. An Ascendant carries no aspect: its death
  // hands the Wrath.
  creatureId: CreatureId | null;
  aspect: AspectId | null;
  ascendant: boolean;
  // The kind of camp body this is (content/camps.ts), null on everything else.
  campKind: CampKind | null;
  // The kind of Strikepost this is (content/strikeposts.ts), null on
  // everything else.
  postKind: StrikepostKind | null;
  // The share of the target's max health a strike bites off on top of the
  // attack damage, true damage (content/rings.ts, CreatureBody): the
  // neutral bodies' rule; zero for everyone else.
  bitePct: number;
  // Completed Voidmaul contacts; parity chooses its next authored strike.
  // Plain unit state so a replay checkpoint preserves the sequence.
  voidmaulAttackCount: number;
  // The playbook play acting for this seat right now (bots, ADR 0013),
  // null for seats played by hand. Presentation and reports read it; no
  // sim rule ever does.
  play: string | null;
  // The owner's live coach order (ADR 0013), null when none, and for a
  // focus the last sim time its target was in sight.
  coachOrder: CoachOrder | null;
  coachOrderSeenAt: number;
  attackTargetId: number | null;
  attackReadyAt: number;
  // Attack-move destination; enemies encountered on the way are engaged.
  attackMoveTarget: Vec2 | null;
  // Stop order (S): while held, idle defense keeps its hands off; any
  // movement or attack order clears it. Freezing a wave is a verb again.
  holding: boolean;
  // A paid cast waiting out its windup; stuns cancel it.
  pendingSpell: { key: AbilityKey; aim: Vec2; resolveAt: number } | null;
  // A traveling dash in flight (kits-v2): committed, visible, wall-stopped.
  activeDash: DashState | null;
  // A recast window armed by a cast (ADR 0005): pressing the same key again
  // before `until` resolves the follow-up. v2's only recast returns the
  // caster to `origin`.
  recastArmed: { key: AbilityKey; until: number; origin: Vec2 } | null;
  // An auto-attack strike winding up: locked to its target, landing at
  // resolveAt. Moving, a stun, a dash, or losing the target cancels it and
  // refunds the attack timer (the orb-walk rule).
  pendingAttack: {
    targetId: number;
    resolveAt: number;
    start: Vec2;
    voidmaulSlam?: {
      point: Vec2;
      radius: number;
      kind?: VoidmaulAttackKind;
      paws?: [Vec2, Vec2];
    };
  } | null;
  // A ring creature's platform, set at its rise (rings.ts): where the
  // Voidmaul's stones come down (combat/voidmaul_stones.ts).
  ringHome?: StoneArena;
  // The Voidmaul's stones still in the air, slam by slam.
  stoneRains?: StoneRain[];
  // Remaining waypoints toward the current move order; empty when idle.
  path: Vec2[];
  // Progression and economy (champions).
  level: number;
  xp: number;
  gold: number;
  items: string[];
  kills: number;
  deaths: number;
  assists: number;
  // Creep score: minions last-hit by this champion.
  cs: number;
  // Kills since last death; feeds the shutdown bounty on this unit's head.
  killStreak: number;
  // Enemy champions that damaged this champion recently, newest timestamp
  // per attacker; consumed for assist credit on death.
  recentDamagers: { id: number; at: number }[];
  // Death state: champions stay in the sim while dead; everything else is
  // removed on death.
  dead: boolean;
  respawnAt: number;
  // Aggro memory: the last enemy CHAMPION that damaged this champion, for
  // tower and minion aggro switching (the core laning rules).
  lastHitByChampion: number;
  lastHitAt: number;
  // Vision and rewards.
  sightRange: number;
  goldBounty: number;
  xpBounty: number;
  // The two equipped sigils and their ready-at times (champions).
  sigils: string[];
  sigilCooldowns: number[];
  // Decision budget token bucket (ADR 0003), identical for humans and bots.
  decisionTokens: number;
  decisionRefillAt: number;
  // Structure metadata (towers only; the Sanctum core is identified by kind).
  structure: StructureMeta | null;
  // Lane minion state.
  lane: LaneId | null;
  // A bot's lane preferences (plan-bots phase 12), ahead of the home lane
  // at seating, the forest among them (ADR 0023); null for a seat that
  // states none. The brain's: attaching a playbook sets it.
  lanePrefer: LanePreference[] | null;
  // The seat's own lane preference (CONTEXT.md: Lane preference; ADR
  // 0026): a person's choice at champion select, the lane of the fill seat
  // a house bot was drawn for. Kept apart from lanePrefer so a stand-in's
  // playbook never wipes it; the brain's wins when both are set. Null when
  // the seat asked nothing.
  pickedLanes: LanePreference[] | null;
  laneProgress: number;
}

// Ground a static unit (tower, Sanctum) blocks in the NavGrid while it
// stands, slightly padded so champions keep visual separation from it.
// Blocked at spawn, unblocked at death, with this exact same value.
export function staticFootprint(u: Unit): number {
  return u.radius + 0.4;
}

// The one hostility rule: a neutral unit is hostile to every other unit,
// otherwise hostility is being on different teams.
export function hostile(a: Unit, b: Unit): boolean {
  if (a.id === b.id) return false;
  if (a.neutral || b.neutral) return true;
  return a.team !== b.team;
}

function baseUnit(id: number, team: TeamId, kind: UnitKind, pos: Vec2): Unit {
  return {
    id,
    team,
    neutral: false,
    kind,
    championId: null,
    champion: null,
    pos: copy(pos),
    radius: 0.6,
    moveSpeed: 0,
    hp: 1,
    maxHp: 1,
    mana: 0,
    maxMana: 0,
    stats: {
      ad: 0,
      ap: 0,
      armor: 0,
      mr: 0,
      attackRange: 0,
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
    // Every rank is earned: level 1 grants one point to place (the level 1
    // skill choice the genre opens with).
    abilityRanks: { Q: 0, W: 0, E: 0, R: 0 },
    skillPoints: 0,
    skin: 0,
    passiveStacks: 0,
    actedAt: -999,
    lurk: null,
    pack: null,
    ownerId: 0,
    bornAt: 0,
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
    stature: 0,
    seenByAll: false,
    steady: null,
    grafts: [],
    graftHits: 0,
    graftShieldAt: 0,
    graftThornAt: 0,
    graftRushAt: 0,
    graftRootAt: [],
    favors: NO_FAVORS,
    creatureId: null,
    aspect: null,
    ascendant: false,
    campKind: null,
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
    level: 1,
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
    sightRange: 8,
    goldBounty: 0,
    xpBounty: 0,
    sigils: [],
    sigilCooldowns: [],
    decisionTokens: 2,
    decisionRefillAt: 0,
    structure: null,
    lane: null,
    laneProgress: 0,
  };
}

export function createChampion(id: number, team: TeamId, pos: Vec2, def: ChampionDef): Unit {
  const b = def.base;
  const u = baseUnit(id, team, 'champion', pos);
  u.championId = def.id;
  u.champion = def;
  u.radius = b.radius;
  u.moveSpeed = b.moveSpeed;
  u.hp = b.hp;
  u.maxHp = b.hp;
  u.mana = b.mana;
  u.maxMana = b.mana;
  u.stats = {
    ad: b.ad,
    ap: b.ap,
    armor: b.armor,
    mr: b.mr,
    attackRange: b.attackRange,
    attackSpeed: b.attackSpeed,
    hpRegen: b.hpRegen,
    manaRegen: b.manaRegen,
    armorPen: 0,
    mrPen: 0,
    armorPenPct: 0,
    mrPenPct: 0,
  };
  u.gold = 500;
  u.skillPoints = 1;
  u.sightRange = 12;
  u.goldBounty = 300;
  u.xpBounty = 200;
  u.sigils = ['riftstep', 'mend'];
  u.sigilCooldowns = [0, 0];
  u.lurk = def.passive.lurk ? newLurkState(pos) : null;
  u.pack = def.passive.pack ? newPackState(def.passive.pack) : null;
  u.gate = def.passive.gate ? newGateState(def.passive.gate) : null;
  return u;
}

// A planted gate (ADR 0039): its bearer's team, its own health, set across
// the way it was planted.
export function createGate(
  id: number,
  bearer: Unit,
  pos: Vec2,
  leaf: GateLeaf,
  hp: number,
  time: number,
): Unit {
  const u = baseUnit(id, bearer.team, 'gate', pos);
  u.ownerId = bearer.id;
  u.bornAt = time;
  u.radius = 1;
  u.hp = hp;
  u.maxHp = hp;
  u.sightRange = 4;
  u.leaf = leaf;
  u.facing = copy(leaf.dir);
  return u;
}

// A summoned body (ADR 0038): its summoner's team, its own small stats; its
// health and strike are set by the rise (wights/rise.ts).
export function createWight(
  id: number,
  owner: Unit,
  pos: Vec2,
  spec: PackSpec,
  time: number,
): Unit {
  const u = baseUnit(id, owner.team, 'wight', pos);
  u.ownerId = owner.id;
  u.bornAt = time;
  u.radius = spec.radius;
  u.moveSpeed = spec.moveSpeed;
  u.sightRange = spec.sightRange;
  u.stats.attackRange = spec.strikeRange;
  u.stats.attackSpeed = 1 / spec.strikeEvery;
  // Staggered, so a pack does not strike as one.
  u.attackReadyAt = time + spec.riseS + (id % 8) * 0.1;
  u.goldBounty = spec.bounty;
  u.facing = owner.pack?.heading ? copy(owner.pack.heading) : basis(pos).east;
  u.wight = { fused: false, preyId: null, via: null, returnUntil: null };
  return u;
}

// `scale` grows minions with game time (review F.0: identical waves
// annihilate each other exactly and no pressure ever reaches a tower).
export function createMinion(
  id: number,
  team: TeamId,
  variant: MinionVariant,
  lane: LaneId,
  pos: Vec2,
  scale = 1,
): Unit {
  const u = baseUnit(id, team, 'minion', pos);
  u.lane = lane;
  u.laneProgress = 1;
  u.moveSpeed = 3.4;
  if (variant === 'melee') {
    u.radius = 0.5;
    u.hp = 455;
    u.stats.ad = 12;
    u.stats.attackRange = 0.5;
    u.stats.attackSpeed = 1.25;
    u.goldBounty = 21;
    u.xpBounty = 60;
  } else if (variant === 'caster') {
    u.radius = 0.4;
    u.hp = 290;
    u.stats.ad = 23;
    u.stats.attackRange = 6;
    u.stats.attackSpeed = 0.67;
    u.goldBounty = 14;
    u.xpBounty = 30;
  } else if (variant === 'siege') {
    // Siege: the wave-breaker that actually threatens towers.
    u.radius = 0.6;
    u.hp = 900;
    u.stats.ad = 45;
    u.stats.attackRange = 4;
    u.stats.attackSpeed = 0.5;
    u.goldBounty = 60;
    u.xpBounty = 90;
  } else {
    // Vanguard: the lane-escalation elite that marches once a lane's towers
    // are down. Slow, huge, and worth answering.
    u.radius = 0.85;
    u.moveSpeed = 3.0;
    u.hp = 1500;
    u.stats.ad = 65;
    u.stats.armor = 20;
    u.stats.mr = 20;
    u.stats.attackRange = 1.2;
    u.stats.attackSpeed = 0.6;
    u.goldBounty = 90;
    u.xpBounty = 130;
  }
  u.hp = Math.round(u.hp * scale);
  u.maxHp = u.hp;
  u.stats.ad = Math.round(u.stats.ad * scale);
  return u;
}

// A neutral body (content/rings.ts, CreatureBody) written at the 4:00
// mark and carried to `time` by the champions' measured growth: health by
// bodyGrowth, the flat strike by biteGrowth, the bite (a share of the
// target's health) by nothing, it scales itself. The resistances stay as
// written: grown with the health they double-counted (the first
// calibration at 12:00 found five champions slower than at 4:00).
function growBody(u: Unit, body: CreatureBody, time: number): void {
  u.radius = body.radius;
  u.moveSpeed = body.moveSpeed;
  u.hp = Math.round(body.hp * bodyGrowth(time));
  u.maxHp = u.hp;
  u.stats.ad = Math.round(body.ad * biteGrowth(time));
  u.bitePct = body.bitePct;
  u.stats.armor = body.armor;
  u.stats.mr = body.mr;
  u.stats.attackRange = body.attackRange;
  u.stats.attackSpeed = body.attackSpeed;
  u.sightRange = 8;
  u.xpBounty = body.xpBounty;
}

// A neutral body scaled at its rise (CombatCtx.neutralScale, the battle
// royale): its health and its flat strike by the shares given, the bite
// left alone (a share of the target's health already). Nothing when no
// scale is given.
export function scaleNeutral(u: Unit, scale: { hp: number; ad: number } | undefined): void {
  if (!scale) return;
  u.hp = Math.round(u.hp * scale.hp);
  u.maxHp = u.hp;
  u.stats.ad = Math.round(u.stats.ad * scale.ad);
}

// The Warden (CONTEXT.md): the neutral river monster. Nominal team 0, but
// neutral: true makes it hostile to everyone via hostile(). Its body
// (content/warden.ts) grows with the game clock, the way waves grow.
export function createWarden(id: number, pos: Vec2, time = 0): Unit {
  const u = baseUnit(id, 0, 'warden', pos);
  u.neutral = true;
  growBody(u, WARDEN_BODY, time);
  u.goldBounty = WARDEN_GOLD_BOUNTY;
  return u;
}

// A ring creature (CONTEXT.md: Pyrefang, Voidmaul): neutral like the
// Warden, hostile to everyone, sized for a duo, grown with the game clock
// (rings.ts). It carries the aspect its death hands over; the Ascendant
// (aspect null) is the bigger body and hands the Wrath instead.
export function createCreature(
  id: number,
  def: CreatureDef,
  pos: Vec2,
  aspect: AspectId | null,
  time = 0,
): Unit {
  const u = baseUnit(id, 0, 'creature', pos);
  u.neutral = true;
  u.creatureId = def.id;
  u.aspect = aspect;
  u.ascendant = aspect === null;
  growBody(u, u.ascendant ? def.ascendant.body : def.body, time);
  // No last-hit bounty: the favor and the team's gold are the prize.
  u.goldBounty = 0;
  return u;
}

// A camp body (content/camps.ts: the Spinecrest, a Brackenling, the
// Barkmaw): neutral map treasure that fights back inside a short leash
// and pays gold, xp, and for the Barkmaw a buff. Grown with the clock
// like every neutral body, so a camp cleared at twelve minutes is not a
// free round.
export function createCamp(id: number, def: CampDef, pos: Vec2, time = 0): Unit {
  const u = baseUnit(id, 0, 'camp', pos);
  u.neutral = true;
  u.campKind = def.id;
  growBody(u, def.body, time);
  u.sightRange = 6;
  u.goldBounty = def.goldBounty;
  return u;
}

// A Strikepost (content/strikeposts.ts): a neutral standing target of the
// Range. It never moves and never strikes; it pays nothing, since it never
// falls (strikeposts.ts).
export function createStrikepost(id: number, def: StrikepostDef, pos: Vec2): Unit {
  const u = baseUnit(id, 0, 'post', pos);
  u.neutral = true;
  u.postKind = def.id;
  u.radius = def.radius;
  u.hp = def.hp;
  u.maxHp = def.hp;
  u.stats.armor = def.armor;
  u.stats.mr = def.mr;
  u.sightRange = 4;
  return u;
}

// A tower's body and its reach, edge to edge: what it fires at, and what
// the renderer draws on the ground around it (src/render/tower_reach.ts).
export const TOWER_RADIUS = 1.4;
export const TOWER_ATTACK_RANGE = 9;

export function createTower(id: number, team: TeamId, pos: Vec2, structure: StructureMeta): Unit {
  const u = baseUnit(id, team, 'tower', pos);
  u.radius = TOWER_RADIUS;
  // Tuned down from 2500/40 after review F.0 measured towers as
  // mechanically unkillable (~96 s of uninterrupted champion dps).
  u.hp = 1800;
  u.maxHp = 1800;
  u.stats.ad = 170;
  u.stats.armor = 25;
  u.stats.mr = 25;
  u.stats.attackRange = TOWER_ATTACK_RANGE;
  u.stats.attackSpeed = 0.83;
  u.sightRange = 10;
  u.goldBounty = 250;
  u.xpBounty = 100;
  u.structure = structure;
  return u;
}

export function createSanctum(id: number, team: TeamId, pos: Vec2): Unit {
  const u = baseUnit(id, team, 'sanctum', pos);
  u.radius = 2.2;
  u.hp = 3000;
  u.maxHp = 3000;
  u.stats.armor = 25;
  u.stats.mr = 25;
  return u;
}
