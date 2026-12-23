// What any bot knows about a summoned pack (docs/design/sabran.md, "How a
// bot plays it, and fights it"), read from its observation alone and shared
// by the playbook bots and the battle royale's: the two rules for fighting
// one (the sexton is worth more than its dead, an area spell goes onto a
// pack with no champion to spend it on), and how the sexton itself is
// played (where to stand, what to press). Plane and sphere alike (geo.ts).

import { type AbilityDef, specForRank } from '../combat/casting';
import type { EffectSpec } from '../combat/effects';
import { championDef } from '../content/champions';
import { cos } from '../exact';
import { dirTo, dist, dot, offset, segmentDist } from '../geo';
import type { ObsSelf, ObsUnit } from '../policy';
import type { AbilityKey, Vec2 } from '../types';

export interface PackCast {
  key: AbilityKey;
  aim: Vec2;
}

// A pack of this many is worth an area spell.
const CLEAR_AT = 3;
// The sexton's own dead around it (design: behind them, inside the leash).
const STAND_BACK_M = 7;
const STAND_SLACK_M = 2;
const ENGAGED_M = 5;
// R: this many up with a champion among them, or one this near.
const BARROW_AT = 8;
const BARROW_AMONG_M = 4;
const DIVED_M = 4;
// E: a champion this near with none of the dead between, and somewhere to
// climb out that much farther from it.
const STEP_AT_M = 5;
const STEP_BETWEEN_M = 1.2;
const STEP_GAIN_M = 3;
// W: this many of the dead near enough the mark.
const MARK_REACH_M = 7;
// Q onto a wave: this many of it standing together.
const CRACK_WAVE = 2;
const CRACK_CLUSTER_M = 3;
const LEAD_S = 0.6;
// Recall throws the dead away: not with this many standing.
export const KEEP_PACK_AT = 4;

const KEYS: readonly AbilityKey[] = ['Q', 'W', 'E'];

export function isSexton(championId: string | null | undefined): boolean {
  return championId !== null && championId !== undefined
    ? championDef(championId)?.passive.pack !== undefined
    : false;
}

export function ownDead(units: readonly ObsUnit[], selfId: number): ObsUnit[] {
  return units.filter((u) => u.friendly && u.kind === 'wight' && u.ownerId === selfId);
}

function foeDead(units: readonly ObsUnit[]): ObsUnit[] {
  return units.filter((u) => !u.friendly && u.kind === 'wight');
}

// Rule one: a sexton in reach is the target, before its dead and before
// whoever else stands there.
export function sextonInReach(
  me: Vec2,
  champions: readonly ObsUnit[],
  reach: number,
): ObsUnit | null {
  let best: ObsUnit | null = null;
  let bestD = reach;
  for (const c of champions) {
    if (!isSexton(c.championId)) continue;
    const d = dist(me, c);
    if (d <= bestD) {
      best = c;
      bestD = d;
    }
  }
  return best;
}

const damages = (effects: readonly EffectSpec[] | undefined): boolean =>
  (effects ?? []).some(
    (e) =>
      e.kind === 'damage' || e.kind === 'dot' || (e.kind === 'conditional' && damages(e.effects)),
  );

// The dead one cast of this area spell would catch aimed at `aim`; null for
// a spell that is no area over them.
function caught(me: Vec2, def: AbilityDef, rank: number, aim: Vec2, dead: ObsUnit[]) {
  const spec = specForRank(def, rank);
  if (spec.kind === 'burst') {
    if (!damages(spec.effects)) return null;
    return dead.filter((w) => dist(me, w) <= spec.radius + w.radius);
  }
  if (spec.kind === 'cone') {
    const to = dirTo(me, aim);
    if (!to || !damages(spec.onHit)) return null;
    const edge = cos(spec.halfAngle);
    return dead.filter((w) => {
      const d = dirTo(me, w);
      return d !== null && dist(me, w) <= spec.range + w.radius && dot(to, d) >= edge;
    });
  }
  if (spec.kind === 'zone') {
    if (!damages(spec.onDetonate) && !damages(spec.onTick) && !damages(spec.onEnter)) return null;
    if (dist(me, aim) > def.castRange) return null;
    return dead.filter((w) => dist(aim, w) <= spec.radius + w.radius);
  }
  if (spec.kind === 'skillshot') {
    const to = dirTo(me, aim);
    if (!to || !spec.pierce || !damages(spec.onHit)) return null;
    const end = offset(me, to, spec.range);
    return dead.filter((w) => segmentDist(w, me, end).d <= spec.radius + w.radius);
  }
  return null;
}

function reachOf(def: AbilityDef, rank: number): number {
  const spec = specForRank(def, rank);
  if (spec.kind === 'burst') return spec.radius;
  if (spec.kind === 'cone' || spec.kind === 'skillshot') return spec.range;
  if (spec.kind === 'zone') return def.castRange + spec.radius;
  return def.castRange;
}

// Rule two: an area spell onto a pack of three or more while no champion is
// in that spell's reach, Mourners first. Never the ultimate.
export function clearPackCast(me: Vec2, s: ObsSelf, units: readonly ObsUnit[]): PackCast | null {
  const def = s.championId ? championDef(s.championId) : undefined;
  const dead = foeDead(units);
  if (!def || dead.length < CLEAR_AT || s.recalling) return null;
  const champions = units.filter((u) => !u.friendly && u.kind === 'champion');
  let best: PackCast | null = null;
  let bestScore = 0;
  for (const key of KEYS) {
    if (!s.abilityReady[key]) continue;
    const ability = def.abilities[key];
    const rank = Math.max(1, s.abilityRanks[key]);
    const reach = reachOf(ability, rank);
    if (champions.some((c) => dist(me, c) <= reach + 1)) continue;
    for (const at of dead) {
      const hit = caught(me, ability, rank, at, dead);
      if (!hit || hit.length < CLEAR_AT) continue;
      const score = hit.length + hit.filter((w) => w.mourner).length * 2;
      if (score > bestScore) {
        best = { key, aim: point(at) };
        bestScore = score;
      }
    }
  }
  return best;
}

function centre(of: readonly ObsUnit[]): Vec2 {
  let x = 0;
  let y = 0;
  let z = 0;
  for (const u of of) {
    x += u.x;
    y += u.y ?? 0;
    z += u.z;
  }
  const n = of.length;
  const first = of[0];
  if (first?.y === undefined) return { x: x / n, z: z / n };
  // On the sphere the mean lies under the ground: lifted back onto it.
  const radius = Math.sqrt(first.x * first.x + first.y * first.y + first.z * first.z);
  const k = radius / Math.sqrt(x * x + y * y + z * z);
  return { x: x * k, y: y * k, z: z * k };
}

const point = (u: ObsUnit): Vec2 =>
  u.y === undefined ? { x: u.x, z: u.z } : { x: u.x, y: u.y, z: u.z };

function led(target: ObsUnit): Vec2 {
  const at: Vec2 = {
    x: target.x + (target.vx ?? 0) * LEAD_S,
    z: target.z + (target.vz ?? 0) * LEAD_S,
  };
  if (target.y !== undefined) at.y = target.y + (target.vy ?? 0) * LEAD_S;
  return at;
}

const near = (from: Vec2, list: readonly ObsUnit[], m: number): number =>
  list.filter((u) => dist(from, u) <= m).length;

// The third rule: with a great pack around it and no gap closer up, a bot
// steps back to the pack's edge rather than standing in it. Only while its
// own attack is not ready, or with no champion to use it on. Null else.
const PACK_AROUND = 8;
const PACK_AROUND_M = 3.5;
const EDGE_STEP_M = 3;

export function packEdge(
  me: Vec2,
  s: ObsSelf,
  units: readonly ObsUnit[],
  now: number,
): Vec2 | null {
  const around = foeDead(units).filter((w) => dist(me, w) <= PACK_AROUND_M);
  if (around.length < PACK_AROUND || s.recalling) return null;
  const def = s.championId ? championDef(s.championId) : undefined;
  if (!def) return null;
  const closer = (['Q', 'W', 'E', 'R'] as const).some(
    (key) => s.abilityReady[key] && def.abilities[key].spec.kind === 'dash',
  );
  if (closer) return null;
  const reach = s.attackRange ?? 5;
  const prey = units.some((u) => !u.friendly && u.kind === 'champion' && dist(me, u) <= reach);
  if (prey && (s.attackReadyAt ?? 0) <= now) return null;
  const away = dirTo(centre(around), me);
  return away ? offset(me, away, EDGE_STEP_M) : null;
}

// The nearest of the foe's dead a bot's own attack reaches as it stands,
// so a bot with nothing better in reach strikes them back.
export function deadInReach(me: Vec2, s: ObsSelf, units: readonly ObsUnit[]): ObsUnit | null {
  const reach = s.attackRange ?? 5;
  let best: ObsUnit | null = null;
  let bestD = Number.POSITIVE_INFINITY;
  for (const w of foeDead(units)) {
    const d = dist(me, w);
    if (d > reach + w.radius || d >= bestD) continue;
    best = w;
    bestD = d;
  }
  return best;
}

// How the sexton itself presses its keys, one at most a slot.
export function sextonCast(me: Vec2, s: ObsSelf, units: readonly ObsUnit[]): PackCast | null {
  if (s.recalling) return null;
  const dead = ownDead(units, s.id);
  const champions = units.filter((u) => !u.friendly && u.kind === 'champion' && u.hpFrac > 0);
  let close: ObsUnit | null = null;
  for (const c of champions) if (!close || dist(me, c) < dist(me, close)) close = c;
  const dc = close ? dist(me, close) : Number.POSITIVE_INFINITY;
  if (s.abilityReady.R) {
    const among =
      dead.length >= BARROW_AT && champions.some((c) => near(c, dead, BARROW_AMONG_M) > 0);
    if (among || dc <= DIVED_M) return { key: 'R', aim: me };
  }
  if (s.abilityReady.E && close && dc <= STEP_AT_M) {
    const between = dead.some((w) => segmentDist(w, me, close!).d <= STEP_BETWEEN_M);
    const out = dead.some((w) => dist(me, w) <= 12 && dist(w, close!) >= dc + STEP_GAIN_M);
    if (!between && out) return { key: 'E', aim: me };
  }
  if (s.abilityReady.W) {
    let mark: ObsUnit | null = null;
    let most = 1;
    for (const c of champions) {
      if (dist(me, c) > 9) continue;
      const n = near(c, dead, MARK_REACH_M);
      if (n > most) {
        mark = c;
        most = n;
      }
    }
    if (mark) return { key: 'W', aim: led(mark) };
  }
  if (s.abilityReady.Q) {
    if (close && dc <= 8) return { key: 'Q', aim: led(close) };
    const wave = units.filter((u) => !u.friendly && (u.kind === 'minion' || u.kind === 'camp'));
    for (const m of wave) {
      if (dist(me, m) <= 8 && near(m, wave, CRACK_CLUSTER_M) >= CRACK_WAVE) {
        return { key: 'Q', aim: point(m) };
      }
    }
  }
  return null;
}

// Where the sexton stands while its dead are on a foe: behind them, seen
// from the foe. Null when it is fine where it is, or no dead are at work.
export function packStand(
  me: Vec2,
  s: ObsSelf,
  units: readonly ObsUnit[],
  target: ObsUnit,
): Vec2 | null {
  const dead = ownDead(units, s.id).filter((w) => dist(w, target) <= ENGAGED_M);
  if (dead.length < CLEAR_AT) return null;
  const heart = centre(dead);
  const back = dirTo(target, heart) ?? dirTo(target, me);
  if (!back) return null;
  const spot = offset(heart, back, STAND_BACK_M);
  return dist(me, spot) > STAND_SLACK_M ? spot : null;
}
