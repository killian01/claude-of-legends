// What any bot knows about a planted gate (docs/design/vorrund.md, "Bots"),
// read from its observation alone and shared by the playbook bots and the
// battle royale's: a bolt that would die on an enemy's gate waits, and how
// the gate's bearer presses its keys, in hand and planted. Walking round
// one needs no thought: the line itself turns a body (gate_line.ts). Plane
// and sphere alike (geo.ts).

import { type AbilityDef, abilityWithGate } from '../combat/casting';
import { championDef } from '../content/champions';
import { crossesGate } from '../gate_geo';
import { delta, dirTo, dist, dot, offset } from '../geo';
import type { Observation, ObsSelf, ObsUnit } from '../policy';
import type { AbilityKey, Vec2 } from '../types';

export interface GateCast {
  key: AbilityKey;
  aim: Vec2;
}

// W: a foe that shoots from this far, no nearer foe than that, and the gate
// this far ahead; at once with this many shooters, else once this hurt.
const SHOOTER_RANGE = 4;
const PLANT_FROM_M = 3.5;
const PLANT_TO_M = 10;
const PLANT_AHEAD_M = 2;
const PLANT_BELOW = 0.8;
const HURT_FRIEND = 0.6;
const FRIEND_NEAR_M = 6;
// Lifted once nobody is this near it; called back once this far behind.
const QUIET_M = 12;
const LEFT_BEHIND_M = 16;
// R: this many in its pull, or one this hurt.
const OPEN_AT = 2;
const OPEN_HP = 0.5;
const OPEN_SHARE = 0.8;
// E in hand: not onto somebody already in arm's reach, nor this hurt.
const WALK_FROM_M = 2.5;
const WALK_HP = 0.4;
// E planted: back to the gate when this hurt, or onto a foe beside it.
const HOME_HP = 0.35;
const BESIDE_GATE_M = 2.2;
const CHARGE_FROM_M = 3.5;

const point = (u: { x: number; z: number; y?: number }): Vec2 =>
  u.y === undefined ? { x: u.x, z: u.z } : { x: u.x, y: u.y, z: u.z };

export function bearsGate(championId: string | null | undefined): boolean {
  return championId ? championDef(championId)?.passive.gate !== undefined : false;
}

export function ownGate(units: readonly ObsUnit[], selfId: number): ObsUnit | null {
  return units.find((u) => u.kind === 'gate' && u.friendly && u.ownerId === selfId) ?? null;
}

// Whether a shot from the bot to the target would stop on an enemy's gate.
export function gatedOff(obs: Observation, target: ObsUnit): boolean {
  const me = point(obs.self);
  const to = point(target);
  return obs.units.some(
    (u) =>
      u.kind === 'gate' &&
      !u.friendly &&
      u.facing !== undefined &&
      crossesGate(u, u.facing, me, to),
  );
}

const shoots = (u: ObsUnit): boolean =>
  (championDef(u.championId ?? '')?.base.attackRange ?? 0) >= SHOOTER_RANGE;

const reach = (def: AbilityDef): number =>
  def.spec.kind === 'cone' || def.spec.kind === 'dash' ? def.spec.range : def.castRange;

// The gate taken back: nobody left near it, or its bearer gone on without it.
export function gateBack(me: Vec2, s: ObsSelf, units: readonly ObsUnit[]): GateCast | null {
  if (!bearsGate(s.championId) || s.recalling || !s.abilityReady.W) return null;
  const gate = ownGate(units, s.id);
  if (!gate) return null;
  const quiet = !units.some(
    (u) => !u.friendly && u.kind === 'champion' && u.hpFrac > 0 && dist(gate, u) <= QUIET_M,
  );
  return quiet || dist(me, gate) > LEFT_BEHIND_M ? { key: 'W', aim: point(gate) } : null;
}

// How the bearer presses its keys, one at most a slot. `unsafe` names the
// ground it does not walk its door onto (an enemy tower's).
export function gateCast(
  me: Vec2,
  s: ObsSelf,
  units: readonly ObsUnit[],
  unsafe: (at: Vec2) => boolean = () => false,
): GateCast | null {
  const kit = s.championId ? championDef(s.championId) : undefined;
  if (!kit?.passive.gate || s.recalling) return null;
  const gate = ownGate(units, s.id);
  const foes = units
    .filter((u) => !u.friendly && u.kind === 'champion' && u.hpFrac > 0)
    .sort((a, b) => dist(me, a) - dist(me, b) || a.id - b.id);
  const near = foes[0];
  const d = near ? dist(me, near) : Number.POSITIVE_INFINITY;
  const key = (k: AbilityKey): AbilityDef => abilityWithGate(kit.abilities[k], gate !== null);

  const back = gateBack(me, s, units);
  if (back) return back;
  if (!near) return null;

  const open = key('R').spec;
  if (s.abilityReady.R && open.kind === 'open_gate') {
    const from = gate ? point(gate) : me;
    const pulled = foes.filter((f) => dist(from, f) <= open.reach * OPEN_SHARE);
    const first = pulled[0];
    if (first) {
      const way = delta(from, first);
      const caught = pulled.filter((f) => dot(delta(from, f), way) >= 0);
      if (caught.length >= OPEN_AT || first.hpFrac < OPEN_HP) {
        return { key: 'R', aim: point(first) };
      }
    }
  }
  if (!gate && s.abilityReady.W && d >= PLANT_FROM_M && d <= PLANT_TO_M && shoots(near)) {
    const shooters = foes.filter((f) => dist(me, f) <= PLANT_TO_M && shoots(f)).length;
    const friend = units.some(
      (u) =>
        u.friendly &&
        u.kind === 'champion' &&
        u.hpFrac < HURT_FRIEND &&
        dist(me, u) <= FRIEND_NEAR_M,
    );
    const way = dirTo(me, near);
    if (way && (shooters >= 2 || friend || s.hpFrac < PLANT_BELOW)) {
      return { key: 'W', aim: offset(me, way, PLANT_AHEAD_M) };
    }
  }
  if (s.abilityReady.Q && d <= reach(key('Q'))) return { key: 'Q', aim: point(near) };
  if (s.abilityReady.E) {
    const far = reach(key('E'));
    if (!gate) {
      if (d >= WALK_FROM_M && d <= far - 1 && s.hpFrac >= WALK_HP && !unsafe(point(near))) {
        return { key: 'E', aim: point(near) };
      }
    } else {
      const home = dist(me, gate);
      const flee = s.hpFrac < HOME_HP && home >= CHARGE_FROM_M && dist(gate, near) > home;
      const onto = home >= CHARGE_FROM_M && dist(gate, near) <= BESIDE_GATE_M;
      if (home <= far && (flee || (onto && !unsafe(point(gate)))))
        return { key: 'E', aim: point(gate) };
    }
  }
  return null;
}
