// A person's orders in a battle royale (ADR 0031), validated and handed to
// the sim like the 5v5's (src/net/replay.ts applySimCommand), with the
// point's y passed along on the planet's sphere (ADR 0029). The mode has no
// shop, no recall and no ranks to spend (loot is the build, spells rank
// themselves), so those verbs are nobody's here; nor is a coach's order. A
// card of the open Graft offer is theirs, free like the landing pick.

import { graftOfferKey } from '../src/net/graft_choice';
import { type ClientMsg, wirePoint } from '../src/net/protocol';
import type { AbilityKey } from '../src/sim/types';
import type { RoyaleSim } from './royale_sim';

const ABILITY_KEYS: ReadonlySet<string> = new Set(['Q', 'W', 'E', 'R']);

// The verbs a seat may send in a battle royale.
export const ROYALE_VERBS: ReadonlySet<string> = new Set([
  'move',
  'attack',
  'attack_move',
  'stop',
  'cast',
  'sigil',
  'graft',
]);

// Resolve a live choice before recording it. Replay keeps only the
// accepted index, so a delayed click cannot consume the next offer in
// either the live match or the replay. A legacy client sends no key.
export function resolveGraft(
  sim: RoyaleSim,
  unitId: number,
  msg: Extract<ClientMsg, { t: 'graft' }>,
): ClientMsg | null {
  if (msg.offer === undefined) return { t: 'graft', pick: msg.pick };
  const head = sim.royale.offers.get(unitId)?.[0];
  if (!head || sim.royale.stage === 'over') return null;
  if (msg.pick !== 0 && msg.pick !== 1 && msg.pick !== 2) return null;
  const held = sim.royale.grafts.get(unitId)?.length ?? 0;
  if (msg.offer !== graftOfferKey(head.cards, head.offeredAt, held)) return null;
  return { t: 'graft', pick: msg.pick };
}

export function applyRoyaleCommand(
  sim: RoyaleSim,
  team: number,
  unitId: number,
  msg: ClientMsg,
): 'graft' | 'order' | undefined {
  switch (msg.t) {
    case 'move': {
      const p = wirePoint(msg.x, msg.z, msg.y);
      if (!p) break;
      sim.orderMove(unitId, p.x, p.z, p.y);
      return 'order';
    }
    case 'attack_move': {
      const p = wirePoint(msg.x, msg.z, msg.y);
      if (!p) break;
      sim.orderAttackMove(unitId, p.x, p.z, p.y);
      return 'order';
    }
    case 'attack':
      if (typeof msg.targetId === 'number' && sim.isVisible(team, msg.targetId)) {
        sim.orderAttack(unitId, msg.targetId);
        return 'order';
      }
      break;
    case 'stop':
      sim.orderStop(unitId);
      break;
    case 'cast': {
      const p = wirePoint(msg.x, msg.z, msg.y);
      if (typeof msg.key === 'string' && ABILITY_KEYS.has(msg.key) && p) {
        return sim.castAbility(unitId, msg.key as AbilityKey, p) ? 'order' : undefined;
      }
      break;
    }
    case 'sigil': {
      const p = wirePoint(msg.x, msg.z, msg.y);
      if ((msg.slot !== 0 && msg.slot !== 1) || !p) break;
      return sim.castSigil(unitId, msg.slot, p) ? 'order' : undefined;
    }
    case 'graft':
      if ((msg.pick === 0 || msg.pick === 1 || msg.pick === 2) && sim.pickGraft(unitId, msg.pick))
        return 'graft';
      break;
    default:
      break;
  }
  return undefined;
}
