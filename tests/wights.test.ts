// The Siltwights (docs/design/sabran.md, ADR 0038), through the Sim: the
// knock, the cap and the Mourners, the map's budget, whose a blow is, the
// towers, the leash, falling with their summoner, the wire and the replay.

import { describe, expect, it } from 'vitest';
import { unitRecord } from '../server/snapshot';
import { dealDamage } from '../src/sim/combat/damage';
import { CHAMPION_LIST, UNRELEASED_CHAMPIONS } from '../src/sim/content/champions';
import { SILTWIGHTS } from '../src/sim/content/wights';
import { dist } from '../src/sim/geo';
import { buildObservation } from '../src/sim/observe';
import { startRecall } from '../src/sim/recall';
import { Sim } from '../src/sim/sim';
import type { CombatCtx } from '../src/sim/sim_context';
import type { TeamId, Vec2 } from '../src/sim/types';
import { createMinion, createTower, type Unit } from '../src/sim/unit';
import { rise, wightsOf } from '../src/sim/wights/rise';

const C: Vec2 = { x: 75, z: 75 };

const ctxOf = (sim: Sim): CombatCtx => (sim as unknown as { ctx(): CombatCtx }).ctx();

function arena(seed = 43): { sim: Sim; s: Unit } {
  const sim = new Sim(seed);
  const s = sim.addChampion(0 as TeamId, C, 'sabran');
  return { sim, s };
}

function ticks(sim: Sim, n: number): void {
  for (let i = 0; i < n; i++) sim.tick();
}

const seconds = (sim: Sim, n: number): void => ticks(sim, Math.round(n * 20));

const dead = (sim: Sim, ownerId: number): Unit[] => wightsOf(ctxOf(sim), ownerId);

function minion(sim: Sim, team: number, at: Vec2): Unit {
  const id = ctxOf(sim).allocId();
  const m = createMinion(id, team as TeamId, 'melee', 'mid', at);
  m.moveSpeed = 0;
  sim.units.set(id, m);
  return m;
}

// Raises `n` bodies at the summoner's side, at once.
function raise(sim: Sim, s: Unit, n: number): void {
  for (let i = 0; i < n; i++) rise(ctxOf(sim), s, { x: s.pos.x + 1, z: s.pos.z });
}

describe('the release switch', () => {
  it('keeps Sabran off the roster while it is built', () => {
    expect(CHAMPION_LIST.some((c) => c.id === 'sabran')).toBe(false);
    expect(UNRELEASED_CHAMPIONS.sabran?.released).toBe(false);
  });
});

describe('the knock', () => {
  it('raises one every 5 seconds out of a fight, and stops at 4', () => {
    const { sim, s } = arena();
    seconds(sim, 0.2);
    expect(dead(sim, s.id)).toHaveLength(1);
    seconds(sim, 5);
    expect(dead(sim, s.id)).toHaveLength(2);
    seconds(sim, 30);
    expect(dead(sim, s.id)).toHaveLength(SILTWIGHTS.knock.idleBelow);
  });

  it('raises one every 2 seconds in a fight, past the 4', () => {
    const { sim, s } = arena();
    for (let i = 0; i < 100; i++) {
      s.lastDealtDamageAt = sim.time;
      sim.tick();
    }
    expect(dead(sim, s.id).length).toBeGreaterThanOrEqual(3);
    for (let i = 0; i < 200; i++) {
      s.lastDealtDamageAt = sim.time;
      sim.tick();
    }
    expect(dead(sim, s.id).length).toBeGreaterThan(SILTWIGHTS.knock.idleBelow);
  });

  it('adds a rise for a unit that falls near, three for a champion', () => {
    const { sim, s } = arena();
    seconds(sim, 0.2);
    const near = minion(sim, 1, { x: 78, z: 79 });
    const ally = minion(sim, 0, { x: 72, z: 79 });
    const champ = sim.addChampion(1 as TeamId, { x: 70, z: 75 }, 'torv');
    const ctx = ctxOf(sim);
    dealDamage(ctx, 0, near, 9999, 'true');
    dealDamage(ctx, 0, ally, 9999, 'true');
    dealDamage(ctx, 0, champ, 99999, 'true');
    sim.tick();
    expect(s.pack?.owed).toBe(1 + 1 + SILTWIGHTS.fed.champion);
  });

  it('owes nothing for a fall out of reach', () => {
    const { sim, s } = arena();
    const far = minion(sim, 1, { x: 90, z: 75 });
    dealDamage(ctxOf(sim), 0, far, 9999, 'true');
    sim.tick();
    expect(s.pack?.owed).toBe(0);
  });

  it('waits while Sabran is stunned', () => {
    const { sim, s } = arena();
    s.statuses.push({ kind: 'stun', until: 3 });
    seconds(sim, 2);
    expect(dead(sim, s.id)).toHaveLength(0);
    seconds(sim, 1.2);
    expect(dead(sim, s.id)).toHaveLength(1);
  });

  it('opens the ground ahead, drawn for who sees it and read by no bot', () => {
    const { sim, s } = arena();
    sim.tick();
    const scar = [...sim.zones.values()].find((z) => z.vfx === 'sabran_P');
    expect(scar?.drawnOnly).toBe(true);
    expect(dist(scar!.pos, s.pos)).toBeCloseTo(SILTWIGHTS.knock.ahead, 1);
    const foe = sim.addChampion(1 as TeamId, { x: 78, z: 75 }, 'torv');
    sim.tick();
    const seen = buildObservation(sim, foe.id)!;
    expect([...sim.zones.values()].some((z) => sim.zoneSeen(foe.team, z))).toBe(true);
    expect(seen.zones).toHaveLength(0);
  });
});

describe('the pack', () => {
  it('holds 16, the next going into the oldest plain body as a Mourner', () => {
    const { sim, s } = arena();
    raise(sim, s, SILTWIGHTS.cap);
    const first = dead(sim, s.id)[0]!;
    const hp = first.maxHp;
    expect(first.mourner).toBe(false);
    raise(sim, s, 1);
    expect(dead(sim, s.id)).toHaveLength(SILTWIGHTS.cap);
    expect(first.mourner).toBe(true);
    expect(first.maxHp).toBeCloseTo(hp * 2);
    expect(first.hp).toBeCloseTo(hp * 2);
    expect(first.radius).toBeCloseTo(SILTWIGHTS.radius * 1.5);
    expect(first.stats.ad).toBeCloseTo(SILTWIGHTS.strike.base * 2);
    // All Mourners: the rise is lost.
    raise(sim, s, SILTWIGHTS.cap + 3);
    expect(dead(sim, s.id)).toHaveLength(SILTWIGHTS.cap);
    expect(dead(sim, s.id).every((w) => w.mourner)).toBe(true);
    expect(first.maxHp).toBeCloseTo(hp * 2);
  });

  it('shares the map budget of 96', () => {
    const sim = new Sim(5);
    const summoners = Array.from({ length: 7 }, (_, i) =>
      sim.addChampion((i % 2) as TeamId, { x: 40 + i * 9, z: 75 }, 'sabran'),
    );
    for (const s of summoners) raise(sim, s, SILTWIGHTS.cap);
    const all = [...sim.units.values()].filter((u) => u.kind === 'wight');
    expect(all).toHaveLength(SILTWIGHTS.mapCap);
    // The seventh had none standing when the map was full.
    expect(dead(sim, summoners[6]!.id)).toHaveLength(0);
  });

  it('grows with its summoner', () => {
    const { sim, s } = arena();
    raise(sim, s, 1);
    const w = dead(sim, s.id)[0]!;
    expect(w.maxHp).toBe(SILTWIGHTS.hp[0]);
    s.level = 18;
    seconds(sim, 0.3);
    expect(w.maxHp).toBe(SILTWIGHTS.hp[1]);
  });

  it("strikes the foe ahead with magic, and its kill is the summoner's", () => {
    const { sim, s } = arena();
    raise(sim, s, 6);
    const prey = minion(sim, 1, { x: 80, z: 75 });
    const gold = s.gold;
    seconds(sim, 15);
    expect(sim.units.has(prey.id)).toBe(false);
    expect(s.cs).toBe(1);
    expect(s.gold).toBeGreaterThan(gold);
  });

  it('gives a champion brought down by the dead to Sabran, as a takedown', () => {
    const { sim, s } = arena();
    const foe = sim.addChampion(1 as TeamId, { x: 79, z: 75 }, 'vesk');
    foe.holding = true;
    foe.hp = 30;
    raise(sim, s, 4);
    s.holding = true;
    seconds(sim, 6);
    expect(foe.dead).toBe(true);
    expect(s.kills).toBe(1);
  });

  it('keeps Sabran the assist on a champion another finishes', () => {
    const { sim, s } = arena();
    const ally = sim.addChampion(0 as TeamId, { x: 79, z: 80 }, 'torv');
    const foe = sim.addChampion(1 as TeamId, { x: 79, z: 75 }, 'vesk');
    raise(sim, s, 1);
    const w = dead(sim, s.id)[0]!;
    const ctx = ctxOf(sim);
    dealDamage(ctx, w.id, foe, 10, 'magic', 'attack');
    expect(foe.lastHitByChampion).toBe(0);
    dealDamage(ctx, ally.id, foe, 99999, 'true');
    sim.tick();
    expect(ally.kills).toBe(1);
    expect(s.assists).toBe(1);
  });

  it('falls with Sabran, giving no gold to anybody', () => {
    const { sim, s } = arena();
    raise(sim, s, 5);
    const foe = sim.addChampion(1 as TeamId, { x: 90, z: 90 }, 'torv');
    const gold = foe.gold;
    dealDamage(ctxOf(sim), foe.id, s, 99999, 'true');
    seconds(sim, 0.2);
    expect(dead(sim, s.id)).toHaveLength(0);
    expect(foe.gold - gold).toBeGreaterThanOrEqual(300);
    expect(foe.gold - gold).toBeLessThan(320);
  });

  it('crumbles when Sabran arrives home by recall', () => {
    const { sim, s } = arena();
    raise(sim, s, 5);
    const before = dead(sim, s.id).map((w) => w.id);
    startRecall(s, sim.time);
    seconds(sim, 8.2);
    for (const id of before) expect(sim.units.has(id)).toBe(false);
  });

  it('pays 5 gold for the last hit on one, and no experience', () => {
    const { sim, s } = arena();
    const foe = sim.addChampion(1 as TeamId, { x: 78, z: 75 }, 'torv');
    raise(sim, s, 1);
    const w = dead(sim, s.id)[0]!;
    const { gold, xp } = foe;
    dealDamage(ctxOf(sim), foe.id, w, 99999, 'true');
    sim.tick();
    expect(foe.gold - gold).toBeCloseTo(SILTWIGHTS.bounty, 0);
    expect(foe.xp).toBe(xp);
  });

  it('never goes past the leash, and crumbles when left far behind', () => {
    const { sim, s } = arena();
    raise(sim, s, 3);
    minion(sim, 1, { x: 93, z: 75 });
    seconds(sim, 8);
    for (const w of dead(sim, s.id)) expect(dist(w.pos, s.pos)).toBeLessThan(SILTWIGHTS.leash);
    s.pos = { x: 20, z: 20 };
    s.path = [];
    seconds(sim, 0.1);
    expect(dead(sim, s.id).every((w) => dist(w.pos, s.pos) < 5)).toBe(true);
  });

  it('walks with Sabran, ahead of it', () => {
    const { sim, s } = arena();
    raise(sim, s, 5);
    sim.orderMove(s.id, 92, 75);
    seconds(sim, 3);
    for (const w of dead(sim, s.id)) expect(dist(w.pos, s.pos)).toBeLessThan(8);
    seconds(sim, 6);
    const ahead = dead(sim, s.id).filter((w) => w.pos.x > s.pos.x);
    expect(ahead.length).toBeGreaterThanOrEqual(3);
  });

  it('leaves a champion for whatever stands nearer', () => {
    const { sim, s } = arena();
    s.holding = true;
    const wave = minion(sim, 1, { x: 80, z: 76 });
    sim.addChampion(1 as TeamId, { x: 79, z: 74 }, 'torv').holding = true;
    raise(sim, s, 2);
    seconds(sim, 1.5);
    expect(dead(sim, s.id).every((w) => w.wight!.preyId === wave.id)).toBe(true);
  });
});

describe('a tower and the dead', () => {
  function towerAt(sim: Sim, at: Vec2): Unit {
    const id = ctxOf(sim).allocId();
    const t = createTower(id, 1 as TeamId, at, { lane: 'mid', tier: 1 });
    sim.units.set(id, t);
    return t;
  }

  it('aims at the dead before the champion, one shot a plain body, one more beside', () => {
    const { sim, s } = arena();
    s.holding = true;
    raise(sim, s, 2);
    const tower = towerAt(sim, { x: 81, z: 75 });
    s.pack!.knockAt = 999;
    const [a, b] = dead(sim, s.id);
    a!.pos = { x: 77, z: 75 };
    b!.pos = { x: 77, z: 75.8 };
    a!.moveSpeed = 0;
    b!.moveSpeed = 0;
    const hp = s.hp;
    ticks(sim, 2);
    expect([a!.id, b!.id]).toContain(tower.attackTargetId);
    for (let i = 0; i < 40 && sim.units.has(a!.id); i++) sim.tick();
    ticks(sim, 10);
    expect(sim.units.has(a!.id)).toBe(false);
    expect(sim.units.has(b!.id)).toBe(false);
    expect(s.hp).toBe(hp);
  });

  it('needs two shots for a Mourner', () => {
    const { sim, s } = arena();
    raise(sim, s, SILTWIGHTS.cap + 1);
    const m = dead(sim, s.id).find((w) => w.mourner)!;
    for (const w of dead(sim, s.id)) if (w !== m) sim.units.delete(w.id);
    m.pos = { x: 77, z: 75 };
    m.moveSpeed = 0;
    const tower = towerAt(sim, { x: 81, z: 75 });
    let shots = 0;
    let was = m.hp;
    for (let i = 0; i < 100 && sim.units.has(m.id); i++) {
      sim.tick();
      if (m.hp < was) shots++;
      was = m.hp;
    }
    expect(tower.kind).toBe('tower');
    expect(shots).toBe(2);
  });

  it('takes a quarter of a strike from the dead', () => {
    const { sim, s } = arena();
    s.holding = true;
    raise(sim, s, 1);
    s.pack!.knockAt = 999;
    const w = dead(sim, s.id)[0]!;
    // In the body's reach, out of the tower's (which has none).
    const tower = towerAt(sim, { x: 77.7, z: 75 });
    tower.stats.attackRange = 0;
    w.pos = { x: 75.4, z: 75 };
    const hp = tower.hp;
    seconds(sim, 2.4);
    const lost = hp - tower.hp;
    expect(lost).toBeGreaterThan(0);
    // Two strikes at most, each a quarter.
    expect(lost).toBeLessThanOrEqual(2 * SILTWIGHTS.strike.base * SILTWIGHTS.structureShare);
  });
});

describe('on the wire', () => {
  it('names its summoner and birth once, its Mourner and facing always', () => {
    const { sim, s } = arena();
    raise(sim, s, SILTWIGHTS.cap + 1);
    const w = dead(sim, s.id)[0]!;
    w.facing = { x: 0, z: 1 };
    const known = new Set<number>();
    const first = unitRecord(w, sim.time, 0, known);
    expect(first).toMatchObject({ k: 'wight', o: s.id, bn: 0, mo: 1, f: 64 });
    const second = unitRecord(w, sim.time, 0, known);
    expect(second.o).toBeUndefined();
    expect(second).toMatchObject({ mo: 1, f: 64 });
  });
});

describe('replay', () => {
  it('plays out the same from the same seed and orders', () => {
    const run = (): number[] => {
      const { sim, s } = arena(77);
      const foe = sim.addChampion(1 as TeamId, { x: 84, z: 75 }, 'torv');
      const sums: number[] = [];
      for (let i = 0; i < 400; i++) {
        if (i === 40) sim.orderAttackMove(foe.id, 75, 75);
        if (i === 100) sim.orderMove(s.id, 70, 75);
        sim.tick();
        if (i % 50 === 0) sums.push(sim.checksum());
      }
      return sums;
    };
    expect(run()).toEqual(run());
  });
});
