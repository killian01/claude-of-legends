import { describe, expect, it, vi } from 'vitest';
import { royaleFactory } from '../server/royale_build';
import { RoyaleMatch } from '../server/royale_match';
import type { RoyalePerson } from '../server/royale_seats';
import { ClientWorld } from '../src/net/client_world';
import type { SnapRoyale } from '../src/net/royale_wire';
import { dealDamage } from '../src/sim/combat/damage';
import { dist } from '../src/sim/geo';
import { RETURN_CLEAR_M } from '../src/sim/royale/return_pick';
import { DROP_S, RESPAWN_S } from '../src/sim/royale/types';
import type { Sim } from '../src/sim/sim';
import type { CombatCtx } from '../src/sim/sim_context';
import { TICK_RATE } from '../src/sim/types';
import type { Unit } from '../src/sim/unit';
import { DuelFeedback } from '../src/ui/duel_feedback';
import { availableFoe, OpeningDuel } from '../src/ui/opening_duel';
import { returnWalk } from '../src/ui/return_walk';
import { BurrReturn } from '../src/ui/royale_rematch';
import { ScoreChase } from '../src/ui/royale_win_line';
import type { Snap } from './royale_contract_fixture';
import { loadPlanet } from './royale_planet';
import { HOME, planetSim } from './sphere_world';

function offer() {
  const sim = planetSim();
  const a = sim.addChampion(0, { ...HOME }, 'dain');
  const b = sim.addChampion(1, { ...HOME }, 'vesk');
  a.dead = true;
  a.respawnAt = 15;
  const r: SnapRoyale & { caches: [] } = {
    st: 'play',
    v: 'respawn',
    de: 10,
    end: 610,
    alive: 50,
    people: 1,
    caches: [],
    bu: { i: b.id, u: 70, at: [0, 80, 0] },
    dusk: { p: 0, c: [0, 80, 0], r: 160, sh: 0, pe: 300, b: 0 },
  };
  const world = {
    time: 11,
    units: sim.units,
    royaleView: () => r,
    isVisible: () => true,
    pickDrop: vi.fn(),
  };
  const back = new BurrReturn();
  return { a, b, world, back, r };
}

describe('a choice on the first fall', () => {
  it('only a deliberate click picks the current mark, once, and waits for the server echo', () => {
    const { a, b, world, back, r } = offer();
    world.time = 10.2;
    expect(back.offer(world, a.id, true)?.phase).toBe('wait');
    expect(back.choose(world, a.id, true, b.id)).toBe(false);
    world.time = 12;
    expect(back.offer(world, a.id, true)?.id).toBe(b.id);
    expect(world.pickDrop).not.toHaveBeenCalled();
    r.bu!.at = [48, 64, 0];
    expect(back.choose(world, a.id, true, b.id)).toBe(true);
    expect(back.choose(world, a.id, true, b.id)).toBe(false);
    expect(world.pickDrop).toHaveBeenCalledExactlyOnceWith(a.id, { x: 48, y: 64, z: 0 });
    expect(back.offer(world, a.id, true)?.phase).toBe('sent');
    r.bk = [48, 64, 0];
    expect(back.offer(world, a.id, true)?.phase).toBe('set');
    expect(back.target(world, a.id)).toBeNull();
    a.dead = false;
    world.time = 15.1;
    expect(back.target(world, a.id)).toBe(b.id);
    expect(back.target({ ...world, isVisible: () => false }, a.id)).toBeNull();
    b.statuses.push({ kind: 'untargetable', until: 17 });
    expect(back.target(world, a.id)).toBeNull();
    world.time = 18;
    a.attackTargetId = 99;
    expect(back.target(world, a.id)).toBeNull();
    a.attackTargetId = null;
    r.bu!.u = 81;
    expect(back.target(world, a.id)).toBeNull();
  });
  it('leaves default returns, later globe picks and stale or unsafe marks alone', () => {
    const { a, b, world, back, r } = offer();
    expect(back.offer(world, a.id, false)).toBeNull();
    expect(back.choose(world, a.id, true, 55)).toBe(false);
    world.time = 14.9;
    expect(back.choose(world, a.id, true, b.id)).toBe(false);
    world.time = 12;
    for (const partial of [
      { st: 'over' },
      { v: 'one_life' },
      { cw: { n: 2, s: 0 } },
      { tf: {} },
      { bk: [0, 80, 0] },
      { end: 14 },
      { bu: { i: b.id, u: 69, at: [0, 80, 0] } },
      { bu: { i: b.id, u: 70 } },
      { bu: undefined },
      { dusk: { ...r.dusk, sh: 1, nc: [0, -80, 0], nr: 20 } },
    ] as Partial<SnapRoyale>[]) {
      const current = { ...world, royaleView: () => ({ ...r, ...partial }) };
      expect(back.offer(current, a.id, true)).toBeNull();
      expect(back.choose(current, a.id, true, b.id)).toBe(false);
    }
    a.dead = false;
    expect(back.choose(world, a.id, true, b.id)).toBe(false);
    expect(world.pickDrop).not.toHaveBeenCalled();
  });
});

describe('score to beat', () => {
  it('only offers a first-match goal after personal score and counts double rewards', () => {
    const chase = new ScoreChase(null);
    const s = { st: 'play', v: 'respawn', score: 3, creditedScore: 0 } as const;
    expect(chase.line(s, 1)).toBeNull();
    expect(chase.line({ ...s, v: 'one_life', creditedScore: 1 }, 3)).toBeNull();
    const one = { ...s, score: 4, creditedScore: 1 };
    expect(chase.line(one, 10)).toBe('Reach 2 · 1/2');
    expect(chase.line(one, 14)).toBeNull();
    expect(chase.line({ ...s, score: 6, creditedScore: 3 }, 20)).toBe('Score goal reached');
    expect(chase.line({ ...s, score: 7, creditedScore: 4 }, 24)).toBeNull();
    expect(new ScoreChase(3).line(one, 8)).toBe('Beat last score · 1/4');
  });

  it('shows progress for four seconds at a time and celebrates only the first crossing', () => {
    const chase = new ScoreChase(3);
    const s = { st: 'play', v: 'respawn', score: 0 } as const;
    expect(chase.line({ ...s, st: 'drop' }, 6)).toBeNull();
    expect(chase.line(s, 95)).toBe('Beat last score · 0/4');
    expect(chase.line(s, 99)).toBeNull();
    expect(chase.line({ ...s, score: 3 }, 155)).toBe('Beat last score · 3/4');
    expect(chase.line({ ...s, score: 5 }, 156)).toBe('Last score beaten');
    expect(chase.line({ ...s, score: 6 }, 161)).toBeNull();
    const first = new ScoreChase(0);
    expect(first.line(s, 250)).toBe('Get a takedown · 0/1');
    expect(first.line({ ...s, score: 2 }, 258)).toBe('Takedown goal reached');
  });
});

function person(clientId: number): RoyalePerson {
  return {
    clientId,
    owner: clientId,
    name: `p${clientId}`,
    guest: true,
    pick: { championId: 'dain', sigils: ['riftstep', 'mend'], skin: 0 },
  };
}

function finish(sim: Sim, killer: Unit, victim: Unit) {
  killer.pos = { ...victim.pos };
  const ctx = (sim as unknown as { ctx(): CombatCtx }).ctx();
  dealDamage(ctx, killer.id, victim, victim.maxHp * 10, 'true');
}

it('takes a real first death through server, mirror, return pick, safe landing and private payback', () => {
  const match = new RoyaleMatch(
    1,
    21,
    'respawn',
    [person(1), person(2)],
    royaleFactory(loadPlanet),
    8,
  );
  const sim = match.sim as unknown as Sim;
  const self = match.players.get(1)!;
  const other = match.players.get(2)!;
  const a = sim.units.get(self.unitId)!;
  const b = sim.units.get(other.unitId)!;
  for (const u of sim.units.values()) {
    sim.detachPolicy(u.id);
    u.holding = true;
  }
  while (sim.time < DROP_S + 4) match.tick();
  const sent = vi.fn();
  const client = new ClientWorld((msg) => {
    if (msg.t === 'drop') {
      sent(msg);
      match.pickDrop(1, msg.x, msg.y, msg.z);
    }
  }, sim.map);
  client.applyServer({
    t: 'match_start',
    selfUnitId: a.id,
    team: self.team,
    teams: 8,
    royale: { v: 'respawn', seats: 8 },
  });
  const snap = () => client.applyServer(match.snapshotFor(1)!);
  snap();
  finish(sim, b, a);
  match.tick();
  expect(a.dead).toBe(true);
  for (let i = 0; i < 20; i++) match.tick();
  snap();
  const rematch = new BurrReturn();
  expect(rematch.offer(client, a.id, true)).toMatchObject({
    id: b.id,
    phase: 'ready',
    seconds: 59,
  });
  expect(rematch.choose(client, a.id, true, b.id)).toBe(true);
  expect(sent).toHaveBeenCalledTimes(1);
  expect(self.stats.recovery?.report()).toMatchObject({ picked: true, window: 'waiting' });
  match.tick();
  snap();
  expect(rematch.offer(client, a.id, true)?.phase).toBe('set');
  const pick = sim.royale!.respawnPicks.get(a.id)!;
  expect(dist(pick, b.pos)).toBeLessThan(0.03);
  for (let i = 0; i < RESPAWN_S * 20 && a.dead; i++) match.tick();
  expect(a.dead).toBe(false);
  expect(dist(a.pos, b.pos)).toBeGreaterThanOrEqual(RETURN_CLEAR_M);
  expect(dist(a.pos, b.pos)).toBeLessThan(15);
  expect(sim.royale!.respawnPicks.has(a.id)).toBe(false);
  expect(self.stats.recovery?.report()).toMatchObject({ window: 'short', order: false });
  for (let i = 0; i < 82; i++) match.tick();
  finish(sim, a, b);
  match.tick();
  const personal = match.snapshotFor(1) as Snap;
  const observer = match.snapshotFor(2) as Snap;
  const own = personal.events.filter((e) => e.e === 'contact' && e.cue === 'revenge');
  expect(self.stats.recovery?.report()).toMatchObject({ hit: true, rival: true });
  expect(own).toEqual([{ e: 'contact', cue: 'revenge', targetId: b.id }]);
  expect(observer.events.some((e) => e.e === 'contact' && e.cue === 'revenge')).toBe(false);
  expect(sim.royale!.scores.get(a.id)).toBeGreaterThanOrEqual(2);
  expect(sim.royale!.burrs.has(a.id)).toBe(false);
  const feedback = new DuelFeedback().step(
    sim.time,
    false,
    personal.events.filter((e) => e.e === 'contact'),
    b.id,
  );
  expect(feedback?.text).toBe('Revenge · 2× score');
});

// Keep the fall identical on all runs. The other 49 seats keep their
// policies, so the carrier can cross a wall, get away or be taken down.
function returnExchange(seed: number, selected: boolean, walk: boolean) {
  const match = new RoyaleMatch(1, seed, 'respawn', [person(1)], royaleFactory(loadPlanet), 50);
  const sim = match.sim as unknown as Sim;
  const self = match.players.get(1)!;
  const a = sim.units.get(self.unitId)!;
  while (sim.time < DROP_S + 2) match.tick();
  const b = [...sim.units.values()]
    .filter((u) => u.kind === 'champion' && u.id !== a.id && !u.dead)
    .sort((x, y) => dist(a.pos, x.pos) - dist(a.pos, y.pos))[0]!;
  const planet = loadPlanet();
  let drops = 0;
  let moves = 0;
  const client = new ClientWorld(
    (msg) => {
      if (msg.t === 'move') moves++;
      if (msg.t !== 'drop') return match.handleCommand(1, msg);
      drops++;
      match.pickDrop(1, msg.x, msg.y, msg.z);
    },
    sim.map,
    { ground: planet.ground(), pads: planet.layout.pads },
    () => sim.time * 1000,
  );
  client.applyServer({
    t: 'match_start',
    selfUnitId: a.id,
    team: self.team,
    teams: 50,
    royale: { v: 'respawn', seats: 50 },
  });
  const ctx = (sim as unknown as { ctx(): CombatCtx }).ctx();
  dealDamage(ctx, b.id, a, a.maxHp * 10, 'true');
  for (let tick = 1; tick <= 21; tick++) match.tick();
  client.applyServer(match.snapshotFor(1)!);
  const back = new BurrReturn();
  const offer = back.offer(client, a.id, true);
  if (offer?.phase !== 'ready') {
    const r = client.royaleView()!;
    if (!client.units.get(a.id)?.dead) return 'alive';
    if (!r.bu) return 'no mark';
    if (!r.bu.at) return 'no carrier location';
    return offer?.phase ?? 'offer unavailable';
  }
  expect(offer.id).toBe(b.id);
  if (selected) {
    expect(back.choose(client, a.id, true, offer.id)).toBe(true);
    expect(sim.royale!.respawnPicks.has(a.id)).toBe(true);
  }
  for (let i = 0; i < 100 && a.dead; i++) match.tick();
  expect(a.dead).toBe(false);
  const result = {
    seed,
    walk: null as ReturnType<typeof returnWalk>,
    clickAt: Infinity,
    hitAt: Infinity,
    cacheAt: Infinity,
    caches: 0,
    requestedCache: false,
    champion: a.championId,
    distance: b.dead ? null : dist(a.pos, b.pos),
    visible: false,
    visibleAtOne: false,
    seen: false,
    available: false,
    ordered: false,
    closeForQ: false,
    lost: false,
    rivalFell: b.dead,
    fell: false,
    dealt: 0,
    taken: 0,
    dealtRival: 0,
    takenRival: 0,
    directRival: false,
    revenge: false,
  };
  const guide = new OpeningDuel();
  let next = TICK_RATE;
  // Authoritative positions and events are for reporting only. All orders
  // use the client's own snapshot, including the public cache or private mark.
  for (let tick = 0; tick <= 10 * TICK_RATE; tick++) {
    const events = tick === 0 ? [] : match.tick();
    const snap = match.snapshotFor(1, events) as Snap;
    client.applyServer(snap);
    for (const e of events) {
      if (e.type === 'royale_cache' && e.unitId === a.id) {
        result.caches++;
        result.cacheAt = Math.min(result.cacheAt, tick / TICK_RATE);
        result.requestedCache ||= result.walk?.kind === 'cache' && result.walk.id === e.cacheId;
      }
      if (e.type !== 'damage' || e.sourceId === e.targetId) continue;
      const hp = e.amount - (e.overkill ?? 0);
      if (e.sourceId === a.id && sim.units.get(e.targetId)?.kind === 'champion') {
        result.dealt += hp;
        if (hp > 0 && (e.strike || e.q)) result.hitAt = Math.min(result.hitAt, tick / TICK_RATE);
        if (e.targetId === b.id) {
          result.dealtRival += hp;
          if (hp > 0 && (e.strike || e.q)) result.directRival = true;
        }
      }
      if (e.targetId === a.id && sim.units.get(e.sourceId)?.kind === 'champion') {
        result.taken += hp;
        if (e.sourceId === b.id) result.takenRival += hp;
      }
    }
    result.revenge ||= snap.events.some((e) => e.e === 'contact' && e.cue === 'revenge');
    const me = client.units.get(a.id)!;
    result.rivalFell ||= b.dead;
    result.fell ||= me.dead;
    if (result.fell) continue;
    const visible = client.isVisible(me.team, offer.id) && !client.units.get(offer.id)?.dead;
    if (tick === 0) result.visible = visible;
    if (tick === TICK_RATE) result.visibleAtOne = visible;
    result.seen ||= visible;
    result.lost ||= result.ordered && !visible;
    if (tick >= TICK_RATE) result.available ||= availableFoe(client, me, offer.id);
    guide.step(
      client,
      me,
      client.time - DROP_S,
      snap.events.filter((e) => e.e === 'dmg'),
      snap.events.filter((e) => e.e === 'death'),
      'mouse',
      back.target(client, me.id),
    );
    const frame = guide.frame;
    if (tick < next || tick === 10 * TICK_RATE) continue;
    if (!frame) {
      // One voluntary walk, only while still looking for a first order.
      // A new foe can interrupt the walk after the same 0.35 s delay.
      if (walk && next === TICK_RATE && tick <= 5 * TICK_RATE) {
        const option = returnWalk(client, me.id, selected);
        if (!option) continue;
        result.walk = option;
        result.clickAt = tick / TICK_RATE;
        const { at } = option;
        client.orderMove(me.id, at.x, at.z, at.y);
        next = tick + Math.round(0.35 * TICK_RATE);
      }
      continue;
    }
    if (frame.need === 'done') continue;
    const foe = client.units.get(frame.targetId)!;
    if (!availableFoe(client, me, foe.id)) throw new Error('Unseen or protected target');
    if (frame.qReady) client.castAbility(me.id, 'Q', foe.pos);
    else if (me.attackTargetId !== foe.id) client.orderAttack(me.id, foe.id);
    else continue;
    result.ordered ||= foe.id === offer.id;
    result.closeForQ ||= foe.id === offer.id && frame.qReady;
    next = tick + Math.round(0.35 * TICK_RATE);
  }
  expect(drops).toBe(Number(selected));
  expect(moves).toBe(Number(result.walk !== null));
  return result;
}

type Exchange = Exclude<ReturnType<typeof returnExchange>, string>;

function missed(r: Exchange) {
  if (r.distance === null) return 'already dead';
  if (r.rivalFell) return 'rival fell';
  if (r.fell) return 'fell';
  if (!r.seen) return 'never visible';
  if (!r.available) return 'no target after 1s';
  if (!r.ordered) return 'other focus';
  if (r.lost) return 'lost sight';
  return r.closeForQ ? 'Q attempted' : 'chase';
}

function exchangeReport(runs: Exchange[]) {
  const count = (test: (r: Exchange) => boolean) => runs.filter(test).length;
  const firstUseful = (r: Exchange) => Math.min(r.cacheAt, r.hitAt);
  const by = (time: number) => ({
    hit: count((r) => r.hitAt <= time),
    cache: count((r) => r.cacheAt <= time),
    useful: count((r) => firstUseful(r) <= time),
  });
  const median = (get: (r: Exchange) => number) => {
    const times = runs
      .map(get)
      .filter(Number.isFinite)
      .sort((a, b) => a - b);
    if (!times.length) return null;
    const middle = Math.floor(times.length / 2);
    return (times[middle]! + times[Math.floor((times.length - 1) / 2)]!) / 2;
  };
  const damage = (key: 'dealt' | 'taken' | 'dealtRival' | 'takenRival') => ({
    runs: count((r) => r[key] > 0),
    mean: Math.round(runs.reduce((sum, r) => sum + r[key], 0) / runs.length),
  });
  const misses: Record<string, number> = {};
  for (const r of runs) if (!r.dealtRival) misses[missed(r)] = (misses[missed(r)] ?? 0) + 1;
  const worst = runs.reduce((a, b) => ((a.distance ?? -1) >= (b.distance ?? -1) ? a : b));
  return {
    walk: {
      rival: count((r) => r.walk?.kind === 'rival'),
      cache: count((r) => r.walk?.kind === 'cache'),
      openedTarget: count((r) => r.requestedCache),
      useful: count((r) => !!r.walk && firstUseful(r) <= 10),
    },
    by5: by(5),
    by10: by(10),
    caches: runs.reduce((sum, r) => sum + r.caches, 0),
    medians: {
      click: median((r) => r.clickAt),
      hit: median((r) => r.hitAt),
      cache: median((r) => r.cacheAt),
      useful: median(firstUseful),
    },
    near: count((r) => r.distance !== null && r.distance < 15),
    over20: count((r) => r.distance !== null && r.distance > 20),
    over30: count((r) => r.distance !== null && r.distance > 30),
    worst:
      worst.distance === null ? null : { seed: worst.seed, meters: +worst.distance.toFixed(2) },
    visible: count((r) => r.visible),
    visibleAtOne: count((r) => r.visibleAtOne),
    seen: count((r) => r.seen),
    available: count((r) => r.available),
    ordered: count((r) => r.ordered),
    dealt: damage('dealt'),
    taken: damage('taken'),
    dealtRival: damage('dealtRival'),
    takenRival: damage('takenRival'),
    directRival: count((r) => r.directRival),
    both: count((r) => r.dealtRival > 0 && r.takenRival > 0),
    revenge: count((r) => r.revenge),
    fell: count((r) => r.fell),
    misses,
  };
}

if (process.env.COL_RETURN_BENCH === '1') {
  it('reports the distance, sight, combat and caches with and without a return walk', () => {
    const defaults: Exchange[] = [];
    const chosen: Exchange[] = [];
    const defaultWalk: Exchange[] = [];
    const chosenWalk: Exchange[] = [];
    const excluded: Record<number, string> = {};
    for (let seed = 1; seed <= 40; seed++) {
      // Only a missing opportunity at tap time excludes the whole set.
      // Keep failures after the tap and runs without a walk in the comparison.
      const baseline = returnExchange(seed, false, false);
      if (typeof baseline === 'string') {
        excluded[seed] = baseline;
        continue;
      }
      defaults.push(baseline);
      for (const [selected, walk, group] of [
        [true, false, chosen],
        [false, true, defaultWalk],
        [true, true, chosenWalk],
      ] as const) {
        const run = returnExchange(seed, selected, walk);
        if (typeof run === 'string')
          throw new Error(`Seed ${seed} changed eligibility before the tap`);
        expect(run.champion).toBe(baseline.champion);
        group.push(run);
      }
    }
    console.log(
      JSON.stringify({ excluded, champions: [...new Set(defaults.map((r) => r.champion))] }),
    );
    for (const [first, last] of [
      [1, 20],
      [21, 40],
      [1, 40],
    ] as const) {
      const within = (r: Exchange) => r.seed >= first && r.seed <= last;
      const n = defaults.filter(within).length;
      expect(n).toBeGreaterThan(0);
      console.log(
        JSON.stringify({
          first,
          last,
          n,
          default: exchangeReport(defaults.filter(within)),
          defaultWalk: exchangeReport(defaultWalk.filter(within)),
          chosen: exchangeReport(chosen.filter(within)),
          chosenWalk: exchangeReport(chosenWalk.filter(within)),
        }),
      );
    }
  }, 240000);
}
