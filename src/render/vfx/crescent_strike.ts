import * as THREE from 'three';
import type { CrescentShot } from '../../game/attack_notes';
import type { Vec2 } from '../../sim/types';
import { teamLook } from '../../ui/team_look';
import { CRESCENT_MUZZLE } from '../structure_fire';
import type { VfxSystem } from './system';

// One muzzle flash per tower. At high counts, keep the individual beams
// and impact rings and leave room for spells in the shared lightning pool.
export function crescentVolley(
  fx: VfxSystem,
  tower: Vec2,
  shots: readonly CrescentShot[],
  crowded: boolean,
  viewerTeam = 0,
): void {
  if (!shots.length) return;
  const color = teamLook(shots[0]!.team, viewerTeam) === 0 ? 0x459cff : 0xff5148;
  // The outcrop stands beyond navigation. The bolt pool adds local terrain
  // height to each end, so anchor the muzzle at its absolute model height.
  const source = new THREE.Vector3(
    tower.x,
    CRESCENT_MUZZLE - fx.groundAt(tower.x, tower.z),
    tower.z,
  );
  const target = new THREE.Vector3();
  if (!fx.reducedEffects) fx.glowFlash(source.x, source.y, source.z, 5.4, color, 0.24);
  for (const { x, z } of shots) {
    target.set(x, 1.05, z);
    fx.bolts.spawn(source, target, 0xfff1bd, 200, 0.135, 0);
    fx.rings.spawn(x, z, 1.7, color, 285, { width: 0.15, alpha: 0.84 });
    if (fx.reducedEffects || crowded) continue;
    fx.bolts.spawn(source, target, color, 260, 0.32, 0.009);
    fx.glowFlash(x, 1.05, z, 3.8, color, 0.24);
    fx.sparkBurst(x, 0.86, z, 0xffda73, 16, 6.4, { life: 0.35, size: 0.26, up: 5.2 });
    fx.lightPulse(x, z, color, 3.6 / shots.length, 230);
  }
}
