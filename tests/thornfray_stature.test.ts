// Stature (CONTEXT.md; docs/design/thornfray.md, Rules every game shares;
// src/sim/royale/bouts/stature.ts), on the real Wanderseed through
// buildBoutSim: what a takedown and a hand in one make of a champion, what a
// fall takes back, what bringing down a powerful one is worth, how the giant
// of The Hunt carries it, and who can tell. A kind that names no rule, and
// the battle royale, have none of it.

import { describe, expect, it } from 'vitest';
import { unitRecord } from '../server/snapshot';
import { mitigationMultiplier } from '../src/sim/combat/damage';
import { BOUT_KINDS } from '../src/sim/content/bouts';
import { HUNT } from '../src/sim/content/bouts/hunt';
import { HUNTER } from '../src/sim/content/bouts/hunter';
import { LAST_STANDING } from '../src/sim/content/bouts/last_standing';
import { STATURE, statureShares } from '../src/sim/content/bouts/stature';
import { TEAM_TAKEDOWNS } from '../src/sim/content/bouts/team_takedowns';
import type { BoutKind } from '../src/sim/content/bouts/types';
import { CHAMPION_LIST } from '../src/sim/content/champions';
import { buildObservation } from '../src/sim/observe';
import { hunterTurn } from '../src/sim/royale/bouts/hunter';
import { sideLeads } from '../src/sim/royale/bouts/sides';
import { statureKept, statureTaken } from '../src/sim/royale/bouts/stature';
import { RESPAWN_S } from '../src/sim/royale/types';
import type { Sim } from '../src/sim/sim';
import { DT } from '../src/sim/types';
import type { Unit } from '../src/sim/unit';
import { boutPicks, buildBout, idle, land, strikeDown, testKind } from './thornfray_fixture';

const wait = (sim: Sim, s: number): void => {
  for (let i = 0; i < Math.round(s / DT); i++) sim.tick();
};

// A round landed with nobody deciding or striking back; in Team Takedowns
// the even seats are a side, the odd ones the other. `cast`: the champions,
// by seat.
function landed(kind: BoutKind = TEAM_TAKEDOWNS, cast: readonly string[] = []) {
  const picks = boutPicks(3, 8, kind).map((p, i) => ({ ...p, championId: cast[i] ?? 'vesk' }));
  const { sim, unitIds } = buildBout({ kind, seed: 3, picks });
  land(sim);
  idle(sim, unitIds);
  for (const id of unitIds) sim.units.get(id)!.holding = true;
  return { sim, at: (seat: number): Unit => sim.units.get(unitIds[seat]!)! };
}

// `by` (null for nobody) takes `victim` down on the next tick, `helpers`
// having struck it a moment ago.
function fell(sim: Sim, victim: Unit, by: Unit | null, helpers: readonly Unit[] = []): void {
  victim.recentDamagers = helpers.map((u) => ({ id: u.id, at: sim.time }));
  strikeDown(sim, victim.id, by?.id ?? null);
  sim.tick();
}

// A champion of a given stature, as its takedowns would have left it.
function grown(sim: Sim, u: Unit, steps: number): void {
  u.stature = steps;
  const own = sim.royaleMode!.ownScales(u);
  u.maxHp *= own.hp / u.hpScale;
  u.hpScale = own.hp;
  u.dmgScale = own.dmg;
  u.radius = u.champion!.base.radius * own.body;
  u.hp = u.maxHp;
}

describe('a takedown', () => {
  it('makes a champion stronger at once: damage, health given with it, body, and some of what it lost', () => {
    const { sim, at } = landed();
    const u = at(0);
    const [maxHp, dmg, radius] = [u.maxHp, u.dmgScale, u.radius];
    u.hp = maxHp * 0.2;
    u.lastDamagedAt = sim.time;
    fell(sim, at(1), u);
    expect(u.stature).toBe(1);
    expect(u.maxHp).toBeCloseTo(maxHp * (1 + STATURE.health), 6);
    expect(u.dmgScale).toBeCloseTo(dmg * (1 + STATURE.damage), 9);
    expect(u.radius).toBeCloseTo(radius * (1 + STATURE.body), 9);
    const given = maxHp * 0.2 + maxHp * STATURE.health;
    expect(u.hp).toBeCloseTo(given + (u.maxHp - given) * STATURE.heal, 0);
    // A kill saves a life: a fifth of its health is well over a third.
    expect(u.hp / u.maxHp).toBeGreaterThan(0.35);
  });

  it('is half a step to each who had a hand in it, and nothing to the rest', () => {
    const { sim, at } = landed();
    at(2).hp = at(2).maxHp / 2;
    at(2).lastDamagedAt = sim.time;
    const before = at(2).hp;
    fell(sim, at(1), at(0), [at(0), at(2), at(4)]);
    expect([0, 2, 4, 6].map((s) => at(s).stature)).toEqual([1, 0.5, 0.5, 0]);
    // What it brings to a helper is the new health alone.
    expect(at(2).hp - before).toBeCloseTo((at(2).maxHp * STATURE.health) / 2, -1);
  });

  it('adds up to five steps, and no more', () => {
    const { sim, at } = landed();
    for (let i = 0; i < 7; i++) {
      const victim = at(1 + 2 * (i % 4));
      victim.dead = false;
      fell(sim, victim, at(0));
      expect(at(0).stature).toBe(Math.min(STATURE.most, i + 1));
    }
    const most = statureShares(STATURE, STATURE.most);
    expect(at(0).dmgScale).toBeCloseTo(at(6).dmgScale * most.damage, 9);
    expect(at(0).maxHp).toBeCloseTo(at(6).maxHp * most.health, 6);
  });

  it('three in a row takes at least one attack off any champion by any other', () => {
    const cast = CHAMPION_LIST.map((c) => c.id);
    const all: Unit[] = [];
    for (let i = 0; i < cast.length; i += 8) {
      const { at } = landed(TEAM_TAKEDOWNS, cast.slice(i, i + 8));
      for (let s = 0; s < Math.min(8, cast.length - i); s++) all.push(at(s));
    }
    expect(all).toHaveLength(cast.length);
    const three = statureShares(STATURE, 3).damage;
    for (const u of all) {
      for (const foe of all) {
        const { ad, armorPen, armorPenPct } = u.stats;
        const hit = ad * u.dmgScale * mitigationMultiplier(foe, 'physical', armorPen, armorPenPct);
        const [was, is] = [Math.ceil(foe.maxHp / hit), Math.ceil(foe.maxHp / (hit * three))];
        expect(is, `${u.championId} on ${foe.championId}`).toBeLessThan(was);
      }
    }
  });
});

describe('a fall', () => {
  it('leaves half of it, whole steps', () => {
    const kept = [0, 0.5, 1, 2, 2.5, 3, 4, 5].map((n) => statureKept(STATURE, n));
    expect(kept).toEqual([0, 0, 0, 1, 1, 1, 2, 2]);
    const { sim, at } = landed();
    const own = at(1).maxHp;
    grown(sim, at(1), 4);
    fell(sim, at(1), at(0));
    expect(at(1)).toMatchObject({ dead: true, stature: 2, hp: 0 });
    wait(sim, RESPAWN_S + 0.2);
    // Back whole, with what it kept.
    expect(at(1)).toMatchObject({ dead: false, stature: 2 });
    expect(at(1).maxHp).toBeCloseTo(own * statureShares(STATURE, 2).health, 6);
    expect(at(1).hp).toBeCloseTo(at(1).maxHp, 6);
  });

  it('of someone stronger puts whoever dealt it a step over what the fallen had', () => {
    expect([statureTaken(0, 0), statureTaken(2, 3), statureTaken(5, 5)]).toEqual([1, 1, 1]);
    expect([statureTaken(1, 0), statureTaken(3.5, 1)]).toEqual([2, 3.5]);
    const { sim, at } = landed();
    grown(sim, at(1), 3);
    fell(sim, at(1), at(0), [at(2)]);
    expect([at(0).stature, at(1).stature, at(2).stature]).toEqual([4, 1, 0.5]);
    // Five at most, whoever fell.
    grown(sim, at(3), 5);
    fell(sim, at(3), at(4));
    expect([at(4).stature, at(3).stature]).toEqual([5, 2]);
  });

  it('by nobody takes as much, and pays those who had a hand in it', () => {
    const { sim, at } = landed();
    grown(sim, at(1), 3);
    fell(sim, at(1), null, [at(0)]);
    expect([at(0).stature, at(1).stature]).toEqual([0.5, 1]);
  });
});

describe('the round', () => {
  it('moves nobody any more once it is decided', () => {
    const { sim, at } = landed();
    fell(sim, at(1), at(0));
    sim.royale!.bout!.scores![0] = 30;
    sim.tick();
    expect(sim.royale!.bout!.ranking).not.toBeNull();
    fell(sim, at(3), at(0));
    expect(at(0).stature).toBe(1);
  });

  it('is played by every kind alike, and lands everyone at nothing', () => {
    for (const kind of BOUT_KINDS) {
      expect(kind.stature).toBe(STATURE);
      const { at } = landed(kind);
      expect([0, 1, 2, 3, 4, 5, 6, 7].map((s) => at(s).stature)).toEqual(new Array(8).fill(0));
    }
  });

  it('keeps it to the last in a round of one life', () => {
    const { sim, at } = landed(LAST_STANDING);
    fell(sim, at(1), at(0));
    fell(sim, at(2), at(0));
    wait(sim, 5);
    expect(at(0).stature).toBe(2);
  });

  it('has none of it in a kind that names no rule', () => {
    const { sim, at } = landed(testKind());
    const own = at(0).maxHp;
    at(0).hp = own / 2;
    fell(sim, at(1), at(0), [at(2)]);
    expect([at(0).stature, at(2).stature, at(0).maxHp]).toEqual([0, 0, own]);
    // And gives back what the planet gives.
    expect(at(0).hp / own).toBeCloseTo(0.8, 2);
  });
});

describe('the giant of The Hunt', () => {
  // The first hunter hunting, its guard run out; the seven others by seat.
  function hunting() {
    const r = landed(HUNT);
    wait(r.sim, HUNTER.warnS + HUNTER.guardS + 3 * DT);
    const h = hunterTurn(r.sim.royale!.bout)!.seat;
    return { ...r, h, hunted: [0, 1, 2, 3, 4, 5, 6, 7].filter((s) => s !== h) };
  }

  it('gains a step for each it catches, worth half to one that is a giant already', () => {
    const { sim, at, h, hunted } = hunting();
    const [maxHp, radius] = [at(h).maxHp, at(h).radius];
    fell(sim, at(hunted[0]!), at(h));
    fell(sim, at(hunted[1]!), at(h));
    expect(at(h).stature).toBe(2);
    expect(at(h).maxHp).toBeCloseTo(maxHp * (1 + 2 * STATURE.health * STATURE.hunter), 4);
    expect(at(h).radius).toBeCloseTo(radius * (1 + 2 * STATURE.body), 9);
  });

  it('keeps what it had before as it takes the role, and what a fall leaves after', () => {
    const { sim, at, h, hunted } = hunting();
    const taker = hunted[0]!;
    grown(sim, at(h), 4);
    grown(sim, at(taker), 2.5);
    const [own, foe] = [at(taker).maxHp, at(hunted[5]!).maxHp];
    fell(sim, at(h), at(taker), [at(hunted[1]!)]);
    expect([at(taker).stature, at(hunted[1]!).stature, at(h).stature]).toEqual([5, 0.5, 2]);
    wait(sim, HUNTER.warnS + 2 * DT);
    const share = (steps: number, hunts = false) => statureShares(STATURE, steps, hunts).health;
    expect(hunterTurn(sim.royale!.bout)).toMatchObject({ seat: taker, hunting: true });
    expect(at(taker).stature).toBe(5);
    expect(at(taker).maxHp).toBeCloseTo((own / share(2.5)) * share(5, true) * HUNTER.health, 3);
    // The one that was the giant is one of the others, with half of it left.
    expect(at(h).maxHp).toBeCloseTo(foe * share(2), 3);
  });

  it('is given no health with it once nothing heals it any more', () => {
    const { sim, at, h, hunted } = hunting();
    wait(sim, HUNTER.tiresS);
    const u = at(h);
    u.hp = u.maxHp * 0.3;
    u.lastDamagedAt = sim.time;
    const before = u.hp;
    fell(sim, at(hunted[0]!), u);
    expect(u.stature).toBe(1);
    expect(u.hp - before).toBeLessThan(u.maxHp * 0.002);
  });
});

describe('who can tell', () => {
  it('everyone who sees the champion, bots and people alike', () => {
    const { sim, at } = landed();
    grown(sim, at(1), 2.5);
    grown(sim, at(0), 1);
    sim.isVisible = () => true;
    const o = buildObservation(sim, at(0).id)!;
    expect(o.self.stature).toBe(1);
    expect(o.units.find((u) => u.id === at(1).id)!.stature).toBe(2.5);
    expect(o.units.find((u) => u.id === at(2).id)).not.toHaveProperty('stature');
    expect(unitRecord(at(1), sim.time, 0, new Set()).sta).toBe(2.5);
    expect(unitRecord(at(2), sim.time, 0, new Set())).not.toHaveProperty('sta');
  });

  it("the side's strongest bot is the one the others go with", () => {
    const { sim, at } = landed();
    for (const s of [0, 2, 4, 6]) sim.policies.set(at(s).id, () => ({ kind: 'noop' }));
    expect(sideLeads(sim).get(0)).toBe(at(0).id);
    grown(sim, at(4), 1.5);
    expect(sideLeads(sim).get(0)).toBe(at(4).id);
    at(4).dead = true;
    expect(sideLeads(sim).get(0)).toBe(at(0).id);
  });

  it('is in a checkpoint', () => {
    const { sim, at } = landed();
    fell(sim, at(1), at(0));
    const kept = sim.snapshot();
    fell(sim, at(3), at(0));
    sim.restore(kept);
    expect(at(0).stature).toBe(1);
    fell(sim, at(3), at(0));
    expect(at(0).stature).toBe(2);
  });
});
