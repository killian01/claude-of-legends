// A round in a seat's observation (ObsRoyale.bout, policy contract v0,
// additive; ADR 0035): the kind, the round's index, the seat's own count and
// its place as the round stands, the best count and the count that ends it,
// with sides its own side and, where they score, the two scores, the kind's
// goal primitives (absent when it stands none), each holder named by its unit
// id or by its side, with the side taking it and how far; and the seat's own
// memory of where it has looked (sweep.ts). What the HUD shows a person and
// what a person remembers, no more: a bot reads a round's goal from here
// alone.

import type { ObsGoal, ObsRoyale } from '../../policy';
import type { Sim } from '../../sim';
import type { Unit } from '../../unit';
import type { RoyaleMode } from '../mode';
import { boutRanking } from './end';
import { boutClaims, boutPrimitives } from './goals';
import { chased, hunterPrey, hunterTurn } from './hunter';
import { otherSide, type Side } from './sides';
import { observeSweep } from './sweep';

export function observeBout(mode: RoyaleMode, sim: Sim, u: Unit): Pick<ObsRoyale, 'bout'> {
  const b = mode.state.bout;
  if (!b) return {};
  const seat = b.seats.indexOf(u.id);
  const ranking = boutRanking(mode, sim);
  let best = 0;
  for (const c of b.counts) best = Math.max(best, c);
  const scoreTo = mode.bout?.kind.scoreTo;
  // Its side as the round stands: its team, a hunter's moving with the role.
  const side: Side | null = seat >= 0 && mode.sided ? (u.team === 0 ? 0 : 1) : null;
  const claims = boutClaims(mode);
  const goals: ObsGoal[] = boutPrimitives(mode).map((p, i) => ({
    shape: p.shape,
    x: p.at.x,
    y: p.at.y,
    z: p.at.z,
    radius: p.radius,
    holder: p.holder !== null ? (b.seats[p.holder] ?? null) : null,
    ...(claims[i]
      ? { side: claims[i].held, taking: claims[i].taking, share: claims[i].share }
      : {}),
  }));
  const turn = hunterTurn(b);
  const prey = turn?.seat === seat ? hunterPrey(b) : null;
  return {
    bout: {
      kind: b.kind,
      index: b.index,
      count: seat >= 0 ? (b.counts[seat] ?? 0) : 0,
      place: seat >= 0 ? ranking.indexOf(seat) + 1 : 0,
      best,
      ...(scoreTo !== undefined ? { scoreTo } : {}),
      ...(side !== null ? { side } : {}),
      ...(side !== null && b.scores
        ? { scores: { own: b.scores[side], other: b.scores[otherSide(side)] } }
        : {}),
      ...(goals.length > 0 ? { goals } : {}),
      ...(turn ? { hunter: { id: b.seats[turn.seat]!, at: turn.at, hunting: turn.hunting } } : {}),
      ...(prey ? { prey } : {}),
      ...(turn && chased(mode, sim, u.id) ? { chased: true as const } : {}),
      ...(seat >= 0 && mode.lookouts.length > 0 ? { sweep: observeSweep(mode, seat) } : {}),
    },
  };
}
