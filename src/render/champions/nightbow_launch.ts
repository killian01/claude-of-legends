// The snapshot can announce an arrow before the cast note, the turn and
// the pose update. Sample once on the draw side of all three.
import { type Object3D, Vector3 } from 'three';
import type { SpawnOffset } from '../muzzle_spawn';
import type { ChampionVisual } from './visual';

export type LaunchOffset = SpawnOffset & { bowSource?: number };

export function isArrow(tag: string | null | undefined) {
  return tag === 'ashvyn_A' || tag === 'ashvyn_E';
}

export function bowExit(scene: Object3D, visual: ChampionVisual | undefined, key: 'E' | 'Q' | 'A') {
  if (!visual) return null;
  visual.looseArrow(key);
  const tip = new Vector3();
  return visual.muzzleWorld(tip) ? scene.worldToLocal(tip) : null;
}

export function launchArrow(
  shot: { tag: string | null; spawnOfs: LaunchOffset | null; bornAt: number },
  scene: Object3D,
  visual: ChampionVisual | undefined,
  x: number,
  y: number,
  z: number,
  now: number,
) {
  if (shot.spawnOfs) shot.spawnOfs.bowSource = undefined;
  shot.bornAt = now;
  const tip = bowExit(scene, visual, shot.tag === 'ashvyn_E' ? 'E' : 'A');
  if (tip) shot.spawnOfs = { x: tip.x - x, y: tip.y - y, z: tip.z - z };
}
