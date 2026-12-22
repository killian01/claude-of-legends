// A Thornfray's round on the wire (src/net/fray_wire.ts; ADR 0035): the tf
// block of a round's match_start (the game, the round of how many, the
// recipient's seat and the eight seats), sent at every round's start and
// again on a rejoin; and the tf block of each snapshot (every seat's count,
// the recipient's place, the sides' scores, the goals and who holds them, who
// hunts, the result while it stands), sent when it changes through
// sentOnChange, whose memory is the seat's own record: a round seats everyone
// afresh (server/royale_match.ts), so every round starts it over.

import type { FraySnap, FrayStart, SnapClaim } from '../src/net/fray_wire';
import { goalOnWire } from '../src/net/goal_wire';
import type { BoutHost, RoyaleSim } from './royale_sim';
import type { RoyaleViewer } from './royale_snapshot';
import { sentOnChange } from './royale_snapshot_blocks';
import { round2 } from './snapshot';
import { type SeatShown, startRows, type ThornfrayMatch } from './thornfray_match';

// A count or a score as the screen reads it.
const whole = (n: number): number => Math.floor(n + 1e-9);

// The round as it stands for the recipient; undefined outside a bout, for
// a viewer holding no seat in it, or when nothing changed since the last
// one this seat was sent.
export function boutSnapBlock(
  sim: RoyaleSim,
  viewer: RoyaleViewer,
  bout: BoutHost,
): FraySnap | undefined {
  const b = sim.royale.bout;
  if (!b) return undefined;
  const seat = b.seats.indexOf(viewer.unitId);
  if (seat < 0) return undefined;
  const goals = bout.primitives().map((p) =>
    goalOnWire({
      shape: p.shape,
      at: p.at,
      radius: p.radius,
      holder: p.holder !== null ? (b.seats[p.holder] ?? null) : null,
    }),
  );
  const claims = bout
    .claims()
    .map((c): SnapClaim => [c.held, c.taking, round2(c.share), c.contested ? 1 : 0]);
  const hunter = bout.hunter();
  const prey = hunter?.seat === seat ? bout.prey() : null;
  const outcome = bout.outcome();
  const value: FraySnap = {
    cs: b.counts.map(whole),
    pl: bout.ranking().indexOf(seat) + 1,
    ...(b.scores ? { ss: [whole(b.scores[0]), whole(b.scores[1])] as [number, number] } : {}),
    ...(goals.length > 0 ? { g: goals } : {}),
    ...(claims.length > 0 ? { gp: claims } : {}),
    ...(hunter
      ? {
          hu: { s: hunter.seat, at: round2(hunter.at), ...(hunter.stale ? { w: 1 as const } : {}) },
        }
      : {}),
    ...(prey
      ? { pr: [round2(prey.x), round2(prey.y), round2(prey.z)] as [number, number, number] }
      : {}),
    ...(hunter && bout.chased(viewer.unitId) ? { ch: 1 as const } : {}),
    ...(outcome ? { o: outcome } : {}),
  };
  return sentOnChange(viewer, 'tf', value, sim.time);
}

// A round's match_start block for the person on `seat`.
export function boutStartBlock(
  m: ThornfrayMatch,
  index: number,
  unitIds: readonly number[],
  seat: number,
  shown: (seat: number) => SeatShown,
): FrayStart {
  return {
    g: m.game.id,
    b: index,
    n: m.ledger.regions.length,
    s: seat,
    t: startRows(m, unitIds, shown),
  };
}
