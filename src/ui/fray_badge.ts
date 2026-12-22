// Fray on the bag (CONTEXT.md: Item passive): while foes press around a
// champion that carries Throngbreaker, its slot glows and counts them, one
// to three, so the player reads what the item gives in the fight itself.
// Pure: the HUD hands in the world and paints the number. A foe the player
// cannot see is not counted, so the slot never tells of one in hiding.

import { frayFoes } from '../sim/content/item_passives';
import type { IWorld } from '../world_api';

export const FRAY_ITEM = 'throngbreaker';

// The foes to write on the slot; 0 writes nothing.
export function frayBadge(world: Pick<IWorld, 'units' | 'isVisible'>, selfId: number): number {
  const self = world.units.get(selfId);
  if (!self || self.dead || !self.items.includes(FRAY_ITEM)) return 0;
  return frayFoes(world.units.values(), self, (u) => !world.isVisible(self.team, u.id));
}

// The slot's own marks: `data-foes` on it holds the count.
export const FRAY_BADGE_CSS = `
.hud .hud-inv-slot[data-foes] {
  position: relative; border-color: #ff9a4a; box-shadow: 0 0 9px 2px #ff7a2ecc;
}
.hud .hud-inv-slot[data-foes]::after {
  content: attr(data-foes); position: absolute; right: -4px; top: -5px;
  min-width: 15px; height: 15px; border-radius: 8px; background: #c9430f;
  border: 1px solid #ffd9a0; color: #fff; font: 800 11px/15px system-ui, sans-serif;
  text-align: center;
}
`;
