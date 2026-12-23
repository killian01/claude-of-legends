// The Hunt's role (docs/design/thornfray.md; src/sim/royale/bouts/hunter.ts,
// goal_hunter.ts, score_hunter.ts): who gets it, what it carries, what each
// fall is worth, and where it goes when nobody took it.

import { describe, expect, it } from 'vitest';
import { applyEffects } from '../src/sim/combat/effects';
import { ROYALE_SKILL_RANK } from '../src/sim/content/bots/royale_skills';
import { HUNT } from '../src/sim/content/bouts/hunt';
import { HUNTER } from '../src/sim/content/bouts/hunter';
import { OVERTIME_S, RESULT_S } from '../src/sim/content/bouts/match';
import { STATURE, statureShares } from '../src/sim/content/bouts/stature';
import { copy, dist, heading, type Vec3 } from '../src/sim/geo';
import { boutOutcome, boutRanking, boutResult } from '../src/sim/royale/bouts/end';
import { boutPrimitives } from '../src/sim/royale/bouts/goals';
import { chased, hunterOf, hunterPrey, hunterTurn } from '../src/sim/royale/bouts/hunter';
import { along } from '../src/sim/royale/layout';
import { RESPAWN_S } from '../src/sim/royale/types';
import type { Sim } from '../src/sim/sim';
import type { CombatCtx } from '../src/sim/sim_context';
import { DT } from '../src/sim/types';
import type { Unit } from '../src/sim/unit';
import { boutPicks, buildBout, farOut, idle, land, strikeDown } from './thornfray_fixture';

const wait = (sim: Sim, s: number): void => {
  for (let i = 0; i < Math.round(s / DT); i++) sim.tick();
};
const turn = (sim: Sim) => hunterTurn(sim.royale!.bout)!;
const counts = (sim: Sim) => [...sim.royale!.bout!.counts];

// A Hunt landed with nobody deciding, nor striking back on its own, so no
// Sabran, whose dead do; nor an Elowen, who mends herself. `people`: the
// seats no bot plays.
function landed(seed = 3, people: readonly number[] = []) {
  const picks = boutPicks(seed, 8, HUNT).map((p, i) => {
    const { bot: _bot, ...person } = p;
    const championId = ['elowen', 'sabran'].includes(p.championId!) ? 'vesk' : p.championId;
    return { ...(people.includes(i) ? person : p), championId };
  });
  const { sim, unitIds } = buildBout({ kind: HUNT, seed, picks });
  land(sim);
  const drawn = turn(sim);
  idle(sim, unitIds);
  for (const id of unitIds) sim.units.get(id)!.holding = true;
  return { sim, unitIds, drawn, at: (seat: number): Unit => sim.units.get(unitIds[seat]!)! };
}

// Past the time between the one named and its start, its guard run out.
const START_S = HUNTER.warnS + HUNTER.guardS + 3 * DT;

// The same with its first hunter hunting: it, by seat, and the seven hunted.
function hunting(seed = 3) {
  const r = landed(seed);
  wait(r.sim, START_S);
  const h = turn(r.sim).seat;
  return { ...r, h, hunted: [0, 1, 2, 3, 4, 5, 6, 7].filter((s) => s !== h) };
}

// The sim as an effect lands in it.
function fakeCtx(sim: Sim): CombatCtx {
  return (sim as unknown as { ctx(): CombatCtx }).ctx();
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
    onHit: [{ kind: 'damage', base: 5, dtype: 'true' }] as never,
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

  it('is the strongest of the bots, never a person, unless there are only people', () => {
    const rank = ({ sim }: ReturnType<typeof landed>, id: number): number =>
      ROYALE_SKILL_RANK[sim.royaleMode!.skillOf(id)];
    for (let seed = 1; seed <= 12; seed++) {
      const people = seed % 2 === 0 ? [0, 1, 2] : [];
      const r = landed(seed, people);
      const bots = r.unitIds.filter((_, s) => !people.includes(s));
      const best = Math.max(...bots.map((id) => rank(r, id)));
      expect(people).not.toContain(r.drawn.seat);
      expect(rank(r, r.unitIds[r.drawn.seat]!)).toBe(best);
    }
    expect(landed(3, [0, 1, 2, 3, 4, 5, 6, 7]).drawn.seat).toBeGreaterThanOrEqual(0);
  });

  it('starts with nothing able to touch it, for a moment', () => {
    const { sim, drawn, at } = landed();
    const [u, other] = [at(drawn.seat), at((drawn.seat + 1) % 8)];
    wait(sim, HUNTER.warnS + 2 * DT);
    expect(turn(sim).hunting).toBe(true);
    strike(sim, other, u);
    expect(u.hp).toBe(u.maxHp);
    expect(sim.time - turn(sim).at).toBeLessThan(HUNTER.guardS);
    wait(sim, HUNTER.guardS);
    strike(sim, other, u);
    expect(u.hp).toBeLessThan(u.maxHp);
  });
});

describe('the hunter', () => {
  it('carries the role over its own numbers, and gives every one of them back', () => {
    const { sim, drawn, at } = landed();
    const u = at(drawn.seat);
    const own = { hp: u.maxHp, dmg: u.dmgScale, radius: u.radius, speed: u.moveSpeed };
    wait(sim, HUNTER.warnS + HUNTER.rush.s + 3 * DT);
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
    // And the health of the step it gained (tests/thornfray_stature.test.ts).
    const step = u.maxHp * (1 - 1 / statureShares(STATURE, 1, true).health);
    expect(u.hp - before).toBeCloseTo(u.maxHp * HUNTER.heal + step, 0);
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
    // Named at once, it hunts three seconds later, and nobody meanwhile.
    expect(turn(sim)).toMatchObject({ seat: taker, hunting: false });
    expect(turn(sim).at - sim.time).toBeCloseTo(HUNTER.warnS - DT, 6);
    expect(boutPrimitives(sim.royaleMode!)[0]).toMatchObject({ shape: 'target', holder: taker });
    expect([at(taker).team, at(h).team]).toEqual([0, 0]);
    wait(sim, HUNTER.warnS + DT);
    expect(turn(sim)).toMatchObject({ seat: taker, hunting: true });
    expect([at(taker).team, at(h).team]).toEqual([1, 0]);
    expect(at(taker).hp).toBeCloseTo(at(taker).maxHp, 6);
    expect(boutPrimitives(sim.royaleMode!)[0]).toMatchObject({ shape: 'carrier', holder: taker });
  });

  it("fallen to the dark or its own burn, is the last one's who struck it, paid alike", () => {
    const { sim, h, hunted, at } = hunting();
    strike(sim, at(hunted[1]!), at(h));
    strike(sim, at(hunted[4]!), at(h));
    wait(sim, HUNTER.strikeS + 0.5);
    strikeDown(sim, at(h).id);
    sim.tick();
    expect(turn(sim).seat).toBe(hunted[4]);
    const want = new Array(8).fill(0);
    want[hunted[4]!] = HUNTER.points.felled;
    expect(counts(sim)).toEqual(want);
  });

  it('struck by nobody, passes to the one standing nearest, for nothing', () => {
    const { sim, h, hunted, at } = hunting();
    // It falls far outside: the nearest to there, whatever their points.
    const far = farOut(sim);
    const near = [...hunted].sort((a, b) => dist(at(a).pos, far) - dist(at(b).pos, far))[0]!;
    sim.royale!.bout!.counts[near] = 5;
    const before = counts(sim);
    strikeDown(sim, at(h).id);
    sim.tick();
    expect(turn(sim).seat).toBe(near);
    expect(counts(sim)).toEqual(before);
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
    // Never given to a champion that is down, and its whole start with it.
    expect(turn(sim).hunting).toBe(false);
    expect(turn(sim).seat).not.toBe(h);
    expect(at(turn(sim).seat).dead).toBe(false);
    expect(turn(sim).at - sim.time).toBeGreaterThan(HUNTER.warnS - 0.5);
    wait(sim, HUNTER.warnS);
    expect([0, 1, 2, 3, 4, 5, 6, 7].filter((s) => at(s).team === 1)).toEqual([turn(sim).seat]);
  });

  it('tires: past its time a catch is a point and feeds it no more', () => {
    const { sim, h, hunted, at } = hunting();
    const u = at(h);
    const caught = (seat: number): number => {
      u.hp = u.maxHp * 0.3;
      u.lastDamagedAt = sim.time;
      const [hp, points] = [u.hp, counts(sim)[h]!];
      strikeDown(sim, at(seat).id, u.id);
      sim.tick();
      expect(counts(sim)[h]).toBe(points + HUNTER.points.caught);
      return (u.hp - hp) / u.maxHp;
    };
    // With the health of the step each is worth while it is fed.
    const step = 1 - 1 / statureShares(STATURE, 1, true).health;
    expect(caught(hunted[0]!)).toBeCloseTo(HUNTER.heal + step, 2);
    wait(sim, HUNTER.tiresS / 2);
    expect(caught(hunted[1]!)).toBeCloseTo(HUNTER.heal + step, 2);
    wait(sim, HUNTER.tiresS / 2);
    expect(caught(hunted[2]!)).toBeLessThan(0.01);
    // Out of any fight, its health does not come back by itself either.
    const hp = u.hp;
    wait(sim, 8);
    expect(u.hp - hp).toBeLessThan(u.maxHp * 0.05);
  });

  it('goes round: to who brings it down, unless another that struck it had it less', () => {
    const { sim, at, unitIds } = landed(3);
    for (const id of unitIds) sim.policies.set(id, () => ({ kind: 'noop' }));
    wait(sim, START_S);
    const first = turn(sim).seat;
    const [a, b, c] = [0, 1, 2, 3, 4, 5, 6, 7].filter((s) => s !== first) as [
      number,
      number,
      number,
    ];
    // Brings down the one that hunts, after the `by` struck it in turn.
    const falls = (taker: number, ...by: number[]): number => {
      const now = turn(sim).seat;
      for (const s of by) strike(sim, at(s), at(now));
      const had = counts(sim)[taker]!;
      strikeDown(sim, at(now).id, at(taker).id);
      sim.tick();
      expect(counts(sim)[taker]! - had).toBe(HUNTER.points.felled);
      const next = turn(sim).seat;
      wait(sim, START_S + RESPAWN_S);
      return next;
    };
    // Its first time: whoever brings it down, whoever else struck.
    expect(falls(a, b, c)).toBe(a);
    // The one that just had it is up again and brings it down: it is paid,
    // and the role goes to one that has not had it.
    expect(falls(b, c)).toBe(b);
    expect(falls(a, c)).toBe(c);
    // Nobody else had a hand in it: its own again.
    expect(falls(a)).toBe(a);
  });

  it('of those still waiting for it, goes to the one with the fewest points', () => {
    const { sim, h, hunted, at } = hunting();
    const [taker, ahead, behind, idler] = hunted as [number, number, number, number];
    const b = sim.royale!.bout!;
    b.goals.find((g) => g.id === 'hunter_turns')!.nums[taker] = 1;
    b.counts[ahead] = 4;
    b.counts[behind] = 1;
    strike(sim, at(behind), at(h));
    strike(sim, at(ahead), at(h));
    strikeDown(sim, at(h).id, at(taker).id);
    sim.tick();
    // Not the one that never struck it, with nothing at all.
    expect(counts(sim)[idler]).toBe(0);
    expect(turn(sim).seat).toBe(behind);
  });

  it('keeps what every point was made of', () => {
    const { sim, h, hunted, at } = hunting();
    strikeDown(sim, at(hunted[3]!).id, at(h).id);
    sim.tick();
    strike(sim, at(hunted[1]!), at(h));
    strikeDown(sim, at(h).id, at(hunted[0]!).id);
    sim.tick();
    const { hunt, counts: all } = boutResult(sim.royaleMode!, sim);
    expect(hunt![h]).toEqual([1, 0, 0]);
    expect(hunt![hunted[0]!]).toEqual([0, 1, 0]);
    expect(hunt![hunted[1]!]).toEqual([0, 0, 1]);
    const { caught, felled, struck } = HUNTER.points;
    expect(hunt!.map(([c, f, s]) => c * caught + f * felled + s * struck)).toEqual(all);
  });

  it('rushes at first, faster and stronger still, then carries its own numbers', () => {
    const { sim, drawn, at } = landed();
    const u = at(drawn.seat);
    const own = sim.royaleMode!.ownScales(u).dmg;
    const haste = () => u.statuses.find((s) => s.kind === 'buff' && s.tag === 'hunter');
    wait(sim, HUNTER.warnS + 2 * DT);
    expect(u.dmgScale).toBeCloseTo(own * HUNTER.damage * HUNTER.rush.damage, 9);
    expect(haste()).toMatchObject({ msPct: HUNTER.speed + HUNTER.rush.speed });
    expect(u.bitePct).toBe(HUNTER.bite);
    wait(sim, HUNTER.rush.s);
    expect(u.dmgScale).toBeCloseTo(own * HUNTER.damage, 9);
    expect(haste()).toMatchObject({ msPct: HUNTER.speed });
    strikeDown(sim, u.id, at((drawn.seat + 1) % 8).id);
    sim.tick();
    expect([u.dmgScale, u.bitePct]).toEqual([own, 0]);
  });

  it('is hard to hold: a third of the time, once in a while, half the way', () => {
    const { sim, h, hunted, at } = hunting();
    const [u, by] = [at(h), at(hunted[0]!)];
    const hit = (target: Unit, effects: object[]): void => {
      applyEffects(fakeCtx(sim), by.id, { ad: 0, ap: 0 }, target, effects as never);
    };
    const { lasts, freeS, pushed } = HUNTER.steady;
    const held = (k: string) => u.statuses.filter((s) => s.kind === k && s.until > sim.time);
    // A blow that slows and stuns is one hold.
    hit(u, [
      { kind: 'slow', pct: 0.4, duration: 2 },
      { kind: 'stun', duration: 1 },
    ]);
    expect(held('slow')[0]!.until - sim.time).toBeCloseTo(2 * lasts, 6);
    expect(held('stun')[0]!.until - sim.time).toBeCloseTo(lasts, 6);
    // Nothing holds it again until a while after the longest of them ends.
    sim.tick();
    for (const kind of ['root', 'knockup', 'taunt', 'fumble', 'slow', 'stun']) {
      hit(u, [{ kind, duration: 1, pct: 0.9 }]);
    }
    expect(held('root').length + held('airborne').length + held('taunt').length).toBe(0);
    expect(held('stun')).toHaveLength(1);
    wait(sim, 2 * lasts + freeS);
    hit(u, [{ kind: 'root', duration: 1 }]);
    expect(held('root')).toHaveLength(1);
    // A push moves it half as far as anyone else.
    const far = (target: Unit): number => {
      const from = copy(target.pos);
      hit(target, [{ kind: 'knockback', distance: 3 }]);
      return dist(from, target.pos);
    };
    expect(far(u)).toBeCloseTo(3 * pushed, 0);
    // So does a trade of places: the other one goes all the way.
    const [mine, its] = [copy(by.pos), copy(u.pos)];
    hit(u, [{ kind: 'swap' }]);
    expect(dist(by.pos, its)).toBeLessThan(0.01);
    expect(dist(u.pos, mine)).toBeGreaterThan(dist(mine, its) * (1 - pushed) - 3);
    expect(dist(u.pos, mine)).toBeLessThan(dist(mine, its) * (1 - pushed) + 3);
    expect(u.steady).not.toBeNull();
    // The hunted are held as anyone is.
    const v = at(hunted[1]!);
    hit(v, [{ kind: 'stun', duration: 1 }]);
    hit(v, [{ kind: 'root', duration: 1 }]);
    expect(v.statuses.map((s) => s.until - sim.time)).toEqual([1, 1]);
    expect(v.steady).toBeNull();
  });

  it('is told where the nearest of them is, and each of them when it is after it', () => {
    const { sim, h, hunted, at, unitIds } = hunting();
    const [near, far] = [at(hunted[0]!), at(hunted[1]!)];
    const obs = (u: Unit) => sim.royaleMode!.observe(sim, u).bout!;
    const prey = hunterPrey(sim.royale!.bout)!;
    const nearest = hunted
      .map((s) => at(s))
      .sort((a, b) => dist(a.pos, at(h).pos) - dist(b.pos, at(h).pos))[0]!;
    expect(dist(prey, nearest.pos)).toBeLessThan(0.5);
    expect(obs(at(h)).prey).toEqual(prey);
    expect(obs(near).prey).toBeUndefined();
    expect(obs(near).hunter).toEqual({ id: unitIds[h], at: turn(sim).at, hunting: true });
    // Standing by one of them is not being after it; walking to it is.
    for (const s of hunted) at(s).pos = { ...farOut(sim) };
    for (const s of hunted) at(s).statuses = [{ kind: 'untargetable', until: sim.time + 9 }];
    const ground = sim.royaleMode!.ground;
    const p = at(h).pos as Vec3;
    near.pos = ground.nearestWalkable(
      along(p, heading(p, 0) as Vec3, 9, sim.royaleMode!.layout.radius),
    )!;
    sim.tick();
    expect(chased(sim.royaleMode!, sim, near.id)).toBe(false);
    sim.orderMove(at(h).id, near.pos.x, near.pos.z, near.pos.y);
    sim.tick();
    expect(chased(sim.royaleMode!, sim, near.id)).toBe(true);
    expect(chased(sim.royaleMode!, sim, far.id)).toBe(false);
    expect(chased(sim.royaleMode!, sim, at(h).id)).toBe(false);
    // Struck a moment ago, from anywhere.
    far.recentDamagers = [{ id: at(h).id, at: sim.time }];
    expect(obs(far).chased).toBe(true);
    wait(sim, 3.2);
    expect(obs(far).chased).toBeUndefined();
  });

  it('burns once it has caught nobody for too long, until it catches someone', () => {
    const { sim, h, hunted, at } = hunting();
    const u = at(h);
    wait(sim, HUNTER.staleS - HUNTER.guardS - 1);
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
  it('goes on past its clock while two are level at the top, until one leads', () => {
    const { sim, h, hunted, at } = hunting();
    const b = sim.royale!.bout!;
    b.counts[h] = 12;
    b.counts[hunted[0]!] = 12;
    b.counts[hunted[1]!] = 11;
    sim.royale!.endsAt = sim.time + 1;
    wait(sim, 10);
    expect(boutOutcome(sim.royaleMode!)).toBeNull();
    strikeDown(sim, at(hunted[3]!).id, at(h).id);
    sim.tick();
    expect(boutOutcome(sim.royaleMode!)).toEqual({ w: h });
  });

  it('goes on a minute at most, then the fewer falls win', () => {
    const { sim, h, hunted } = hunting();
    const b = sim.royale!.bout!;
    b.counts[h] = 4;
    b.counts[hunted[2]!] = 4;
    b.falls[h] = 2;
    sim.royale!.endsAt = sim.time;
    // Nobody falls meanwhile: the hunter's burn is held off.
    const end = sim.time + OVERTIME_S;
    while (!b.ranking && sim.time < end + 5) {
      sim.units.get(b.seats[h]!)!.hp = 1e4;
      sim.tick();
    }
    expect(sim.time - end).toBeLessThan(0.2);
    expect(boutOutcome(sim.royaleMode!)).toEqual({ w: hunted[2] });
  });

  it('is not won on a tie at fifteen either', () => {
    const { sim, h, hunted } = hunting();
    const b = sim.royale!.bout!;
    b.counts[h] = 15;
    b.counts[hunted[0]!] = 15;
    sim.tick();
    expect(b.ranking).toBeNull();
    b.counts[h] = 16;
    sim.tick();
    expect(boutOutcome(sim.royaleMode!)).toEqual({ w: h });
  });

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
