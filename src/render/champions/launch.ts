// Shots arrive with the snapshot, before the cast note and the pose.
// Reserve an estimate then hand off from the actual weapon on first draw.
import { type Object3D, Vector3 } from 'three';
import type { Projectile } from '../../sim/projectiles';
import type { Unit } from '../../sim/unit';
import { estimatedMuzzleOffset, type SpawnOffset } from '../muzzle_spawn';
import type { VfxSystem } from '../vfx/system';
import { championVisualDef } from './manifest';
import type { ChampionVisual } from './visual';

export const areaLaunches: Readonly<Record<string, string>> = {
  korrath_E: 'Earthgrip splits the ground under the target.',
  torv_R: 'Faultline runs along the ground and leaves an aftershock.',
  maera_Q: 'Tide Surge is a passing wave that heals and damages.',
  maera_E: 'Undertow is a slowing wave.',
  maera_R: 'Great Wave is a wall of water sweeping the lane.',
};

export type LaunchOffset = SpawnOffset & { source?: number };
export const MUZZLE_BLEND_MS = 130;

function releasePose(tag: string) {
  const split = tag.lastIndexOf('_');
  if (split < 0) return;
  const key = tag.slice(split + 1);
  if (key !== 'A' && key !== 'Q' && key !== 'W' && key !== 'E' && key !== 'R') return;
  const beat = championVisualDef(tag.slice(0, split))?.launches?.[key];
  if (beat) return { key, ...beat } as const;
}

export function pendingLaunch(
  src: Readonly<Unit> | undefined,
  p: Pick<Projectile, 'vfx' | 'pos'>,
): LaunchOffset | null {
  if (src?.kind !== 'champion' || !p.vfx || areaLaunches[p.vfx]) return null;
  const def = championVisualDef(src.championId);
  const muzzle =
    releasePose(p.vfx)?.estimate ?? (def?.otherHand?.tag === p.vfx ? def.otherHand : def?.muzzle);
  if (!muzzle) return null;
  const fallback = estimatedMuzzleOffset(src.pos, p.pos, muzzle);
  return { ...(fallback ?? { x: 0, y: 0, z: 0 }), source: src.id };
}

export function launchExit(
  scene: Object3D,
  visual: ChampionVisual | undefined,
  tag: string | null,
) {
  if (!visual || !tag || areaLaunches[tag]) return null;
  const pose = releasePose(tag);
  if (pose) visual.releasePose(pose.key);
  return weaponPoint(scene, visual, tag);
}

// Sampling during a charge must never advance its release.
export function weaponPoint(scene: Object3D, visual?: ChampionVisual, tag?: string) {
  const tip = new Vector3();
  return visual?.muzzleWorld(tip, tag) ? scene.worldToLocal(tip) : null;
}

export function launch(
  shot: { mesh: Object3D; tag: string | null; spawnOfs: LaunchOffset | null; bornAt: number },
  scene: Object3D,
  visual: ChampionVisual | undefined,
  x: number,
  y: number,
  z: number,
  now: number,
) {
  const offset = shot.spawnOfs;
  if (!offset) return;
  offset.source = undefined;
  shot.bornAt = now;
  const tip = launchExit(scene, visual, shot.tag);
  if (tip) {
    offset.x = tip.x - x;
    offset.y = tip.y - y;
    offset.z = tip.z - z;
  }
  // Start even the first trail segment here, clear of the loading estimate.
  shot.mesh.position.set(x + offset.x, y + offset.y, z + offset.z);
}

// A cone can draw missiles without a tracked projectile. A live beat
// runs in the effects update after the body turns and the mixer steps.
export function releaseEffect(
  fx: VfxSystem,
  scene: Object3D,
  visual: ChampionVisual | undefined,
  tag: string,
  fire: (exit: Vector3 | null) => void,
) {
  if (releasePose(tag)?.effect) fx.schedule(0, () => fire(launchExit(scene, visual, tag)), true);
  else fire(null);
}
