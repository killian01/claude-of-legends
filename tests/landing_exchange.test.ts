import { expect, it } from 'vitest';
import { royaleFactory } from '../server/royale_build';
import { RoyaleMatch } from '../server/royale_match';
import type { RoyalePerson } from '../server/royale_seats';
import { ClientWorld } from '../src/net/client_world';
import { away, offset, tangent, unit } from '../src/sim/geo';
import type { Sim } from '../src/sim/sim';
import { DT } from '../src/sim/types';
import { OpeningDuel } from '../src/ui/opening_duel';
import { cacheArrowWalk, cacheTarget } from '../src/ui/royale_cache_arrow';
import { outsideLight } from '../src/ui/royale_text';
import type { Snap } from './royale_contract_fixture';
import { loadPlanet } from './royale_planet';

function person(id: number): RoyalePerson {
  return {
    clientId: id,
    owner: id,
    name: 'test',
    guest: true,
    pick: { championId: 'dain', sigils: ['riftstep', 'mend'], skin: 0 },
  };
}

// Use the same snapshots as a drop-in client, including the bot handing
// over a seat, moving opponents and fog.
function dropIn(seed: number) {
  const match = new RoyaleMatch(1, seed, 'respawn', [person(1)], royaleFactory(loadPlanet), 50);
  while (match.sim.time < 40) match.tick();
  const p = match.takeBotSeat(person(2))!;
  const client = new ClientWorld(() => {}, (match.sim as unknown as Sim).map);
  client.applyServer({
    t: 'match_start',
    selfUnitId: p.unitId,
    team: p.team,
    dropIn: true,
    teams: 50,
    royale: { v: 'respawn', seats: 50 },
  });
  return { match, p, client };
}

// Issue only the prompted orders. The loaded message is scripted. Time
// before it and the subsequent reaction delay both count against Grace.
function enter(seed: number, reaction = 1, load = 0, quiet?: 'wait' | 'walk') {
  const { match, p, client } = dropIn(seed);
  const guide = new OpeningDuel();
  let first = -1;
  let orders = 0;
  let chased = false;
  let walked = false;
  let completed: number | null = null;
  let last = -1;
  let onTime = false;
  let firstHit: number | null = null;
  const since = (tick: number | null) => (tick === null ? null : (tick - p.stats.startTick) * DT);
  const result = (done: number | null) => ({
    seed,
    first,
    onTime,
    loaded: since(p.stats.loadedTick),
    firstOrder: since(p.stats.firstOrderTick),
    firstHit,
    orders,
    chased,
    walked,
    cache: since(p.stats.firstCacheTick),
    death: since(p.stats.firstDeathTick),
    hurt: since(p.stats.firstHurtTick),
    done,
  });
  if (load === 0) match.markLoaded(2);
  for (let i = 0; i < 600; i++) {
    const events = match.tick();
    const snap = match.snapshotFor(2, events) as Snap;
    client.applyServer(snap);
    const u = client.units.get(p.unitId)!;
    const age = (i + 1) * DT;
    if (i + 1 === Math.round(load / DT)) match.markLoaded(2);
    // The quiet-start comparison models the first HUD update at load
    // and observes all 30 seat seconds, even after a successful combo.
    if (completed !== null || (quiet && age < load)) continue;
    const done = guide.step(
      client,
      u,
      quiet ? age - load : age,
      snap.events.filter((e) => e.e === 'dmg'),
      snap.events.filter((e) => e.e === 'death'),
      'mouse',
    );
    if (u.attackTargetId !== null) chased = true;
    if (guide.connected && firstHit === null) firstHit = age;
    if (done !== null) {
      if (!quiet) return result(age);
      completed = age;
      continue;
    }
    const f = guide.frame;
    // At most one deliberate cache walk, at the same moment the other
    // strategy looks for a target. Combat takes priority on both paths.
    if (!f && quiet === 'walk' && i + 1 === Math.round((load + reaction) / DT)) {
      const state = client.royaleView();
      const cache = cacheTarget(state, u.pos, p.stats.firstCacheTick !== null);
      const at = cacheArrowWalk(cache, state?.caches);
      if (at && state && !state.opening && !u.dead && outsideLight(u.pos, state.dusk) === false) {
        match.handleCommand(2, { t: 'move', ...at });
        walked = true;
        last = age;
        orders++;
      }
    }
    if (!f) continue;
    if (first < 0) first = age;
    if (age < load + reaction || age - last < 0.35 - 1e-6) continue;
    if (i + 1 === Math.round((load + reaction) / DT)) onTime = true;
    if (f.need !== 'strike' && f.qReady) {
      match.handleCommand(2, { t: 'cast', key: 'Q', ...client.units.get(f.targetId)!.pos });
    } else if (u.attackTargetId !== f.targetId) {
      match.handleCommand(2, { t: 'attack', targetId: f.targetId });
    } else continue;
    orders++;
    last = age;
  }
  return result(completed);
}

if (process.env.COL_QUIET_BENCH === '1') {
  it('compares one instructed walk against waiting for a visible foe', () => {
    const firstSeed = Number(process.env.COL_OPENING_FIRST_SEED ?? 1);
    expect(Number.isSafeInteger(firstSeed) && firstSeed > 0).toBe(true);
    const runs = Array.from({ length: 20 }, (_, i) => enter(firstSeed + i, 7, 3, 'walk'));
    const walk = runs.filter((r) => r.walked);
    const wait = walk.map((r) => enter(r.seed, 7, 3, 'wait'));
    for (const [action, seats] of [
      ['wait', wait],
      ['walk', walk],
    ] as const) {
      console.log(
        JSON.stringify({
          action,
          total: runs.length,
          quiet: seats.length,
          firstSeed,
          ready: runs.filter((r) => r.onTime).length,
          opened: seats.filter((r) => r.cache !== null).length,
          combos: seats.filter((r) => r.done !== null).length,
          either: seats.filter((r) => r.done !== null || r.cache !== null).length,
          hit: seats.filter((r) => r.firstHit !== null).length,
          hurtFirst: seats.filter(
            (r) => r.hurt !== null && (r.firstHit === null || r.hurt < r.firstHit),
          ).length,
          deaths: seats.filter((r) => r.death !== null).length,
          seeds: seats.filter((r) => r.cache !== null).map((r) => r.seed),
        }),
      );
    }
    expect(walk.length).toBeGreaterThan(0);
    expect(walk.every((r) => r.firstOrder === 10)).toBe(true);
    expect(wait.every((r) => !r.onTime)).toBe(true);
  }, 300000);
}

it('allows a single deliberate cache order during a quiet landing', () => {
  const seat = enter(4, 7, 3, 'walk');
  expect(seat.loaded).toBe(3);
  expect(seat.onTime).toBe(false);
  expect(seat.walked).toBe(true);
  expect(seat.firstOrder).toBe(10);
  expect(seat.cache).toBeGreaterThan(10);
  expect(seat.cache).toBeLessThanOrEqual(30);
}, 15000);

it('guides a drop-in against a moving house bot from first sight to both hits', () => {
  // The old spot on this seed lost the foe before the first order.
  const result = enter(1);
  expect(result.first).toBeGreaterThanOrEqual(0);
  expect(result.first).toBeLessThan(1);
  expect(result.chased).toBe(true);
  expect(result.orders).toBeGreaterThan(0);
  expect(result.done).not.toBeNull();
}, 15000);

it('keeps an opening for a three-second load and another three seconds to act', () => {
  // With the regular roaming policy there was no target left for any
  // guided order on this seed after six seconds.
  const seat = enter(5, 3, 3);
  expect(seat.loaded).toBe(3);
  expect(seat.onTime).toBe(true);
  expect(seat.firstOrder).toBe(6);
  expect(seat.firstHit).toBeGreaterThan(6);
  expect(seat.done).toBeGreaterThan(6);
  expect(seat.done).toBeLessThanOrEqual(11);
}, 15000);

// Check the cost of declining. Give only a single move at six seconds,
// directly away from the visible foe or east if none is visible. The
// command can bring the player into another fight. Count any opponent.
function decline(seed: number) {
  const { match, p, client } = dropIn(seed);
  const guide = new OpeningDuel();
  for (let i = 1; i <= 120; i++) {
    const events = match.tick();
    client.applyServer(match.snapshotFor(2, events)!);
    if (i === 60) match.markLoaded(2);
  }
  const own = client.units.get(p.unitId)!;
  expect(p.stats.orders).toBe(0);
  expect(p.stats.firstHurtTick).toBeNull();
  expect(p.stats.firstDeathTick).toBeNull();
  guide.step(client, own, 6, [], [], 'mouse');
  const foe = guide.frame && client.units.get(guide.frame.targetId);
  const dir = foe && unit(away(own.pos, foe.pos));
  const goal = offset(own.pos, dir ?? tangent(own.pos, 1, 0), 25);
  match.handleCommand(2, { t: 'move', ...goal });
  for (let i = 0; i < 100; i++) match.tick();
  expect(p.stats.orders).toBe(1);
  return { hurt: p.stats.firstHurtTick !== null, died: p.stats.firstDeathTick !== null };
}

it('allows a single move away instead of a duel after a slow start', () => {
  expect(decline(5).died).toBe(false);
}, 15000);

if (process.env.COL_DECLINE_BENCH === '1') {
  it('reports the risk of leaving instead of fighting', () => {
    const results = Array.from({ length: 40 }, (_, i) => decline(i + 1));
    console.log(
      JSON.stringify({
        seats: results.length,
        hurt: results.filter((r) => r.hurt).length,
        died: results.filter((r) => r.died).length,
      }),
    );
  }, 150000);
}

// Optional headless comparison. The twenty matches use the same seats,
// loadouts and orders on both builds. A bot can still escape or win.
if (process.env.COL_OPENING_BENCH === '1') {
  it('reports the opportunities to finish the opening after a scripted delay', () => {
    const firstSeed = Number(process.env.COL_OPENING_FIRST_SEED ?? 1);
    expect(Number.isSafeInteger(firstSeed) && firstSeed > 0).toBe(true);
    const delays = (process.env.COL_OPENING_DELAY_S ?? '1,3').split(',').map(Number);
    for (const delay of delays) {
      expect(Number.isInteger(delay) && delay > 0 && delay < 30).toBe(true);
      const load = Math.min(3, delay - 1);
      const results = Array.from({ length: 20 }, (_, i) =>
        enter(i + firstSeed, delay - load, load),
      );
      const totals = {
        ready: results.filter((r) => r.onTime).length,
        ordered: results.filter((r) => r.orders > 0).length,
        connected: results.filter((r) => r.firstHit !== null).length,
        quick: results.filter((r) => r.done !== null && r.done <= delay + 5).length,
        combos: results.filter((r) => r.done !== null).length,
      };
      console.log(JSON.stringify({ delay, totals, results }));
      expect(results).toHaveLength(20);
    }
  }, 300000);
}
