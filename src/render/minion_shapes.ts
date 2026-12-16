import * as THREE from 'three';
import type { Unit } from '../sim/unit';
import { smallBody } from './figures/body';

const BAR_Y = { vanguard: 2.71, siege: 2, caster: 2.04, melee: 1.84 };
export function buildMinionMesh(u: Readonly<Unit>, teamColor: number) {
  const range = u.stats.attackRange;
  const kind =
    u.radius >= 0.75 ? 'vanguard' : range <= 2 ? 'melee' : range <= 5 ? 'siege' : 'caster';
  const holder = new THREE.Group();
  const { body, pose } = smallBody(kind, u.id, teamColor);
  holder.add(body);
  return { holder, body, pose, barY: BAR_Y[kind] };
}
