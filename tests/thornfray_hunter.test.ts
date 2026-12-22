// The Hunt's role (docs/design/thornfray.md; src/sim/royale/bouts/hunter.ts,
// goal_hunter.ts, score_hunter.ts): who gets it, what it carries, what each
// fall is worth, and where it goes when nobody took it.

import { describe, expect, it } from 'vitest';
import { HUNT } from '../src/sim/content/bouts/hunt';
import { HUNTER } from '../src/sim/content/bouts/hunter';
import { RESULT_S } from '../src/sim/content/bouts/match';
import { copy, dist } from '../src/sim/geo';
import { boutOutcome, boutRanking } from '../src/sim/royale/bouts/end';
import { boutPrimitives } from '../src/sim/royale/bouts/goals';
import { hunterOf, hunterTurn } from '../src/sim/royale/bouts/hunter';
import { RESPAWN_S } from '../src/sim/royale/types';
import type { Sim } from '../src/sim/sim';
import { DT } from '../src/sim/types';
import type { Unit } from '../src/sim/unit';
import { boutPicks, buildBout, farOut, idle, land, strikeDown } from './thornfray_fixture';

const wait = (sim: Sim, s: number): void => {
  for (let i = 0; i < Math.round(s / DT); i++) sim.tick();
};
const turn = (sim: Sim) => hunterTurn(sim.royale!.bout)!;
const counts = (sim: Sim) => [...sim.royale!.bout!.counts];

// A Hunt landed with nobody deciding, nor striking back on its own, nor an
// Elowen, who mends herself. `people`: the seats no bot plays.
function landed(seed = 3, people: readonly number[] = []) {
  const picks = boutPicks(seed, 8, HUNT).map((p, i) => {
    const { bot: _bot, ...person } = p;
    const championId = p.championId === 'elowen' ? 'vesk' : p.championId;
    return { ...(people.includes(i) ? person : p), championId };
  });
  const { sim, unitIds } = buildBout({ kind: HUNT, seed, picks });
  land(sim);
  const drawn = turn(sim);
  idle(sim, unitIds);
  for (const id of unitIds) sim.units.get(id)!.holding = true;
  return { sim, unitIds, drawn, at: (seat: number): Unit => sim.units.get(unitIds[seat]!)! };
}

// The same past the warning: its hunter, by seat, and the seven hunted.
function hunting(seed = 3) {
  const r = landed(seed);
  wait(r.sim, HUNTER.warnS + 2 * DT);
  const h = turn(r.sim).seat;
  return { ...r, h, hunted: [0, 1, 2, 3, 4, 5, 6, 7].filter((s) => s !== h) };
}

// `by` strikes the hunter for a little.
function strike(sim: Sim, by: Unit, hunter: Unit): void {
  sim.projectiles.set(80_000 + by.id, {
    id: 80_000 + by.id,
    sourceId: by.id,
    team: by.team,
    pos: copy(hunter.pos),
    dir: { x: 0, y: 0, z: 0 } as Unit['pos'],
    speed: 30,
    radius: 1,
    maxRange: 9,
    traveled: 0,
    homingTargetId: hunter.id,
    pierce: false,
    hitIds: new Set(),
    power: { ad: 0, ap: 0 },
    onHit: [{ kind: 'damage', amount: 5, dtype: 'true' }] as never,
    allyEffects: [],
    chain: null,
    leaveWall: null,
    aftershock: null,
    splashOnHit: null,
    vfx: null,
  });
  sim.tick();
}

describe('the first hunter', () => {
  it('is named at the landing, shown for three seconds, then made', () => {
    const { sim, at, unitIds } = landed();
    const named = turn(sim);
    expect(named.hunting).toBe(false);
    expect(named.at).toBeCloseTo(sim.royale!.dropEndsAt + HUNTER.warnS, 6);
    const mark = boutPrimitives(sim.royaleMode!);
    expect(mark).toHaveLength(1);
    expect(mark[0]).toMatchObject({ shape: 'target', holder: named.seat });
    expect(dist(mark[0]!.at, at(named.seat).pos)).toBeLessThan(0.5);
    expect(unitIds.every((id) => sim.units.get(id)!.team === 0)).toBe(true);
    wait(sim, HUNTER.warnS - 0.3);
    expect(turn(sim).hunting).toBe(false);
    wait(sim, 0.5);
    expect(turn(sim)).toMatchObject({ seat: named.seat, hunting: true });
    expect(unitIds.map((id) => sim.units.get(id)!.team)).toEqual(
      unitIds.map((_, seat) => (seat === named.seat ? 1 : 0)),
    );
    expect(boutPrimitives(sim.royaleMode!)[0]).toMatchObject({ shape: 'carrier' });
  });

  it('is drawn among the people playing, any seat when there are none', () => {
    const alone = new Set<number>();
    const mixed = new Set<number>();
    for (let seed = 1; seed <= 24; seed++) {
      alone.add(landed(seed).drawn.seat);
      mixed.add(landed(seed, [0, 1]).drawn.seat);
    }
    expect(alone.size).toBeGreaterThan(4);
    expect([...mixed].sort()).toEqual([0, 1]);
  });
});

describe('the hunter', () => {
  it('carries the role over its own numbers, and gives every one of them back', () => {
    const { sim, drawn, at } = landed();
    const u = at(drawn.seat);
    const own = { hp: u.maxHp, dmg: u.dmgScale, radius: u.radius, speed: u.moveSpeed };
    wait(sim, HUNTER.warnS + 2 * DT);
    expect(u.maxHp).toBeCloseTo(own.hp * HUNTER.health, 6);
    expect(u.hp).toBeCloseTo(u.maxHp, 6);
    expect(u.dmgScale).toBeCloseTo(own.dmg * HUNTER.damage, 9);
    expect(u.radius).toBeCloseTo(own.radius * HUNTER.body, 9);
    const haste = u.statuses.find((s) => s.kind === 'buff' && s.tag === 'hunter');
    expect(haste).toMatchObject({ msPct: HUNTER.speed });
    expect(u.moveSpeed).toBe(own.speed);
    strikeDown(sim, u.id, at((drawn.seat + 1) % 8).id);
    sim.tick();
    expect(u.team).toBe(0);
    expect([u.maxHp, u.dmgScale, u.radius]).toEqual([own.hp, own.dmg, own.radius]);
    wait(sim, RESPAWN_S + 0.2);
    expect(u.dead).toBe(false);
    expect(u.hp).toBe(own.hp);
    expect(u.statuses.some((s) => s.kind === 'buff' && s.tag === 'hunter')).toBe(false);
    expect(u.seenByAll).toBe(false);
  });

  it('is seen by everyone, far away and hidden', () => {
    const { sim, h, at } = hunting();
    const u = at(h);
    for (let s = 0; s < 8; s++) if (s !== h) at(s).pos = { ...farOut(sim) };
    u.statuses.push({ kind: 'stealth', until: sim.time + 30 });
    sim.tick();
    expect(sim.isVisible(0, u.id)).toBe(true);
    expect(u.statuses.some((s) => s.kind === 'stealth')).toBe(false);
    // The hunted are not: it finds them by looking.
    expect(sim.isVisible(1, at((h + 1) % 8).id)).toBe(false);
  });

  it('scores one for each it catches and gets a share of its health back', () => {
    const { sim, h, hunted, at } = hunting();
    const u = at(h);
    u.hp = u.maxHp * 0.3;
    u.lastDamagedAt = sim.time;
    const before = u.hp;
    strikeDown(sim, at(hunted[0]!).id, u.id);
    sim.tick();
    expect(counts(sim)[h]).toBe(HUNTER.points.caught);
    expect(u.hp - before).toBeCloseTo(u.maxHp * HUNTER.heal, 0);
    expect(turn(sim)).toMatchObject({ seat: h, hunting: true });
    // Back in five seconds, still hunted, away from it.
    wait(sim, RESPAWN_S + 0.2);
    const back = at(hunted[0]!);
    expect([back.dead, back.team]).toEqual([false, 0]);
    expect(dist(back.pos, u.pos)).toBeGreaterThan(12);
  });

  it('brought down, pays three and the role to who did it, one to each who struck it', () => {
    const { sim, h, hunted, at } = hunting();
    const [taker, helper, late] = hunted as [number, number, number];
    strike(sim, at(late), at(h));
    wait(sim, HUNTER.strikeS + 0.5);
    strike(sim, at(helper), at(h));
    strikeDown(sim, at(h).id, at(taker).id);
    sim.tick();
    const want = new Array(8).fill(0);
    want[taker] = HUNTER.points.felled;
    want[helper] = HUNTER.points.struck;
    expect(counts(sim)).toEqual(want);
    expect(turn(sim)).toMatchObject({ seat: taker, hunting: true });
    expect([at(taker).team, at(h).team]).toEqual([1, 0]);
    expect(at(taker).hp).toBeCloseTo(at(taker).maxHp, 6);
    expect(boutPrimitives(sim.royaleMode!)[0]).toMatchObject({ holder: taker });
  });

  it('fallen to the dark, passes to the last who struck it, for no three points', () => {
    const { sim, h, hunted, at } = hunting();
    strike(sim, at(hunted[1]!), at(h));
    strike(sim, at(hunted[4]!), at(h));
    wait(sim, HUNTER.strikeS + 0.5);
    strikeDown(sim, at(h).id);
    sim.tick();
    expect(turn(sim).seat).toBe(hunted[4]);
    expect(counts(sim)).toEqual(new Array(8).fill(0));
  });

  it('struck by nobody, passes to the seat with the fewest points', () => {
    const { sim, h, hunted, at } = hunting();
    hunted.forEach((s, i) => {
      sim.royale!.bout!.counts[s] = i === 3 ? 1 : 4;
    });
    strikeDown(sim, at(h).id);
    sim.tick();
    expect(turn(sim).seat).toBe(hunted[3]);
  });

  it('brought down by someone who fell with it, passes to the next who struck it', () => {
    const { sim, h, hunted, at } = hunting();
    const [, helper, taker] = hunted as [number, number, number];
    strike(sim, at(helper), at(h));
    strike(sim, at(taker), at(h));
    strikeDown(sim, at(h).id, at(taker).id);
    strikeDown(sim, at(taker).id, at(h).id);
    sim.tick();
    expect(at(taker).dead).toBe(true);
    // Both falls count, and the role waits for nobody.
    expect(counts(sim)[taker]).toBe(HUNTER.points.felled);
    expect(counts(sim)[h]).toBe(HUNTER.points.caught);
    expect(turn(sim).seat).toBe(helper);
  });

  it('gone with everyone down, waits for the first back who has not had it', () => {
    const { sim, h, at } = hunting();
    for (let s = 0; s < 8; s++) strikeDown(sim, at(s).id);
    sim.tick();
    expect(hunterTurn(sim.royale!.bout)).toBeNull();
    expect(boutPrimitives(sim.royaleMode!)).toEqual([]);
    wait(sim, RESPAWN_S + 0.3);
    expect(turn(sim).hunting).toBe(true);
    expect(turn(sim).seat).not.toBe(h);
    expect([0, 1, 2, 3, 4, 5, 6, 7].filter((s) => at(s).team === 1)).toEqual([turn(sim).seat]);
  });

  it('burns once it has caught nobody for too long, until it catches someone', () => {
    const { sim, h, hunted, at } = hunting();
    const u = at(h);
    wait(sim, HUNTER.staleS - 1);
    expect(u.hp).toBeCloseTo(u.maxHp, 6);
    wait(sim, 6);
    const lost = (u.maxHp - u.hp) / u.maxHp;
    expect(lost).toBeGreaterThan(HUNTER.burn * 4);
    expect(lost).toBeLessThan(HUNTER.burn * 6);
    strikeDown(sim, at(hunted[0]!).id, u.id);
    sim.tick();
    const hp = u.hp;
    wait(sim, 3);
    expect(u.hp).toBeGreaterThanOrEqual(hp);
    // Left to burn, the role moves on by itself.
    wait(sim, HUNTER.staleS + 1 / HUNTER.burn + 2);
    expect(turn(sim).seat).not.toBe(h);
  });
});

describe('the hunted', () => {
  it('cannot hurt each other', () => {
    const { sim, hunted, at } = hunting();
    const [a, b] = [at(hunted[0]!), at(hunted[1]!)];
    b.pos = copy(a.pos);
    sim.orderAttack(a.id, b.id);
    expect(a.attackTargetId).not.toBe(b.id);
    const hp = b.hp;
    wait(sim, 2);
    expect(b.hp).toBe(hp);
  });
});

describe('the round', () => {
  it('ends at fifteen, each alone, and the role stops where it stands', () => {
    const { sim, h, hunted, at } = hunting();
    sim.royale!.bout!.counts[h] = HUNT.scoreTo! - 1;
    sim.tick();
    expect(boutOutcome(sim.royaleMode!)).toBeNull();
    strikeDown(sim, at(hunted[2]!).id, at(h).id);
    sim.tick();
    expect(boutOutcome(sim.royaleMode!)).toEqual({ w: h });
    expect(boutRanking(sim.royaleMode!, sim)[0]).toBe(h);
    expect(sim.royale!.bout!.scores).toBeNull();
    strikeDown(sim, at(h).id, at(hunted[0]!).id);
    sim.tick();
    expect(at(h).team).toBe(1);
    expect(counts(sim)[hunted[0]!]).toBe(0);
    wait(sim, RESULT_S);
    expect(sim.royale!.stage).toBe('over');
    expect(hunterOf(sim.royaleMode!, at(h))).not.toBeNull();
  });
});
