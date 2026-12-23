// The Snowfall (docs/design/snowfall.md; ADR 0037): the drifts on the Star
// Orchard, the snowball taken, held and thrown, the bots that take one, and
// the replay and the wire that carry it.

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildSnapshot } from '../server/snapshot';
import { starOrchard } from '../server/star_orchard';
import { ClientWorld } from '../src/net/client_world';
import type { ServerMsg } from '../src/net/protocol';
import {
  buildMatchSim,
  buildRecordSim,
  orchardSim,
  REPLAY_VERSION,
  type ReplayPick,
  type ReplayRecord,
} from '../src/net/replay';
import { SNOW_FROM, SNOW_UNTIL, snowsOn } from '../src/net/snow_days';
import { fogDimShader } from '../src/render/fog_dim';
import { FIELD_CELLS, snowDepth, snowField, snowShader } from '../src/render/snow_cover';
import { heapGeometry, PILE, packedBall } from '../src/render/snow_drift';
import { Snowfall } from '../src/render/snowfall';
import {
  DRIFT_ALONG,
  DRIFT_REFILL_S,
  SNOWBALL_BASE,
  SNOWBALL_HELD_S,
  SNOWBALL_PER_LEVEL,
  SNOWBALL_RANGE,
  SNOWBALL_VFX,
} from '../src/sim/content/snowfall';
import { buildObservation } from '../src/sim/observe';
import type { SlotContext } from '../src/sim/playbook/micro';
import { takeSnow } from '../src/sim/playbook/snow';
import type { Sim } from '../src/sim/sim';
import { fullDrifts, snowballOf } from '../src/sim/snowfall';
import { DT } from '../src/sim/types';
import { SNOWBALL_LINE, SnowLine } from '../src/ui/snow_line';

const PICKS: ReplayPick[] = [0, 0, 0, 0, 0, 1, 1, 1, 1, 1].map((team, i) => ({
  name: `b${i}`,
  team: team as 0 | 1,
  championId: ['dain', 'vesk', 'elowen', 'torv', 'sylra'][i % 5]!,
  sigils: ['mend', 'riftstep'],
  bot: 'laner',
}));

const snowy = (): Sim => orchardSim(starOrchard(), 7, undefined, true);
const run = (sim: Sim, seconds: number): void => {
  for (let i = 0; i < Math.round(seconds / DT); i++) sim.tick();
};
const bolts = (sim: Sim) => [...sim.projectiles.values()].filter((p) => p.vfx === SNOWBALL_VFX);

describe('the Snowfall', () => {
  it('tells the player once what throws a snowball', () => {
    const line = new SnowLine();
    expect(line.step(false)).toBeNull();
    expect(line.step(true)).toBe(SNOWBALL_LINE);
    expect(line.step(true)).toBeNull();
    expect(line.step(false)).toBeNull();
    expect(line.step(true)).toBeNull();
  });

  it('whitens what faces the sky and leaves what glows bare', () => {
    const named = (name: string) => Object.assign(new THREE.MeshStandardMaterial(), { name });
    expect(snowDepth(named('WEB | web_floor_1 | Limestone'))).toBeGreaterThan(0);
    expect(snowDepth(named('WEB | web_floor_1 | coeur saphir du sanctum'))).toBe(0);
    expect(snowDepth(Object.assign(named('glass'), { transparent: true }))).toBe(0);
    const { vertexShader, fragmentShader } = THREE.ShaderLib.standard;
    const shader = { vertexShader, fragmentShader };
    expect(snowShader(shader)).toBe(true);
    expect(shader.fragmentShader.indexOf('colSnowDepth')).toBeLessThan(
      shader.fragmentShader.indexOf('#include <lights_physical_fragment>'),
    );
    // The fog still finds its own places after it.
    expect(fogDimShader(shader)).toBe(true);
    expect(snowShader({ vertexShader: '', fragmentShader: '' })).toBe(false);
  });

  it('reads its snow once a pixel, off a picture that repeats without a seam', () => {
    const { vertexShader, fragmentShader } = THREE.ShaderLib.standard;
    const shader = { vertexShader, fragmentShader };
    snowShader(shader);
    expect(shader.fragmentShader.split('texture2D( colSnowField').length - 1).toBe(1);
    const field = snowField();
    const at = (i: number, j: number, c: number) =>
      field[((j % FIELD_CELLS) * FIELD_CELLS + (i % FIELD_CELLS)) * 2 + c]!;
    let inside = 0;
    let edge = 0;
    for (let j = 0; j < FIELD_CELLS; j++) {
      edge = Math.max(edge, Math.abs(at(FIELD_CELLS, j, 0) - at(FIELD_CELLS - 1, j, 0)));
      for (let i = 1; i < FIELD_CELLS; i++) {
        inside = Math.max(inside, Math.abs(at(i, j, 0) - at(i - 1, j, 0)));
      }
    }
    expect(edge).toBeLessThanOrEqual(inside);
    // Bare places and snowed ones both.
    expect(Math.min(...field.filter((_, k) => k % 2 === 0))).toBeLessThan(0.3 * 255);
    expect(Math.max(...field.filter((_, k) => k % 2 === 0))).toBeGreaterThan(0.6 * 255);
  });

  it('snows on its days alone, both ends included', () => {
    expect(snowsOn(new Date(`${SNOW_FROM}T00:00:00Z`))).toBe(true);
    expect(snowsOn(new Date(`${SNOW_UNTIL}T23:59:59Z`))).toBe(true);
    expect(snowsOn(new Date('2026-12-22T23:59:59Z'))).toBe(false);
    expect(snowsOn(new Date('2027-01-07T00:00:00Z'))).toBe(false);
  });

  it('lays no drift unless the host asks, and none reaches the bots', () => {
    const sim = orchardSim(starOrchard(), 7);
    const u = sim.addChampion(0, undefined, 'dain');
    expect(sim.snowDrifts()).toBeNull();
    expect(buildObservation(sim, u.id)?.snow).toBeUndefined();
  });

  it('lays its drifts on open ground, one team facing the mirror of the other', () => {
    const sim = snowy();
    const drifts = sim.snowDrifts()!;
    expect(drifts).toHaveLength(3 * DRIFT_ALONG.length);
    for (const d of drifts) {
      expect(d.full).toBe(true);
      const open = sim.nav.nearestWalkable(d.x, d.z)!;
      expect(Math.hypot(open.x - d.x, open.z - d.z)).toBeLessThan(0.5);
    }
    // As far from each Sanctum, team for team, within a stride.
    const reach = (team: number): number[] => {
      const s = sim.map.sanctums.find((x) => x.team === team)!;
      return drifts.map((d) => Math.hypot(d.x - s.x, d.z - s.z)).sort((a, b) => a - b);
    };
    const other = reach(1);
    reach(0).forEach((d, i) => {
      expect(Math.abs(d - other[i]!)).toBeLessThan(2.5);
    });
  });

  it('gives a snowball to whoever walks over a drift, then fills again', () => {
    const sim = snowy();
    const spot = sim.drifts![1]!;
    const u = sim.addChampion(0, { x: spot.x, z: spot.z }, 'dain');
    sim.tick();
    expect(snowballOf(u, sim.time)).not.toBeNull();
    expect(sim.snowDrifts()![1]!.full).toBe(false);
    // Hands full: the drift that fills under it stays.
    run(sim, DRIFT_REFILL_S + 0.2);
    expect(sim.snowDrifts()![1]!.full).toBe(true);
    // It melts in the hand, and the drift gives another.
    run(sim, SNOWBALL_HELD_S - DRIFT_REFILL_S);
    expect(sim.snowDrifts()![1]!.full).toBe(false);
  });

  it('gives a drift to one champion, the nearest', () => {
    const sim = snowy();
    const spot = sim.drifts![1]!;
    const far = sim.addChampion(0, { x: spot.x + 1, z: spot.z }, 'dain');
    const near = sim.addChampion(1, { x: spot.x + 0.4, z: spot.z }, 'torv');
    sim.tick();
    expect(snowballOf(near, sim.time)).not.toBeNull();
    expect(snowballOf(far, sim.time)).toBeNull();
  });

  it('flies at the enemy champion attacked, from past a melee reach, hurts and slows', () => {
    const sim = snowy();
    const spot = sim.drifts![1]!;
    const u = sim.addChampion(0, { x: spot.x, z: spot.z }, 'dain');
    const foe = sim.addChampion(1, { x: spot.x + SNOWBALL_RANGE - 1, z: spot.z }, 'vesk');
    sim.tick();
    expect(bolts(sim)).toHaveLength(0);
    sim.orderAttack(u.id, foe.id);
    sim.tick();
    expect(bolts(sim)).toHaveLength(1);
    // Neither a spell nor an attack, so no passive answers it.
    expect(bolts(sim)[0]!.via).toBe('other');
    expect(snowballOf(u, sim.time)).toBeNull();
    const before = foe.hp;
    for (let i = 0; i < 40 && bolts(sim).length > 0; i++) sim.tick();
    const lost = before - foe.hp;
    expect(lost).toBeGreaterThan(0);
    expect(lost).toBeLessThanOrEqual(SNOWBALL_BASE + SNOWBALL_PER_LEVEL * u.level + 1);
    expect(foe.statuses.some((s) => s.kind === 'slow')).toBe(true);
  });

  it('stays in the hand against a foe out of its flight', () => {
    const sim = snowy();
    const spot = sim.drifts![1]!;
    const u = sim.addChampion(0, { x: spot.x, z: spot.z }, 'dain');
    const foe = sim.addChampion(1, { x: spot.x + SNOWBALL_RANGE + 3, z: spot.z }, 'vesk');
    sim.tick();
    u.attackTargetId = foe.id;
    sim.tick();
    expect(bolts(sim)).toHaveLength(0);
    expect(snowballOf(u, sim.time)).not.toBeNull();
  });

  it('is played by the house bots: they take snow and throw it', () => {
    const { sim } = buildMatchSim(starOrchard(), 11, PICKS, [], true);
    let taken = 0;
    const thrown = new Set<number>();
    const held = new Set<number>();
    for (let i = 0; i < 180 / DT; i++) {
      sim.tick();
      for (const u of sim.units.values()) {
        if (u.kind !== 'champion') continue;
        const has = snowballOf(u, sim.time) !== null;
        if (has && !held.has(u.id)) taken++;
        if (has) held.add(u.id);
        else held.delete(u.id);
      }
      for (const b of bolts(sim)) thrown.add(b.id);
    }
    expect(taken).toBeGreaterThan(10);
    expect(thrown.size).toBeGreaterThan(5);
  }, 60_000);

  it('is left alone by a bot with an order, a wound or a camp beside it', () => {
    const s = { x: 0, z: 0, hpFrac: 1, recalling: false };
    const ctx = (self: object = {}, enemies: object[] = []): SlotContext =>
      ({
        s: { ...s, ...self },
        obs: { time: 10, snow: { held: false, drifts: [{ x: 4, z: 0, full: true }] } },
        enemies,
        enemyChampions: enemies.filter((e) => (e as { kind: string }).kind === 'champion'),
        inTowerReach: () => false,
      }) as unknown as SlotContext;
    expect(takeSnow(ctx())).toEqual({ kind: 'move', x: 4, z: 0 });
    expect(takeSnow(ctx({ coachOrder: { kind: 'defend' } }))).toBeNull();
    expect(takeSnow(ctx({ hpFrac: 0.6 }))).toBeNull();
    for (const kind of ['camp', 'creature', 'warden', 'champion'])
      expect(takeSnow(ctx({}, [{ kind, x: 5, z: 0 }]))).toBeNull();
    expect(takeSnow(ctx({}, [{ kind: 'minion', x: 5, z: 0 }]))).not.toBeNull();
  });

  it('replays alike from its record, and from a checkpoint in the middle', () => {
    const live = buildMatchSim(starOrchard(), 5, PICKS, [], true).sim;
    const rec = { v: REPLAY_VERSION, seed: 5, picks: PICKS, events: [], ticks: 0, snow: true };
    const kept = JSON.parse(JSON.stringify(rec)) as ReplayRecord;
    const again = buildRecordSim(starOrchard(), kept).sim;
    const { snow: _snow, ...before } = kept;
    expect(buildRecordSim(starOrchard(), before).sim.snowDrifts()).toBeNull();
    run(live, 60);
    run(again, 60);
    const mid = again.snapshot();
    run(live, 40);
    run(again, 40);
    expect(again.checksum()).toBe(live.checksum());
    again.restore(mid);
    run(again, 40);
    expect(again.checksum()).toBe(live.checksum());
    expect(again.drifts).toEqual(live.drifts);
  }, 60_000);

  it('reaches a player: where the drifts lie, which are full, and who holds a ball', () => {
    const sim = snowy();
    const spot = sim.drifts![2]!;
    const u = sim.addChampion(0, { x: spot.x, z: spot.z }, 'dain');
    sim.tick();
    expect(fullDrifts(sim.drifts!, sim.time) & 4).toBe(0);
    const world = new ClientWorld(() => {}, sim.map);
    world.applyServer({
      t: 'match_start',
      selfUnitId: u.id,
      team: 0,
      snow: sim.drifts!.flatMap((d) => [d.x, d.z]),
    });
    expect(world.snowDrifts()?.every((d) => d.full)).toBe(true);
    const snap: ServerMsg = buildSnapshot(sim, 0, u.id, new Set(), []);
    world.applyServer(JSON.parse(JSON.stringify(snap)));
    expect(world.snowDrifts()).toEqual(sim.snowDrifts());
    expect(world.units.get(u.id)?.statuses.some((s) => s.kind === 'snowball')).toBe(true);
  });
});

describe('the drift as it is drawn', () => {
  it('is uneven, whole, and lies on the ground with its balls sunk in it', () => {
    for (const g of [heapGeometry(), packedBall()]) {
      g.computeBoundingBox();
      for (const name of ['position', 'normal', 'color']) {
        expect(Array.from(g.getAttribute(name).array).every(Number.isFinite), name).toBe(true);
      }
    }
    const heap = heapGeometry().getAttribute('position');
    const reach: number[] = [];
    for (let i = heap.count - 40; i < heap.count; i++) {
      expect(heap.getY(i)).toBeLessThan(0);
      reach.push(Math.hypot(heap.getX(i), heap.getZ(i)));
    }
    expect(Math.max(...reach) - Math.min(...reach)).toBeGreaterThan(0.2);
    // Every ball but the one on top touches the heap under it.
    for (const [x, y, z, r] of PILE.slice(0, -1)) {
      let under = Number.NEGATIVE_INFINITY;
      for (let i = 0; i < heap.count; i++) {
        if (Math.hypot(heap.getX(i) - x, heap.getZ(i) - z) < 0.12) {
          under = Math.max(under, heap.getY(i));
        }
      }
      expect(y - r).toBeLessThan(under);
    }
  });
});

describe('the drifts in view', () => {
  const drifts = [
    { x: 20, z: 20, full: true },
    { x: 26, z: 22, full: true },
    { x: 160, z: 160, full: true },
  ];
  const stage = () => {
    const fall = new Snowfall(drifts, () => 0);
    const [, heaps, balls, held] = fall.group.children as [
      THREE.Points,
      THREE.InstancedMesh,
      THREE.InstancedMesh,
      THREE.InstancedMesh,
    ];
    const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 500);
    const lookAt = (x: number, z: number): void => {
      camera.position.set(x, 20, z + 14);
      camera.lookAt(x, 0, z);
      fall.look(camera);
    };
    const step = (views = drifts, seconds = 0): void =>
      fall.update(seconds, views, { x: 20, z: 20 }, [], { lean: false, pixels: 800, now: 0 });
    return { fall, heaps, balls, held, lookAt, step };
  };
  const places = (m: THREE.InstancedMesh): number[] => {
    const at = new THREE.Matrix4();
    return Array.from({ length: m.count }, (_, i) => {
      m.getMatrixAt(i, at);
      return at.elements[12]!;
    });
  };

  it('are the only ones drawn, each with its balls and its own grain', () => {
    const { heaps, balls, held, lookAt, step } = stage();
    step();
    lookAt(22, 20);
    expect(places(heaps)).toEqual([20, 26]);
    expect(balls.count).toBe(2 * PILE.length);
    expect(held.count).toBe(0);
    lookAt(160, 160);
    expect(places(heaps)).toEqual([160]);
    expect(balls.count).toBe(PILE.length);
    // Its grain is the same whatever its rank among the ones drawn.
    expect(heaps.geometry.getAttribute('grainSlot').getX(0)).toBe(2);
    expect(balls.geometry.getAttribute('grainSlot').getX(0)).toBe(2 * PILE.length);
    lookAt(90, 90);
    expect(heaps.count + balls.count).toBe(0);
  });

  it('lose their balls when taken and keep the heap', () => {
    const { heaps, balls, lookAt, step } = stage();
    step();
    lookAt(22, 20);
    const taken = drifts.map((d, i) => ({ ...d, full: i !== 0 }));
    step(taken, 1);
    lookAt(22, 20);
    expect(heaps.count).toBe(2);
    expect(balls.count).toBe(PILE.length);
  });
});
