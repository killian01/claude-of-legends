// What the Thornfray engine's tests share (ADR 0035, docs/plan-thornfray.md
// slice 1): a test-only bout kind that stands one goal of each primitive (a
// circle at the Thornyard's heart, a carrier passed to the seat that last
// hit a champion, a target that moves on the bout's stream) and counts with
// a scorer of its own on the tick's damage events, kinds built from it for
// a test's need, and an eight bot harness that builds a bout's record and
// plays it on the real Wanderseed through buildBoutSim.

import {
  boutRecord,
  buildBoutSim,
  REPLAY_VERSION,
  type ReplayPick,
  type ReplayRecord,
} from '../src/net/replay';
import { ROYALE_BOT_ID } from '../src/sim/content/bots/royale';
import { BOUT_SEATS } from '../src/sim/content/bouts/match';
import type {
  BoutGoal,
  BoutKind,
  BoutScorer,
  BoutView,
  GoalPrimitive,
} from '../src/sim/content/bouts/types';
import type { Vec3 } from '../src/sim/geo';
import { boutSeed, drawRegions } from '../src/sim/royale/bouts/ledger';
import { teamOfSeat } from '../src/sim/royale/bouts/sides';
import { royaleHouseChampions } from '../src/sim/royale/fill';
import { type RegionId, randomAround } from '../src/sim/royale/layout';
import { ROYALE_RULES_VERSION } from '../src/sim/royale/types';
import type { Sim } from '../src/sim/sim';
import { DT } from '../src/sim/types';
import { loadPlanet } from './royale_planet';

// The circle: a fixed ring of 6 m at the Thornyard's heart, held by the
// lowest seat standing in it.
export const circleGoal: BoutGoal = {
  id: 'test_circle',
  start(bout) {
    const slot = bout.goal('test_circle');
    slot.prims = [{ shape: 'circle', at: { ...bout.yard.center }, radius: 6, holder: null }];
  },
  step(bout) {
    const p = bout.goal('test_circle').prims[0]!;
    p.holder = null;
    for (let seat = 0; seat < bout.seatCount; seat++) {
      const s = bout.seat(seat);
      if (!s || s.dead || !s.pos) continue;
      const dx = s.pos.x - p.at.x;
      const dy = s.pos.y - p.at.y;
      const dz = s.pos.z - p.at.z;
      if (dx * dx + dy * dy + dz * dz <= p.radius * p.radius) {
        p.holder = seat;
        break;
      }
    }
  },
  primitives: (bout) => bout.goal('test_circle').prims,
};

// The carrier: passed to the seat that last dealt a champion damage, at its
// feet; dropped where it stands when it falls.
export const carrierGoal: BoutGoal = {
  id: 'test_carrier',
  start(bout) {
    const slot = bout.goal('test_carrier');
    slot.prims = [{ shape: 'carrier', at: { ...bout.yard.center }, radius: 2, holder: null }];
  },
  step(bout, events) {
    const p = bout.goal('test_carrier').prims[0]!;
    for (const e of events) {
      if (e.type !== 'damage') continue;
      const from = bout.seatOf(e.sourceId);
      if (from !== null && bout.seatOf(e.targetId) !== null && from !== bout.seatOf(e.targetId)) {
        p.holder = from;
      }
    }
    const s = p.holder !== null ? bout.seat(p.holder) : null;
    if (s?.dead) p.holder = null;
    else if (s?.pos) p.at = { ...s.pos };
  },
  primitives: (bout) => bout.goal('test_carrier').prims,
};

// The target: a point drawn inside the Thornyard on the bout's stream,
// drawn again every ten seconds; nums[0] is when it moves next.
export const targetGoal: BoutGoal = {
  id: 'test_target',
  start(bout, rng) {
    const slot = bout.goal('test_target');
    slot.prims = [{ shape: 'target', at: drawTarget(bout, rng.next()), radius: 3, holder: null }];
    slot.nums = [bout.time + 10];
  },
  step(bout) {
    const slot = bout.goal('test_target');
    if (bout.time + 1e-9 < slot.nums[0]!) return;
    slot.prims[0]!.at = drawTarget(bout, bout.rng.next());
    slot.nums[0] = bout.time + 10;
  },
  primitives: (bout) => bout.goal('test_target').prims,
};

function drawTarget(bout: BoutView, share: number): GoalPrimitive['at'] {
  const c = bout.yard.center;
  const R = Math.sqrt(c.x * c.x + c.y * c.y + c.z * c.z);
  return randomAround(bout.rng, c, share * 0.5 * bout.yard.radius, R);
}

// The test kind's own count: the damage each seat dealt to another seat's
// champion.
export const damageScorer: BoutScorer = {
  id: 'test_damage',
  onEvents(events, bout) {
    for (const e of events) {
      if (e.type !== 'damage') continue;
      const from = bout.seatOf(e.sourceId);
      const to = bout.seatOf(e.targetId);
      if (from === null || to === null || from === to) continue;
      bout.counts[from] = bout.counts[from]! + e.amount;
    }
  },
};

// The test kind: Respawn's death, a 90 s clock, one closing, the three
// goals, the damage count.
export const TEST_BOUT: BoutKind = {
  id: 'testbout',
  version: 1,
  base: 'respawn',
  playS: 90,
  yard: { radius: 40 },
  edge: {
    burn: 0.04,
    closing: {
      closings: [{ radius: 26, closeFrom: 45, closeTo: 60, holdTo: 90, burn: 0.06 }],
      edgeSpeed: 1.1,
      lightOutS: 90,
    },
  },
  goals: [circleGoal, carrierGoal, targetGoal],
  count: damageScorer,
  ties: ['falls', 'reached', 'seat'],
  bots: { errand: null, floor: 0.4, reach: 40, duskMargin: 0.5, cornered: 8, calm: 0, pace: null },
};

// A kind built from the test kind for one test's need.
export function testKind(over: Partial<BoutKind> = {}): BoutKind {
  return { ...TEST_BOUT, ...over };
}

// The kinds a test's replays may name.
export const TEST_KINDS: readonly BoutKind[] = [TEST_BOUT];

// Eight house seats, champions dealt from the match's seed, each on a team
// of its own or on its side's.
export function boutPicks(matchSeed: number, seats = BOUT_SEATS, kind = TEST_BOUT): ReplayPick[] {
  return royaleHouseChampions(matchSeed, seats).map((championId, i) => ({
    name: `house${i}`,
    team: teamOfSeat(kind, i),
    championId,
    sigils: ['riftstep', 'mend'] as [string, string],
    bot: ROYALE_BOT_ID,
  }));
}

export interface BoutArgs {
  kind?: BoutKind;
  matchSeed?: number;
  seed?: number;
  index?: number;
  region?: RegionId;
  picks?: ReplayPick[];
}

// The first round of match `seed` on a kind, as the ledger draws it.
export function firstRound(kind: BoutKind, seed: number): BoutArgs {
  const region = drawRegions(seed, kind, 1)[0]!;
  return { kind, matchSeed: seed, seed: boutSeed(seed, 0), index: 0, region };
}

// Every seat left where it stands: no bot decides.
export function idle(sim: Sim, unitIds: readonly number[]): void {
  for (const id of unitIds) sim.policies.delete(id);
}

// A point of the planet's ground far outside the round's yard.
export function farOut(sim: Sim): Vec3 {
  const c = sim.royaleMode!.schedule.caps[0]!.center;
  return sim.royaleMode!.ground.nearestWalkable({ x: -c.x, y: -c.y, z: -c.z })!;
}

// A champion left outside the yard with almost nothing: the burn takes it
// on the next tick, its fall `killer`'s when one is named (the last enemy
// to have struck it).
export function strikeDown(sim: Sim, victim: number, killer: number | null = null): void {
  const u = sim.units.get(victim)!;
  u.statuses = [];
  u.pos = { ...farOut(sim) };
  u.path = [];
  u.hp = 0.01;
  u.lastHitByChampion = killer ?? 0;
  u.lastHitAt = killer === null ? -999 : sim.time;
}

// Ticks until the round is decided (its result then stands), or the cap;
// the seconds from the landing to that tick.
export function toDecision(sim: Sim, capS = 400): number {
  const s = sim.royale!;
  while (!s.bout!.ranking && sim.time < s.dropEndsAt + capS) sim.tick();
  return sim.time - s.dropEndsAt;
}

// A bout's record, stamped with its kind's versions.
export function boutReplay(
  args: BoutArgs = {},
): Pick<ReplayRecord, 'version' | 'seed' | 'picks' | 'royale'> {
  const kind = args.kind ?? TEST_BOUT;
  const matchSeed = args.matchSeed ?? 1;
  return {
    version: REPLAY_VERSION,
    seed: args.seed ?? 11,
    picks: args.picks ?? boutPicks(matchSeed, BOUT_SEATS, kind),
    royale: {
      variant: kind.base,
      rules: ROYALE_RULES_VERSION,
      bout: boutRecord(kind, {
        matchSeed,
        index: args.index ?? 0,
        region: args.region ?? 'ruins',
      }),
    },
  };
}

// A bout built from its args, its kind among the test's.
export function buildBout(args: BoutArgs = {}): { sim: Sim; unitIds: number[] } {
  const kind = args.kind ?? TEST_BOUT;
  const kinds = kind === TEST_BOUT ? TEST_KINDS : [kind];
  return buildBoutSim(loadPlanet(), boutReplay(args), kinds);
}

// Ticks until every seat has landed.
export function land(sim: Sim): void {
  while (sim.royale!.stage === 'drop') sim.tick();
}

// A whole bout played to its end (or the cap), the checksum noted every
// ten seconds.
export function playOut(sim: Sim, capS = 200): { checks: number[]; ticks: number } {
  const checks: number[] = [];
  const cap = Math.round((sim.royale!.dropEndsAt + capS) / DT);
  while (sim.royale!.stage !== 'over' && sim.tickCount < cap) {
    sim.tick();
    if (sim.tickCount % 200 === 0) checks.push(sim.checksum());
  }
  return { checks, ticks: sim.tickCount };
}
