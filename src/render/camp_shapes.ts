import type * as THREE from 'three';
import type { Unit } from '../sim/unit';
import { smallBody } from './figures/body';

const HEIGHTS = { spinecrest: 2.02, brackenlings: 1.36, barkmaw: 2.85 };
export function buildCampMesh(u: Readonly<Unit>, holder: THREE.Group) {
  const kind = u.campKind ?? 'spinecrest';
  const { body, pose } = smallBody(kind, u.id);
  holder.add(body);
  return { holder, barY: HEIGHTS[kind], pose };
}

// The health bar's width over a camp body: the Barkmaw's is a team
// body's, a Brackenling's a minion's.
export function campBarWidth(u: Readonly<Unit>): number {
  if (u.campKind === 'barkmaw') return 2.2;
  if (u.campKind === 'brackenlings') return 1.0;
  return 1.5;
}
