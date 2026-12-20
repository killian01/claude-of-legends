import { type AnimationClip, MathUtils, type Object3D, Quaternion, Vector3 } from 'three';
import { championDef } from '../../sim/content/champions';
import type { AbilityKey, Vec2 } from '../../sim/types';
import type { Unit } from '../../sim/unit';
import type { IWorld } from '../../world_api';
import { weaponPoint } from './launch';
import { championVisualDef } from './manifest';
import type { ChampionVisual } from './visual';

// A cast note carries the key alone. Recover the direction from the same
// snapshot as the wall, the new fissure or the held aim.
export function heavyCastYaw(world: IWorld, unit: Readonly<Unit>, key: AbilityKey) {
  let aim = unit.pendingSpell?.key === key ? unit.pendingSpell.aim : undefined;
  if (unit.championId === 'korrath' && key === 'W') {
    for (const wall of world.walls.values()) {
      if (wall.sourceId === unit.id && !wall.ring)
        aim = { x: (wall.a.x + wall.b.x) / 2, z: (wall.a.z + wall.b.z) / 2 };
    }
  }
  if (
    (unit.championId === 'korrath' && key === 'E') ||
    (unit.championId === 'torv' && key === 'R')
  ) {
    for (const p of world.projectiles.values()) {
      if (p.sourceId === unit.id && p.vfx === `${unit.championId}_${key}`) aim = p.pos;
    }
  }
  if (!aim) return;
  const x = aim.x - unit.pos.x,
    z = aim.z - unit.pos.z;
  if (Math.hypot(x, z) > 0.01) return Math.atan2(x, z);
}

// The lowest point of the posed head, relative to the caster at W contact.
export function wallContact(x: number, z: number, dx: number, dz: number) {
  return { x: x + 1.2 * dx - 2.28 * dz, z: z + 1.2 * dz + 2.28 * dx };
}

type VisibleUnit = Readonly<Unit> & { trail?: string };

export function traveling(unit?: VisibleUnit) {
  return !!(unit?.activeDash || unit?.trail);
}

// The mirror only knows that a vault is visible. A short one can
// already be over in the cast snapshot. Its whole step is then known.
export function vaultDuration(unit: VisibleUnit, speed: number, step?: { prev: Vec2; curr: Vec2 }) {
  if (speed <= 0) return;
  const dash = unit.activeDash;
  if (dash) return (dash.traveled + dash.remaining) / speed;
  if (!unit.trail && step)
    return Math.hypot(step.curr.x - step.prev.x, step.curr.z - step.prev.z) / speed;
}

// The authored dash begins after the telegraph. Scale the travel between
// the two keys alone, keeping the load and recovery at their native rate.
export function fitCharge(actor: ChampionVisual | undefined, tag: string, distance: number) {
  const id = tag.slice(0, -2);
  const key = championVisualDef(id)?.flight?.key;
  if (!key || tag !== `${id}_${key}`) return;
  const charge = championDef(id)?.abilities[key];
  if (charge?.spec.kind !== 'dash' || !charge.spec.speed) return;
  actor?.fitFlight(
    key,
    charge.windup ?? 0,
    Math.min(distance, charge.spec.range) / charge.spec.speed,
  );
}

// The front corner of the maul and the leading knuckle in the strike
// poses. Return a point in the same frame as the attacker's holder.
export function strikePoint(
  id: string | null | undefined,
  body: Object3D,
  visual?: ChampionVisual,
) {
  if ((id === 'ostrand' || id === 'rhoka') && body.parent) return weaponPoint(body.parent, visual);
  const point =
    id === 'korrath'
      ? new Vector3(0, 2.47, 2.55)
      : id === 'torv'
        ? new Vector3(0, 1.77, 2.52)
        : null;
  if (!point) return null;
  body.updateMatrix();
  return point.applyMatrix4(body.matrix);
}

// The left sole stamps beside the centre of the area. Keep the ring
// centred on the caster while the debris starts under the sole.
export function stompPoint(body: Object3D) {
  body.updateMatrix();
  return new Vector3(0.534, 0, -0.244).applyMatrix4(body.matrix);
}

// Torv's boots are rooted separately from the shins. Scale their stride
// with travel, keeping the leg rotations between the two planted poses.
// Write only this actor's clone. Two charges can cover different distances.
export function hornStride(source: AnimationClip) {
  const clip = source.clone();
  const fit = (fraction: number) => {
    for (const [index, track] of source.tracks.entries()) {
      if (!/^(?:Foot|LowerLeg|UpperLeg)[LR]\./.test(track.name)) continue;
      const values = track.values;
      const out = clip.tracks[index]!.values;
      const start = 6,
        end = 17;
      for (let f = start + 1; f < end; f++) {
        if (track.getValueSize() === 3) {
          for (let k = 0; k < 3; k++) {
            const offset = f * 3 + k;
            out[offset] = MathUtils.lerp(values[start * 3 + k]!, values[offset]!, fraction);
          }
        } else {
          const baseline = new Quaternion()
            .fromArray(values, 4 * start)
            .slerp(new Quaternion().fromArray(values, 4 * end), (f - start) / (end - start));
          baseline.slerp(new Quaternion().fromArray(values, 4 * f), fraction).toArray(out, 4 * f);
        }
      }
    }
  };
  return { clip, fit };
}
