// A slow person as the hunter of The Hunt, for the report (--slow): once a
// second it goes for the nearest of the others it sees, with nothing but its
// attack, or walks to where it is told the nearest one stands. No spell, no
// step aside, no choice of who is alone. The bots play the rest.

import { POLICY_PERIOD_TICKS } from '../src/sim/bot_driver';
import { dist, type Vec3 } from '../src/sim/geo';
import type { Action, Observation } from '../src/sim/policy';
import { TICK_RATE } from '../src/sim/types';

export function slowHunter(obs: Observation): Action | null {
  const bout = obs.royale?.bout;
  if (!bout?.hunter?.hunting || bout.hunter.id !== obs.self.id) return null;
  // Its first decision slot of each second (sim/bot_driver.ts).
  if (obs.tick % TICK_RATE >= POLICY_PERIOD_TICKS) return { kind: 'noop' };
  const me = obs.self as Vec3;
  const seen = obs.units
    .filter((u) => u.kind === 'champion' && !u.friendly && u.hpFrac > 0)
    .sort((a, b) => dist(me, a) - dist(me, b))[0];
  if (seen) return { kind: 'attack', targetId: seen.id };
  const to = bout.prey;
  return to ? { kind: 'move', x: to.x, y: to.y, z: to.z } : { kind: 'noop' };
}
