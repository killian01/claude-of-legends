// The battle royale bot's decision, one per slot (ADR 0031): a Policy's
// body, deterministic over (observation, rng) and blind past what its own
// sight shows. In order: an open Graft offer's card (graft_pick.ts); the
// drop's pick, and a dead Respawn seat's pick of where to come back; out
// of the dark; a held Respawn Seedfall opening
// kept; the dodge; an ambush waiting in a bush; Respawn's Seedfall errand
// past a fight the bot did not strike in; the fight when an enemy in
// sight is noticed (a losing bot backs
// off only toward an exit, else answers; the swing never thrown away; a
// kite between strikes; a low enemy finished; a leaving one chased while
// it can be caught; never a chase into the Dusk); holding still while a
// cache opens; ahead of the Dusk's next cap; a winning bot after its
// target into the bush; in Crews back to the crew's anchor once too far
// from it; a big body in reach it takes on; the calls (a
// gentle bot's care near a mark, a Seedfall, a Clamor, a Rising, its
// Burr's carrier, the hunt of a mark); the nearest cache; a camp when
// nothing better is near; a cache or a Seedfall further off, a wander
// only with none near. Its skill (content/bots/royale_skills.ts), sharpened
// by its score and the Dusk, slows its eye, scatters its aim and sets its
// nerve. In a Thornfray's bout (ObsRoyale.bout) the same brain reads the
// kind's numbers in place of the fifty seat tunings (BoutBots,
// content/bots/bout_skills.ts: the calm nerve, the pace, the cornered
// light, the Dusk margin), picks no landing, never runs Respawn's Seedfall
// errand, and asks the kind's own errand (bout_calls.ts) only after the
// fight block, where the calls are asked; before it only what the kind asks
// first (bout_calls.ts boutStep). In a round with sides
// the fight block takes the enemies near the bot alone, and the errand goes
// with the side (side_calls.ts).

import {
  HUNT_NERVE,
  SIDE_EYE_M,
  STATURE_CARE,
  STATURE_NERVE,
} from '../../content/bots/bout_skills';
import {
  CALL_HP,
  CALM_NERVE,
  CREATURE_HP,
  ERRAND_NEAR_M,
  ONE_LIFE_PACE,
  PACE_NERVE_MAX,
  PACE_NERVE_MIN,
  PACE_NERVE_PER_SEAT,
  ROYALE_SKILLS,
  type RoyaleSkill,
  sharpenedSkill,
} from '../../content/bots/royale_skills';
import type { BoutBots } from '../../content/bouts/types';
import { dirTo, dist, dot, norm, scale, sub, turnLeft, type Vec3 } from '../../geo';
import { gateBack, gatedOff } from '../../playbook/gate_play';
import {
  fumbled,
  KITE_DANGER_FRAC,
  KITE_STEP,
  POD_WARY_M,
  RANGED_MIN_RANGE,
} from '../../playbook/micro';
import { clearPackCast, deadInReach, packEdge, packStand } from '../../playbook/pack_play';
import { raiseStillward } from '../../playbook/stillward';
import type { Action, Observation, ObsRoyale, ObsUnit } from '../../policy';
import type { Rng } from '../../rng';
import { depthInside, insideCap } from '../dusk';
import { along, type RoyaleLayout } from '../layout';
import { faceArrival } from './arrival';
import { holdsEdge, quakePad, quakeToward } from './boughs';
import { boutCall, boutStep } from './bout_calls';
import {
  ambushBush,
  ambushCall,
  type RoyaleCall,
  risingCall,
  risingReachable,
  royaleCall,
  seedfallErrand,
  takesBody,
} from './calls';
import { pickDropPoint } from './drop_pick';
import {
  awayPoint,
  burrMargin,
  COMMIT_M,
  chaseReach,
  escapeCast,
  exitFrom,
  fightSigil,
  isGraced,
  NO_EXIT_MARGIN,
  pickCast,
  pickTarget,
  royaleOdds,
} from './fight';
import { graftPick } from './graft_pick';
import { buildSense, p3, type Sense } from './sense';
import {
  approachSeedfall,
  beatDusk,
  CACHE_NEAR_M,
  holdStill,
  leaveDark,
  lootCache,
  moveTo,
  pickCache,
  pickCampSpot,
  roam,
  seedfallCache,
  walkVia,
} from './travel';

const NOOP: Action = { kind: 'noop' };
// Health share a target must be under for the bot to finish it whatever
// the odds say.
export const FINISH_HP = 0.25;
// An enemy this close counts as on top of the bot when it backs off.
export const DANGER_M = 11;
// Once the light is this small, every bot's nerve rises by this much.
export const LAST_LIGHT_M = 20;
export const LAST_LIGHT_NERVE = 0.15;
// A far stronger enemy this close is run from before it strikes: a fed
// champion otherwise walked through a crowd that waited its turn (one took
// thirty takedowns in under three minutes). The odds against it alone.
export const FLEE_ODDS = 0.3;
export const FLEE_M = 10;
// How far under its nerve the odds may be for a struck bot to hit back
// rather than back off.
export const ANSWER_MARGIN = 0.1;
// The odds under which a hurt bot backs off: only from a fight it is
// losing. Backing off from every enemy in reach, two hurt bots that met
// circled one another without a blow (a playtest, 2026-10-03). It backs
// off only toward an exit (fight.ts exitFrom); with none it answers at
// odds down to NO_EXIT_MARGIN under its nerve: One life's early trades,
// where the loser turned its back at 60% and the winner let it go, left
// the duels unended and the losers walked down from behind.
export const LOSING_ODDS = 0.5;
// How long a winning bot follows its target out of sight: to the point it
// was last seen while that sighting is fresher than this.
export const FOLLOW_S = 4;
// An enemy this close is fought on odds this much under the bot's nerve:
// two champions face to face do not walk past each other.
export const CLOSE_M = 6;
export const CLOSE_MARGIN = 0.08;
// An ambush waits this close to its bush's heart.
export const AMBUSH_HOLD_M = 0.8;
// A camp body this close is worth hitting.
export const CAMP_FIGHT_M = 14;
// A bot that passes on a fight gives an enemy this close room, a step of
// ROOM_STEP_M away.
export const ROOM_M = 8;
export const ROOM_STEP_M = 6;
// No camp is taken, nor walked to, with an enemy champion this close: at
// the camp the sim's idle defense turns the bot on whoever stands in
// reach, a fight nobody chose (one first blow in three, a probe,
// 2026-10-03).
export const CAMP_CLEAR_M = 12;

// Whether an enemy is the bot's own to decide on: any it sees, and in a
// round with sides one within SIDE_EYE_M, its allies' sight showing it the
// rest of the yard (side_calls.ts).
function inEye(sense: Sense): boolean {
  const e = sense.enemies[0];
  return e !== undefined && (!sense.sided || dist(sense.me, p3(e)) <= SIDE_EYE_M);
}

function enemyBeside(sense: Sense): boolean {
  const e = sense.enemies[0];
  return e !== undefined && dist(sense.me, p3(e)) <= CAMP_CLEAR_M;
}
// The bot's own health share to take a camp.
export const CAMP_HP = 0.5;

const SELF_RADIUS = 0.75;
const DODGE_STEP = 2.6;
const DODGE_ETA_S = 1.0;
const WINDUP_DANGER_RADIUS = 3.4;

function move(p: Vec3): Action {
  return { kind: 'move', x: p.x, y: p.y, z: p.z };
}

// Use the same visible tell and reaction roll as a sidestep. Guard when
// there is no longer time to walk clear, saving enough mana for a jab.
function guard(sense: Sense, seconds: number, clearance: number): Action | null {
  const { s, def, me } = sense;
  if (s.championId !== 'dain' || !s.abilityReady.W || !def) return null;
  const { Q, W } = def.abilities;
  if (W.spec.kind !== 'self_or_ally' || s.mana < W.manaCost + Q.manaCost) return null;
  if (seconds < 0 || seconds >= 1 || seconds * sense.speed >= clearance) return null;
  return { kind: 'cast', key: 'W', x: me.x, y: me.y, z: me.z };
}

// A summoned pack with no champion to answer first (pack_play.ts): an area
// spell onto it, or a step back to its edge.
function facePack(sense: Sense): Action | null {
  const { s, obs } = sense;
  if (s.attackSwingUntil != null && s.attackSwingUntil > obs.time) return null;
  const c = clearPackCast(sense.me, s, obs.units);
  if (c) {
    const at = c.aim as Vec3;
    return { kind: 'cast', key: c.key, x: at.x, y: at.y, z: at.z };
  }
  const edge = packEdge(sense.me, s, obs.units, obs.time) as Vec3 | null;
  if (edge && depthInside(sense.now, edge) > 2) return move(edge);
  // Struck with no champion to answer: its own attack on the dead.
  const busy = sense.enemies.some((e) => dist(sense.me, p3(e)) <= sense.attackRange + 2);
  const dead = sense.struck && !busy ? deadInReach(sense.me, s, obs.units) : null;
  return dead ? { kind: 'attack', targetId: dead.id } : null;
}

// The sidestep: a bolt on course, a hostile zone underfoot, a telegraph
// landing here. The skill decides whether the bot reacts at all.
export function dodge(sense: Sense, rng: Rng): Action | null {
  const R = sense.layout.radius;
  const me = sense.me;
  for (const p of sense.obs.projectiles ?? []) {
    if (p.friendly || p.homing) continue;
    const pos = { x: p.x, y: p.y ?? 0, z: p.z };
    const dir = { x: p.dirX, y: p.dirY ?? 0, z: p.dirZ };
    const rel = sub(me, pos) as Vec3;
    const ahead = dot(rel, dir);
    if (ahead < 0 || ahead / Math.max(1, p.speed) > DODGE_ETA_S) continue;
    const lat = sub(rel, scale(dir, ahead)) as Vec3;
    const lateral = norm(lat);
    if (lateral > p.radius + SELF_RADIUS + 0.5) continue;
    if (rng.next() >= sense.skill.dodge) return null;
    const block = guard(sense, ahead / Math.max(1, p.speed), p.radius + SELF_RADIUS - lateral);
    if (block) return block;
    const side = lateral > 1e-3 ? (scale(lat, 1 / lateral) as Vec3) : (turnLeft(dir, me) as Vec3);
    return move(along(me, side, DODGE_STEP, R));
  }
  for (const zn of sense.obs.zones ?? []) {
    if (zn.friendly) continue;
    const at = p3(zn);
    const d = dist(me, at);
    if (zn.trap && d <= zn.radius + SELF_RADIUS + POD_WARY_M) {
      // A seen pod ahead: a step across the way to it, rounding its rim
      // (playbook/micro.ts dodge), no dice: a person who sees one never
      // walks onto it. On its very center, straight out.
      const toward = dirTo(me, at);
      if (!toward) return move(awayFrom(sense, at, zn.radius + SELF_RADIUS + POD_WARY_M + 0.6));
      return move(along(me, turnLeft(toward, me) as Vec3, DODGE_STEP, R));
    }
    if (d > zn.radius + SELF_RADIUS) continue;
    if (rng.next() >= sense.skill.dodge) return null;
    if (zn.detonateAt !== null) {
      const block = guard(sense, zn.detonateAt - sense.obs.time, zn.radius + SELF_RADIUS - d);
      if (block) return block;
    }
    return move(awayFrom(sense, at, zn.radius + SELF_RADIUS + 1 - d));
  }
  for (const e of sense.enemies) {
    if (!e.windup) continue;
    const at = { x: e.windup.x, y: e.windup.y ?? 0, z: e.windup.z };
    const d = dist(me, at);
    if (d > WINDUP_DANGER_RADIUS) continue;
    if (rng.next() >= sense.skill.dodge) return null;
    const block = guard(sense, e.windup.resolveAt - sense.obs.time, WINDUP_DANGER_RADIUS - d);
    if (block) return block;
    return move(awayFrom(sense, at, DODGE_STEP));
  }
  return null;
}

function awayFrom(sense: Sense, from: Vec3, len: number): Vec3 {
  const R = sense.layout.radius;
  const rel = sub(sense.me, from) as Vec3;
  const n = norm(rel);
  if (n < 1e-6) return sense.me;
  return along(sense.me, scale(rel, 1 / n) as Vec3, Math.max(0.5, len), R);
}

// In Crews (ADR 0034): a bot farther than REGROUP_M from its crew's
// anchor (ObsRoyale.anchor: a person playing in the crew, else its first
// champion standing) walks back to within REGROUP_NEAR_M of it, unless
// the anchor stands in the dark; the anchor itself, and every bot in Solo,
// never. A walk back goes on until it arrives (its destination still
// within REGROUP_KEEP_M of the anchor): stopped at the leash, a bot whose
// own goal lay past it took the two orders in turn, a step each way every
// slot, and stood at 14 m for minutes (the review's probe, Trios seed 1).
// Within the leash the bot loots, takes camps and answers calls as alone,
// and its crewmates in reach weigh in its odds (fight.ts).
export const REGROUP_M = 14;
export const REGROUP_NEAR_M = 5;
export const REGROUP_KEEP_M = 4;
export function regroup(sense: Sense): Action | null {
  const anchorId = sense.r.anchor;
  if (anchorId === undefined || anchorId === null || anchorId === sense.s.id) return null;
  const anchor = sense.allies.find((a) => a.id === anchorId);
  if (!anchor) return null;
  const at = p3(anchor);
  const d = dist(sense.me, at);
  const dest = sense.s.dest ? p3(sense.s.dest) : null;
  const walkingBack =
    dest !== null && d > REGROUP_NEAR_M + 1 && dist(dest, at) <= REGROUP_NEAR_M + REGROUP_KEEP_M;
  if (d <= REGROUP_M && !walkingBack) return null;
  if (sense.now.radius > 0 && !insideCap(sense.now, at)) return null;
  const dir = dirTo(at, sense.me);
  const near = dir ? along(at, dir as Vec3, REGROUP_NEAR_M, sense.layout.radius) : at;
  return moveTo(sense, near);
}

// A walk ending this close is all but over.
export const SETTLE_M = 2.5;
// A slot whose eye is elsewhere: the bot keeps to its order (a walk, the
// fight it is in), but one standing idle holds its fire rather than let
// the sim's idle defense start a fight it never looked at.
function unnoticed(sense: Sense): Action {
  const s = sense.s;
  if (s.holding === true || sense.struck) return NOOP;
  if (s.dest) {
    // About to arrive: hold here instead, before the walk's end leaves it
    // idle in an enemy's reach. A walk to a cache goes on.
    const end = p3(s.dest);
    if (dist(sense.me, end) > SETTLE_M) return NOOP;
    if (sense.r.caches.some((c) => dist(end, c) <= 2)) return NOOP;
    return { kind: 'stop' };
  }
  if (s.attackSwingUntil != null && s.attackSwingUntil > sense.obs.time) return NOOP;
  return { kind: 'stop' };
}

// Out of the dark with an enemy on it: the escape when there is one.
function darkEscape(sense: Sense): Action | null {
  return sense.struck && sense.enemies.length > 0 ? escapeCast(sense) : null;
}

function fight(sense: Sense, target: ObsUnit, rng: Rng): Action {
  const { s, obs } = sense;
  if (s.attackSwingUntil != null && s.attackSwingUntil > obs.time) return NOOP;
  const c = pickCast(sense, target, rng);
  if (c) return c;
  const sigil = fightSigil(sense, target);
  if (sigil) return sigil;
  // A sexton with its dead on the foe stands behind them (pack_play.ts).
  if (sense.def?.passive.pack && (s.attackReadyAt ?? 0) > obs.time) {
    const stand = packStand(sense.me, s, obs.units, target);
    if (stand && depthInside(sense.now, stand as Vec3) > 2) return move(stand as Vec3);
  }
  // Its attacks would miss (CONTEXT.md: Fumble): it gives ground until the
  // fumble passes instead of swinging at nothing.
  if (fumbled(s, obs.time)) {
    const step = awayPoint(sense, KITE_STEP);
    return depthInside(sense.now, step) > 2 ? move(step) : NOOP;
  }
  // Its shots would die on an enemy's gate: it walks at whoever stands
  // behind, and the gate itself turns it round the end (gate_line.ts).
  if (sense.attackRange >= RANGED_MIN_RANGE && gatedOff(obs, target)) return move(p3(target));
  const d = dist(sense.me, p3(target));
  if (
    sense.skill.kite &&
    sense.attackRange >= RANGED_MIN_RANGE &&
    (s.attackReadyAt ?? 0) > obs.time + 0.15 &&
    d < sense.attackRange * KITE_DANGER_FRAC
  ) {
    const step = awayPoint(sense, KITE_STEP);
    if (depthInside(sense.now, step) > 2) return move(step);
  }
  return { kind: 'attack', targetId: target.id };
}

// A camp body, or a big body (a Rising standing) the bot takes on, in
// reach: a creature-taking skill at RISING_LEVEL and CREATURE_HP, any
// skill to steal one under STEAL_BODY_HP (calls.ts takesBody).
// An enemy beside the bot keeps it off a camp, never off a big body: the
// race for its last hit is the Rising's gamble (two bots that each waited
// for the other to leave stood a minute beside a Pyrefang nobody touched,
// a probe, tranche 2).
export function neutralTarget(sense: Sense): ObsUnit | null {
  if (sense.s.hpFrac < CAMP_HP) return null;
  const beside = enemyBeside(sense);
  for (const n of sense.neutrals) {
    const d = dist(sense.me, p3(n));
    if (d > CAMP_FIGHT_M) break;
    if (n.kind === 'camp') {
      if (!beside && depthInside(sense.now, p3(n)) >= 2) return n;
      continue;
    }
    if (risingReachable(sense, p3(n)) && takesBody(sense, n.hpFrac, CREATURE_HP)) return n;
  }
  return null;
}

// A bot in the dark on a Rising's errand (calls.ts risingReachable): a big
// body it takes on in reach, or a Rising it answers; it stays out there,
// neither leaving the dark nor walking ahead of the Dusk, while it holds.
export function risingInDark(sense: Sense): boolean {
  if (sense.now.radius <= 0 || depthInside(sense.now, sense.me) >= 1) return false;
  const body = neutralTarget(sense);
  if (body && body.kind !== 'camp') return true;
  return sense.s.hpFrac >= CALL_HP && risingCall(sense) !== null;
}

function hitNeutral(sense: Sense, n: ObsUnit, rng: Rng): Action {
  const c = pickCast(sense, n, rng, true, false);
  if (c && sense.s.mana > sense.s.maxMana * 0.4) return c;
  return { kind: 'attack', targetId: n.id };
}

// The sharpening: the skill a seat plays this slot, at least its own, by
// its score and the Dusk's phase (royale_skills.ts sharpenedSkill). In a
// round with sides none: a seat plays the skill it was dealt to the end
// (royale/fill.ts sidedSeatSkills), so a lead is worth what it took.
export function effectiveSkill(skill: RoyaleSkill, r: ObsRoyale): RoyaleSkill {
  if (r.bout?.side !== undefined) return skill;
  const id = sharpenedSkill(skill.id, r.score, r.dusk.phase);
  return id === skill.id ? skill : ROYALE_SKILLS[id];
}

// The champions One life's pace (`curve`, the champions still in at each
// minute from the landing) expects still in at sim time `time`.
export function paceAlive(
  r: ObsRoyale,
  time: number,
  curve: readonly number[] = ONE_LIFE_PACE,
): number {
  const minutes = Math.max(0, (time - r.dropEndsAt) / 60);
  const i = Math.floor(minutes);
  const last = curve.length - 1;
  if (i >= last) return curve[last]!;
  const f = minutes - i;
  return curve[i]! * (1 - f) + curve[i + 1]! * f;
}

// How much more a fight's odds must show in One life for the field's
// pace: more when champions fell ahead of it, less when behind; none with
// no curve (a bout's kind with no pace).
export function paceNerve(
  r: ObsRoyale,
  time: number,
  curve: readonly number[] | null = ONE_LIFE_PACE,
): number {
  if (r.variant !== 'one_life' || curve === null || curve.length === 0) return 0;
  const ahead = paceAlive(r, time, curve) - r.alive;
  return Math.min(PACE_NERVE_MAX, Math.max(PACE_NERVE_MIN, ahead * PACE_NERVE_PER_SEAT));
}

// The pace a seat's bot holds to: the planet's fifty, or the bout's own
// (BoutBots.pace: held against eight seats the fifty's curve would ask odds
// no fight shows).
export function paceOf(sense: Sense): readonly number[] | null {
  return sense.bout ? sense.bout.pace : ONE_LIFE_PACE;
}

// The nerve One life's calm adds: CALM_NERVE on the planet, the bout's own
// (BoutBots.calm: a bout is fought from its landing, never looted first).
export function calmOf(sense: Sense): number {
  return sense.bout ? sense.bout.calm : CALM_NERVE;
}

// The light under which a bot is cornered (stops fleeing, answers every
// hit, its nerve lowered): LAST_LIGHT_M on the planet, the bout's own
// (BoutBots.cornered: under the planet's 20 m it would hold from a yard's
// second closing, half the round).
export function corneredLightOf(sense: Sense): number {
  return sense.bout ? sense.bout.cornered : LAST_LIGHT_M;
}

// The odds a fight must show for this bot to start it: its skill's, less
// in the last light, in The Hunt and with its stature (bout_skills.ts
// HUNT_NERVE, STATURE_NERVE); in One
// life, unless it was struck, more in the calm (the first minute a loot,
// not a cull) and by the field's pace.
export function nerveOf(sense: Sense, cornered: boolean): number {
  const r = sense.r;
  const base =
    sense.skill.fightOdds -
    (cornered ? LAST_LIGHT_NERVE : 0) -
    (sense.hunter !== null ? HUNT_NERVE : 0) -
    (sense.s.stature ?? 0) * STATURE_NERVE;
  if (r.variant !== 'one_life' || sense.struck) return base;
  const calm = r.dusk.phase === 0 ? calmOf(sense) : 0;
  return base + calm + paceNerve(r, sense.obs.time, paceOf(sense));
}

// Whether an ambush's cue becomes a strike: always in Respawn, and in One
// life while the field is on or behind its pace; with champions fallen
// ahead of it, only on odds within AMBUSH_MARGIN of the bot's nerve, the
// pace included. Struck on every cue, a Seedfall's cache drew the field to
// one point and emptied One life a minute after the first landing (the
// tranche 1 merge, 2026-10-04: 32 alive at 2:00, 12 at 3:00); held on the
// odds alone, the last few waited in their bushes around a cache nobody
// opened. A cue passed on holds where the ambush waits.
export const AMBUSH_MARGIN = 0.1;
export function strikesFromAmbush(sense: Sense, target: ObsUnit): boolean {
  if (sense.r.variant !== 'one_life') return true;
  if (paceNerve(sense.r, sense.obs.time, paceOf(sense)) <= 0) return true;
  return royaleOdds(sense, target) >= nerveOf(sense, false) - AMBUSH_MARGIN;
}

// Whether the bot is in a fight it struck in: its own swing in the air or
// its attack still recovering from one. What a Respawn Seedfall errand
// does not walk out of; a fight it only took hits in, it does.
export function inOwnFight(sense: Sense): boolean {
  const { s, obs } = sense;
  return (s.attackSwingUntil ?? 0) > obs.time || (s.attackReadyAt ?? 0) > obs.time;
}

// A Respawn Seedfall cache this bot is opening (its opening held,
// caches.ts openingHeld): it keeps to the reach. Struck, it hits back at
// the nearest enemy already in its attack reach and out of its Grace (an
// order the sim drops would only slow its own clock), never a step or a cast
// that would carry it out; else it holds still, its fire held. Null when
// the bot opens no such cache.
export const HELD_REACH_SLACK_M = 0.3;
export function heldOpening(sense: Sense): Action | null {
  const r = sense.r;
  const opening = r.opening;
  if (!opening || r.variant !== 'respawn') return null;
  const c = r.caches.find((k) => k.id === opening.cacheId);
  if (c?.kind !== 'seedfall') return null;
  if (sense.struck) {
    const s = sense.s;
    if (s.attackSwingUntil != null && s.attackSwingUntil > sense.obs.time) return NOOP;
    const e = sense.enemies.find((x) => !isGraced(sense, x.id));
    if (e && dist(sense.me, p3(e)) <= sense.attackRange + HELD_REACH_SLACK_M) {
      return { kind: 'attack', targetId: e.id };
    }
  }
  return holdStill(sense);
}

// Respawn's Seedfall errand, with enemies in sight: a bot that heard a
// Seedfall (calls.ts seedfallErrand) and is not in a fight it struck in
// walks on past the fight while farther than ERRAND_NEAR_M from the
// point. Null when no errand holds: the bot's own rules decide (near the
// point, the fight for the cache). Measured against two other ways (the
// report, seeds 1 to 8): finishing a low enemy in reach on the way made
// more of the takedowns steals, and facing an enemy within CLOSE_M
// shortened lives for no fewer steals. Never in a bout: there the fight
// comes first, always.
export function errandPast(sense: Sense, errand: RoyaleCall | null): Action | null {
  if (!errand || sense.bout || inOwnFight(sense)) return null;
  const sf = sense.r.seedfalls?.find((x) => x.id === errand.seedfallId);
  if (!sf || dist(sense.me, p3(sf)) <= ERRAND_NEAR_M) return null;
  return approachSeedfall(sense, sf, seedfallCache(sense, sf));
}

// The walk of a Respawn Seedfall errand: toward the point and its cache.
// Never in a bout, where the kind's own errand walks after the fight block.
export function errandWalk(sense: Sense, errand: RoyaleCall): Action | null {
  if (sense.bout) return null;
  const sf = sense.r.seedfalls?.find((x) => x.id === errand.seedfallId);
  return sf ? approachSeedfall(sense, sf, seedfallCache(sense, sf)) : null;
}

// Why a slot chose its action: what scripts/royale_report.ts counts (the
// roam share). Never read by the bot itself.
export type DecideTrace = (why: string) => void;
type Why = (why: string, a: Action) => Action;

// A losing bot: an exit when there is one; with none, it answers at odds
// down to NO_EXIT_MARGIN under its nerve, and only past that steps away.
function losing(sense: Sense, foe: ObsUnit | null, nerve: number, rng: Rng, why: Why): Action {
  const pursuer = foe ?? sense.enemies[0] ?? null;
  const exit = exitFrom(sense, pursuer);
  if (exit) return why('exit', exit);
  if (pursuer && royaleOdds(sense, pursuer) >= nerve - NO_EXIT_MARGIN) {
    return why('answer', fight(sense, pursuer, rng));
  }
  return why('back-off', moveTo(sense, awayPoint(sense, 6)));
}

// A winning bot after a target that left its sight: to the point the
// target was last seen while that sighting is fresher than FOLLOW_S, in
// the light, within the chase and a commit, the target worse off than the
// bot. Null when none.
export function followLastSeen(sense: Sense): Action | null {
  let best: Vec3 | null = null;
  let bestD = sense.skill.chase + COMMIT_M;
  for (const rec of sense.obs.lastSeen ?? []) {
    if (rec.y === undefined || sense.obs.time - rec.at >= FOLLOW_S) continue;
    if (rec.hpFrac >= sense.s.hpFrac) continue;
    const at = p3(rec);
    if (sense.now.radius > 0 && !insideCap(sense.now, at)) continue;
    const d = dist(sense.me, at);
    if (d > bestD) continue;
    best = at;
    bestD = d;
  }
  return best ? moveTo(sense, best) : null;
}

// A dead Respawn seat is asked once where it comes back (the 'drop' while
// dead, royale/return_pick.ts, the pick a person makes on the globe), and
// the house brain picks nothing: it comes back beside a cache or at the
// edge of the light (mode.ts respawnPoint), where a person who taps nothing
// comes back. Measured over seeds 1 to 24
// (scripts/royale_report.mjs, the drop-ins at 60, 180, 300 and 420 s), a
// pick beside a Seedfall landing within 20 s of the return took the
// stand-in's median life from 17.9 s to 15.0 s and the steals from 37 to
// 45 percent, and one across the light from the fall to 13.7 s: the picks
// crowd the returns into the fights. With none, 18.3 s and 41 percent.
// `bout` is the bout's kind's numbers (BoutBots), read only while the
// observation shows a bout (BOUT_BOTS when none is given).
// The calls a Quakestep holder lands on: where a fight is, never a bush it
// waits in nor a place it keeps clear of.
const QUAKE_CALLS: ReadonlySet<string> = new Set([
  'seedfall',
  'clamor',
  'fevertide',
  'rising',
  'burr',
  'mark',
]);

export function decide(
  obs: Observation,
  rng: Rng,
  layout: RoyaleLayout,
  seatSkill: RoyaleSkill,
  trace?: DecideTrace,
  bout: BoutBots | null = null,
): Action {
  const why: Why = (w, a) => {
    trace?.(w);
    return a;
  };
  const r = obs.royale;
  if (!r) return NOOP;
  // Keep the opening choice for anyone taking over this seat before
  // landing. The bot takes it on its first decision in play.
  const wait = r.stage === 'drop' && r.variant === 'respawn' && r.anchor === undefined && !r.bout;
  const graft = wait ? null : graftPick(obs);
  if (graft) return why('graft', graft);
  if (r.stage === 'drop') {
    // In a bout nobody picks.
    if (r.drop || r.bout) return NOOP;
    const p = pickDropPoint(layout, rng);
    return { kind: 'drop', x: p.x, y: p.y, z: p.z };
  }
  if (obs.self.dead) return NOOP;
  if (r.stage !== 'play' || r.flying) return NOOP;
  const skill = effectiveSkill(seatSkill, r);
  const sense = buildSense(obs, r, layout, skill, bout);

  // Once the last light is out there is nowhere to go: no way out of the
  // dark, every fight is the last one.
  const lightsOut = sense.now.radius <= 0;
  // A Rising's errand may stand a little way into the dark while it burns
  // mildly (risingInDark); otherwise out of it at once.
  // A Dusksap holder on its fight at the edge alike (boughs.ts holdsEdge).
  const errandInDark = !lightsOut && (risingInDark(sense) || holdsEdge(sense));
  const dark = lightsOut || errandInDark ? null : leaveDark(sense);
  if (dark) return why('dark', darkEscape(sense) ?? dark);

  // A held opening keeps to its reach: no sidestep out of it.
  const held = heldOpening(sense);
  if (held) return why('opening-held', held);
  // Respawn's Seedfall errand, never in a bout.
  const errand = sense.bout ? null : seedfallErrand(sense);

  // A swing in the air is never thrown away but to run (the house bots'
  // orb walk, playbook/behaviors.ts): a sidestep or a kite step mid-swing
  // canceled one strike in five, and two bots circled each other without
  // a blow (a playtest, 2026-10-03).
  // The dome against a shot on its way, as often as the skill sees one
  // coming (its dodge). No dice are thrown without the sigil ready.
  const dome = raiseStillward(obs);
  if (dome && rng.next() < skill.dodge) return why('stillward', dome);
  const swing = sense.s.attackSwingUntil;
  const sidestep = swing != null && swing > obs.time ? null : dodge(sense, rng);
  if (sidestep) return why('dodge', sidestep);

  const pack = facePack(sense);
  if (pack) return why('pack', pack);

  // A gate nobody is near anymore goes back in hand before it walks on.
  const back = gateBack(sense.me, sense.s, obs.units);
  if (back) return why('gate', { kind: 'cast', key: back.key, ...p3(back.aim as Vec3) });

  // What the bout's kind asks first (bout_calls.ts boutStep).
  const first = boutStep(sense, rng);
  if (first) return why(first.why, first.action);

  if (inEye(sense)) {
    // Keep an isolated opponent in sight while their long Grace lasts.
    // An errand, a fresh threat or the Dusk still takes precedence.
    const watch = errand ? null : faceArrival(sense);
    if (watch) return why('watch-arrival', watch);
    // An ambush waits in its bush with the champion it waits on in sight,
    // and strikes on its cue; a hit taken ends the wait.
    const ambush = sense.s.hpFrac >= CALL_HP && !sense.struck ? ambushCall(sense) : null;
    if (ambush?.strike) {
      if (strikesFromAmbush(sense, ambush.strike)) {
        return why('ambush-strike', fight(sense, ambush.strike, rng));
      }
      // The cue passed on: the bot keeps to its bush (or where it stands)
      // until the odds or the field's pace let it strike.
      const sf = r.seedfalls?.find((x) => x.id === ambush.seedfallId);
      const bush = sf ? ambushBush(sense, p3(sf)) : null;
      const far = bush !== null && dist(sense.me, bush) > AMBUSH_HOLD_M;
      return why('ambush-hold', far ? moveTo(sense, bush) : holdStill(sense));
    }
    if (ambush) {
      const bush = { x: ambush.x, y: ambush.y, z: ambush.z };
      const wait = dist(sense.me, bush) <= AMBUSH_HOLD_M ? holdStill(sense) : moveTo(sense, bush);
      return why('ambush-wait', wait);
    }
    // Respawn's Seedfall errand walks past a fight it did not strike in.
    const past = errandPast(sense, errand);
    if (past) return why('errand', past);
    // The skill's eye: on a slot it does not take the enemies in, the bot
    // keeps to its order, the fight it is in included. Falling through to
    // the loot instead walked bots off mid-fight, and two bots passed each
    // other by (a playtest, 2026-10-03).
    const noticed = sense.struck || rng.next() < skill.attention;
    if (!noticed) return why('unnoticed', unnoticed(sense));
    const near = sense.enemies.some((e) => dist(sense.me, p3(e)) <= DANGER_M);
    // The last light leaves nowhere to go: everyone's nerve rises, and a
    // hit is answered rather than run from.
    const cornered = lightsOut || sense.now.radius <= corneredLightOf(sense);
    const nerve = nerveOf(sense, cornered);
    const retreatHp = skill.retreatHp + (sense.s.stature ?? 0) * STATURE_CARE;
    const backOff = cornered ? retreatHp / 2 : retreatHp;
    // Every skill takes a fight its odds reach its nerve on, in either
    // variant and from the landing on: an even duel is fought, a weaker
    // enemy hunted, a low one finished, a hit answered, a leaving one
    // chased while it can be caught.
    const target = pickTarget(sense, (e) => chaseReach(sense, e));
    if (near && sense.s.hpFrac < backOff && royaleOdds(sense) < LOSING_ODDS) {
      return losing(sense, target, nerve, rng, why);
    }
    if (!cornered) {
      const close = sense.enemies[0];
      if (close && dist(sense.me, p3(close)) <= FLEE_M && royaleOdds(sense, close, 0) < FLEE_ODDS) {
        return losing(sense, close, nerve, rng, why);
      }
    }
    // A Quakestep holder with no fight of its own rides a pad onto one
    // (boughs.ts quakePad).
    const busy = target !== null || near || sense.struck || sense.s.hpFrac < CALL_HP;
    const quake = busy ? null : quakePad(sense, nerve);
    if (quake) return why('quake-pad', moveTo(sense, quake));
    if (target) {
      const odds = royaleOdds(sense, target);
      const finish = target.hpFrac < FINISH_HP && sense.s.hpFrac > target.hpFrac;
      const answer = sense.struck && (cornered || odds >= nerve - ANSWER_MARGIN);
      // Face to face, and the Burr's carrier (fight.ts burrMargin), on less.
      const faceToFace = dist(sense.me, p3(target)) <= CLOSE_M ? CLOSE_MARGIN : 0;
      const margin = faceToFace + burrMargin(sense, target);
      const go =
        odds >= nerve - margin ? 'fight' : finish ? 'finish' : answer ? 'struck-back' : null;
      if (go) return why(go, fight(sense, target, rng));
    }
    if (near && sense.struck && !cornered) return losing(sense, target, nerve, rng, why);
    // A fight passed on beside the Seedfall it came for: on to its cache.
    const walk = errand ? errandWalk(sense, errand) : null;
    if (walk) return why('errand', walk);
    // A fight passed on: room given rather than loot beside the enemy,
    // where the first stray blow starts it anyway.
    const close = sense.enemies[0];
    if (!cornered && close && dist(sense.me, p3(close)) <= ROOM_M) {
      return why('give-room', moveTo(sense, awayPoint(sense, ROOM_STEP_M)));
    }
  }

  if (r.opening) return why('opening', holdStill(sense));

  const ahead = errandInDark ? null : beatDusk(sense);
  if (ahead) return why('beat-dusk', ahead);

  const follow = followLastSeen(sense);
  if (follow) return why('follow', follow);

  const crew = sense.bout ? null : regroup(sense);
  if (crew) return why('regroup', crew);

  // A big body in reach comes before the calls (a Rising's call walks the
  // bot here), a camp after the near caches.
  const neutral = neutralTarget(sense);
  if (neutral && neutral.kind !== 'camp')
    return why('rising-fight', hitNeutral(sense, neutral, rng));

  // A bout's own errand, where the calls are asked: after the whole fight
  // block, so it never walks a bot past a fight.
  const boutErrand = boutCall(sense);
  if (boutErrand) return why(boutErrand.why, boutErrand.action);

  const call = royaleCall(sense, nerveOf(sense, false)) ?? errand;
  if (call) {
    // A Quakestep holder lands on its call (boughs.ts quakeToward).
    const quakeTo = QUAKE_CALLS.has(call.kind)
      ? quakeToward(sense, { x: call.x, y: call.y, z: call.z })
      : null;
    if (quakeTo) return why('quake-pad', moveTo(sense, quakeTo));
    const id = call.seedfallId;
    const sf = id !== undefined ? r.seedfalls?.find((x) => x.id === id) : undefined;
    if (call.kind === 'seedfall' && sf) {
      return why('seedfall', approachSeedfall(sense, sf, seedfallCache(sense, sf)));
    }
    return why(call.kind, walkVia(sense, { x: call.x, y: call.y, z: call.z }));
  }

  const cache = pickCache(sense, CACHE_NEAR_M);
  if (cache) return why('cache-near', lootCache(sense, cache));

  if (neutral) return why('neutral', hitNeutral(sense, neutral, rng));

  const camp = enemyBeside(sense) ? null : pickCampSpot(sense);
  if (camp && sense.s.hpFrac >= CAMP_HP) return why('camp', moveTo(sense, camp));

  const far = pickCache(sense);
  if (far) return why('cache-far', lootCache(sense, far));
  return why('roam', roam(sense));
}
