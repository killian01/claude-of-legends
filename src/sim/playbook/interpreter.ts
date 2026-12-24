// The playbook interpreter: one Policy (ADR 0002) whose decisions come from
// data (ADR 0013). Each slot: the engine reflexes first (dodging, the
// banked recast home, skill points, holding a recall channel), then the
// plays in order, the first one that can act winning. Deterministic and
// I/O free like every Policy; the optional trace reports which play acted,
// for the active-play overlay and the report, and never influences a
// decision.

import { GAME_MAP } from '../content/map';
import type { Action, Policy } from '../policy';
import { runBehavior } from './behaviors';
import {
  buildSlotContext,
  clearPack,
  dodge,
  holdRecall,
  levelUp,
  packPress,
  recastHome,
  type SlotContext,
} from './micro';
import { takeSnow } from './snow';
import { stillwardReflex } from './stillward';
import { holds } from './triggers';
import type { PlaybookDef } from './types';

// The trace ids of the reflexes and of a slot where nothing could act.
export const REFLEX_IDS = {
  stillward: 'reflex:stillward',
  dodge: 'reflex:dodge',
  recastHome: 'reflex:recast-home',
  level: 'reflex:level',
  holdRecall: 'reflex:hold-recall',
  snow: 'reflex:snow',
  pack: 'reflex:pack',
  clearPack: 'reflex:clear-pack',
} as const;
export const IDLE_ID = 'idle';

const REFLEXES: readonly { id: string; run: (ctx: SlotContext) => Action | null }[] = [
  { id: REFLEX_IDS.stillward, run: stillwardReflex },
  { id: REFLEX_IDS.dodge, run: dodge },
  { id: REFLEX_IDS.recastHome, run: recastHome },
  { id: REFLEX_IDS.level, run: levelUp },
  { id: REFLEX_IDS.holdRecall, run: holdRecall },
  { id: REFLEX_IDS.snow, run: takeSnow },
  { id: REFLEX_IDS.pack, run: packPress },
  { id: REFLEX_IDS.clearPack, run: clearPack },
];

export type PlayTrace = (playId: string, unitId: number) => void;

// The map is the match's (Sim.attachPlaybook hands its own): a playbook
// walks the lanes of the map it is seated on, never the launch map's by
// habit, which is what lets the same house bots play the Star Orchard.
export function playbookPolicy(def: PlaybookDef, trace?: PlayTrace, map = GAME_MAP): Policy {
  return (obs, rng) => {
    if (obs.self.dead) return { kind: 'noop' };
    const ctx = buildSlotContext(obs, rng, def.kit, map);
    for (const reflex of REFLEXES) {
      const action = reflex.run(ctx);
      if (action) {
        trace?.(reflex.id, obs.self.id);
        return action;
      }
    }
    for (const play of def.plays) {
      if (play.enabled === false) continue;
      if (!holds(play.when, ctx)) continue;
      const action = runBehavior(play.do, ctx);
      if (action) {
        trace?.(play.id, obs.self.id);
        return action;
      }
    }
    trace?.(IDLE_ID, obs.self.id);
    return { kind: 'noop' };
  };
}
