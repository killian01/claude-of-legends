// Sabran, the Graveknock, through the Sim (docs/design/sabran.md): Wake
// the Village, Marked for Earth, Hollow Step, Open the Barrow, the clod of
// its auto, and its place in the content tables.

import { describe, expect, it } from 'vitest';
import { CHAMPION_PRICES } from '../server/laurels';
import { ccChips } from '../server/snapshot';
import { buildRoyaleSim } from '../src/net/replay';
import { slowPct } from '../src/sim/combat/status';
import { HUNT } from '../src/sim/content/bouts/hunt';
import { HUNTER } from '../src/sim/content/bouts/hunter';
import { LAST_STANDING } from '../src/sim/content/bouts/last_standing';
import { STATURE, statureShares } from '../src/sim/content/bouts/stature';
import type { BoutKind } from '../src/sim/content/bouts/types';
import { championDef } from '../src/sim/content/champions';
import { LANER_PLAYBOOK } from '../src/sim/content/playbooks/laner';
import { planetTuning } from '../src/sim/content/royale_tuning';
import { SKINS } from '../src/sim/content/skins';
import { SILTWIGHTS } from '../src/sim/content/wights';
import { dist } from '../src/sim/geo';
import { buildObservation } from '../src/sim/observe';
import { dress, setHunter } from '../src/sim/royale/bouts/hunter';
import { ROYALE_HP_SCALE } from '../src/sim/royale/types';
import { Sim } from '../src/sim/sim';
import type { CombatCtx } from '../src/sim/sim_context';
import type { TeamId, Vec2 } from '../src/sim/types';
import { createMinion, type Unit } from '../src/sim/unit';
import { rise, wightsOf } from '../src/sim/wights/rise';
import { loadPlanet } from './royale_planet';
import { boutPicks, buildBout, idle, land } from './thornfray_fixture';

const C: Vec2 = { x: 75, z: 75 };

const ctxOf = (sim: Sim): CombatCtx => (sim as unknown as { ctx(): CombatCtx }).ctx();

// Sabran with its keys learned, at `level`, its knock held off so a spell's
// dead are the only ones.
function arena(level = 6): { sim: Sim; s: Unit } {
  const sim = new Sim(43);
  const s = sim.addChampion(0 as TeamId, C, 'sabran');
  s.abilityRanks = { Q: 1, W: 1, E: 1, R: 1 };
  s.level = level;
  s.mana = s.maxMana;
  s.holding = true;
  s.pack!.knockAt = 9999;
  return { sim, s };
}

function ticks(sim: Sim, n: number): void {
  for (let i = 0; i < n; i++) sim.tick();
}

const dead = (sim: Sim, ownerId: number): Unit[] => wightsOf(ctxOf(sim), ownerId);

function body(sim: Sim, s: Unit, at: Vec2): Unit {
  return rise(ctxOf(sim), s, at)!;
}

function minion(sim: Sim, team: number, at: Vec2): Unit {
  const id = ctxOf(sim).allocId();
  const m = createMinion(id, team as TeamId, 'melee', 'mid', at);
  m.moveSpeed = 0;
  m.stats.ad = 0;
  sim.units.set(id, m);
  return m;
}

describe('Wake the Village', () => {
  it('raises 3 along the crack, the last at the aim, after a quarter second', () => {
    const { sim, s } = arena();
    expect(sim.castAbility(s.id, 'Q', { x: 81, z: 75 })).toBe(true);
    ticks(sim, 3);
    expect(dead(sim, s.id)).toHaveLength(0);
    ticks(sim, 3);
    const up = dead(sim, s.id);
    expect(up).toHaveLength(3);
    expect(up.map((w) => Math.round(w.pos.x))).toEqual([77, 79, 81]);
  });

  it('cracks no farther than its range', () => {
    const { sim, s } = arena();
    sim.castAbility(s.id, 'Q', { x: 95, z: 75 });
    ticks(sim, 6);
    const last = dead(sim, s.id).at(-1)!;
    expect(dist(last.pos, C)).toBeLessThanOrEqual(7.2);
  });
});

describe('Marked for Earth', () => {
  it('sends every one of the dead at the marked foe, faster', () => {
    const { sim, s } = arena();
    for (let i = 0; i < 4; i++) body(sim, s, { x: 76, z: 74 + i * 0.7 });
    const near = minion(sim, 1, { x: 79, z: 78 });
    const marked = sim.addChampion(1 as TeamId, { x: 83, z: 74 }, 'torv');
    marked.holding = true;
    sim.tick();
    expect(sim.castAbility(s.id, 'W', marked.pos)).toBe(true);
    ticks(sim, 12);
    expect(s.pack!.mark?.targetId).toBe(marked.id);
    expect(dead(sim, s.id).every((w) => w.wight!.preyId === marked.id)).toBe(true);
    expect(near.hp).toBe(near.maxHp);
    const w = dead(sim, s.id)[0]!;
    const from = { ...w.pos };
    ticks(sim, 10);
    expect(dist(from, w.pos)).toBeGreaterThan(SILTWIGHTS.moveSpeed * 0.5 * 1.2);
    ticks(sim, 60);
    expect(s.pack!.mark).toBeNull();
  });
});

describe('the mark as it is seen', () => {
  it('stands on the victim for as long as the dead hunt it, and rides the wire', () => {
    const { sim, s } = arena();
    const marked = sim.addChampion(1 as TeamId, { x: 79, z: 75 }, 'torv');
    marked.holding = true;
    sim.tick();
    sim.castAbility(s.id, 'W', marked.pos);
    ticks(sim, 12);
    const on = marked.statuses.filter((st) => st.kind === 'hunted');
    expect(on).toHaveLength(1);
    expect(on[0]!.until).toBe(s.pack!.mark!.until);
    expect(ccChips(marked, sim.time)).toContainEqual({ k: 'hunted' });
    ticks(sim, 60);
    expect(marked.statuses.some((st) => st.kind === 'hunted')).toBe(false);
  });
});

describe('Hollow Step', () => {
  it('is refused, unpaid, with none of its dead standing', () => {
    const { sim, s } = arena();
    const mana = s.mana;
    expect(sim.castAbility(s.id, 'E', C)).toBe(false);
    expect(s.mana).toBe(mana);
  });

  it('climbs out where the farthest stood, which crumbles', () => {
    const { sim, s } = arena();
    const near = body(sim, s, { x: 77, z: 75 });
    const far = body(sim, s, { x: 75, z: 84 });
    const at = { ...far.pos };
    expect(sim.castAbility(s.id, 'E', C)).toBe(true);
    expect(dist(s.pos, at)).toBeLessThan(0.01);
    sim.tick();
    expect(sim.units.has(far.id)).toBe(false);
    expect(sim.units.has(near.id)).toBe(true);
  });

  it('does not reach past 12, and not while rooted', () => {
    const { sim, s } = arena();
    body(sim, s, { x: 75, z: 90 });
    expect(sim.castAbility(s.id, 'E', C)).toBe(false);
    body(sim, s, { x: 75, z: 80 });
    s.statuses.push({ kind: 'root', until: sim.time + 1 });
    expect(sim.castAbility(s.id, 'E', C)).toBe(false);
  });
});

// Past R's wind-up (0.55 s), the barrow open.
const OPENED = 13;

describe('Open the Barrow', () => {
  it('lifts the staff for 0.55 s before anything climbs out', () => {
    const { sim, s } = arena();
    expect(sim.castAbility(s.id, 'R', C)).toBe(true);
    ticks(sim, 10);
    expect(dead(sim, s.id)).toHaveLength(0);
    expect(s.pendingSpell?.key).toBe('R');
    ticks(sim, OPENED - 10);
    expect(dead(sim, s.id)).toHaveLength(6);
  });

  it('is broken by a stun during the wind-up, paid all the same', () => {
    const { sim, s } = arena();
    sim.castAbility(s.id, 'R', C);
    ticks(sim, 4);
    s.statuses.push({ kind: 'stun', until: sim.time + 1 });
    ticks(sim, 30);
    expect(dead(sim, s.id)).toHaveLength(0);
    expect(s.pack!.barrow).toBeNull();
    expect(s.cooldowns.R!).toBeGreaterThan(sim.time + 60);
  });

  it('is seen by a foe as a charge landing where Sabran stands, and stepped out of', () => {
    const { sim, s } = arena();
    const foe = sim.addChampion(1 as TeamId, { x: 77, z: 75 }, 'vesk');
    ticks(sim, 1);
    sim.castAbility(s.id, 'R', { x: 90, z: 90 });
    ticks(sim, 1);
    const seen = buildObservation(sim, foe.id)!.units.find((u) => u.id === s.id)!;
    expect(seen.windup).toMatchObject({ key: 'R', x: s.pos.x, z: s.pos.z });
    sim.attachPlaybook(foe.id, LANER_PLAYBOOK);
    const from = dist(foe.pos, s.pos);
    ticks(sim, 9);
    expect(dist(foe.pos, s.pos)).toBeGreaterThan(from + 0.8);
  });

  it('raises 6, every one a Mourner for 6 seconds, then plain again', () => {
    const { sim, s } = arena();
    const old = body(sim, s, { x: 76, z: 75 });
    expect(sim.castAbility(s.id, 'R', C)).toBe(true);
    ticks(sim, OPENED);
    expect(dead(sim, s.id)).toHaveLength(7);
    expect(dead(sim, s.id).every((w) => w.mourner)).toBe(true);
    ticks(sim, 6 * 20 + 2);
    expect(old.mourner).toBe(false);
    expect(dead(sim, s.id).every((w) => !w.mourner)).toBe(true);
    expect(old.maxHp).toBeCloseTo(old.hp);
  });

  it('fuses past the cap, and the fused stay Mourners', () => {
    const { sim, s } = arena();
    for (let i = 0; i < SILTWIGHTS.cap - 2; i++) body(sim, s, { x: 76, z: 75 });
    sim.castAbility(s.id, 'R', C);
    ticks(sim, OPENED + 6 * 20 + 2);
    const up = dead(sim, s.id);
    expect(up).toHaveLength(SILTWIGHTS.cap);
    expect(up.filter((w) => w.mourner)).toHaveLength(4);
  });

  it('slows with every strike of the dead', () => {
    const { sim, s } = arena();
    const prey = minion(sim, 1, { x: 79, z: 75 });
    prey.hp = prey.maxHp = 5000;
    sim.castAbility(s.id, 'R', C);
    let slowed = 0;
    for (let i = 0; i < 100; i++) {
      sim.tick();
      slowed = Math.max(slowed, slowPct(prey, sim.time));
    }
    expect(slowed).toBeCloseTo(0.2);
  });

  it('at rank 3 gets one struck down back up to strike once', () => {
    const { sim, s } = arena(16);
    s.abilityRanks.R = 3;
    sim.castAbility(s.id, 'R', C);
    ticks(sim, OPENED);
    const fallen = dead(sim, s.id)[0]!;
    const ctx = ctxOf(sim);
    ctx.dead.add(fallen.id);
    ctx.killers.set(fallen.id, 999);
    sim.tick();
    const up = dead(sim, s.id).filter((w) => w.wight!.returnUntil !== null);
    expect(up).toHaveLength(1);
    expect(dist(up[0]!.pos, fallen.pos)).toBeLessThan(0.5);
    ticks(sim, 60);
    expect(sim.units.has(up[0]!.id)).toBe(false);
  });
});

describe('the pack finishes', () => {
  const stand = (sim: Sim, at: Vec2, hp: number): Unit => {
    const foe = sim.addChampion(1 as TeamId, at, 'torv');
    foe.holding = true;
    foe.hp = hp;
    return foe;
  };
  // The planet's reach, on the flat arena.
  const finishing = () => {
    const built = arena();
    built.s.pack!.spec = { ...built.s.pack!.spec, finishReach: 4 };
    return built;
  };

  it('turns each of the dead on the weakest foe champion within its reach', () => {
    const { sim, s } = finishing();
    const w = body(sim, s, { x: 77, z: 75 });
    stand(sim, { x: 78.5, z: 75 }, 500);
    const weak = stand(sim, { x: 77, z: 77.5 }, 100);
    ticks(sim, 16);
    expect(w.wight!.preyId).toBe(weak.id);
  });

  it('leaves a weaker one beyond that reach for the nearer', () => {
    const { sim, s } = finishing();
    const w = body(sim, s, { x: 77, z: 75 });
    const near = stand(sim, { x: 78.5, z: 75 }, 500);
    stand(sim, { x: 77, z: 81 }, 100);
    ticks(sim, 16);
    expect(w.wight!.preyId).toBe(near.id);
  });
});

describe('a crowd on the planet', () => {
  it('makes a strike of the dead harder with each champion around past the first, to a limit', () => {
    const { sim, s } = arena();
    s.pack!.spec = { ...s.pack!.spec, crowd: { each: 0.5, cap: 2 } };
    const w = body(sim, s, { x: 73, z: 75 });
    const plain = w.stats.ad;
    let row = 0;
    const come = (team: number) => {
      sim.addChampion(team as TeamId, { x: 83, z: 71 + row++ }, 'torv').holding = true;
      ticks(sim, 6);
    };
    come(1);
    expect(w.stats.ad).toBeCloseTo(plain);
    // A friend is as much of the crowd as a foe.
    come(0);
    expect(w.stats.ad).toBeCloseTo(plain * 1.5);
    come(1);
    expect(w.stats.ad).toBeCloseTo(plain * 2);
    for (let i = 0; i < 4; i++) come(1);
    expect(w.stats.ad).toBeCloseTo(plain * 3);
  });

  it('is a figure of the planet where the fallen come back, and finishing of all of it', () => {
    const seated = (variant: 'respawn' | 'one_life') => {
      const sigils: [string, string] = ['riftstep', 'mend'];
      const { sim, unitIds } = buildRoyaleSim(
        loadPlanet(),
        6,
        [
          { name: 'a', team: 0, championId: 'sabran', sigils },
          { name: 'b', team: 1, championId: 'vesk', sigils },
        ],
        variant,
      );
      return sim.units.get(unitIds[0]!)!.pack!.spec;
    };
    expect(seated('respawn')).toMatchObject({ finishReach: 4, crowd: { each: 0.75, cap: 2.25 } });
    expect(seated('one_life')).toMatchObject({ finishReach: 4, crowd: { each: 0.3, cap: 0.9 } });
    expect(arena().s.pack!.spec).toMatchObject({ finishReach: 0, crowd: { each: 0, cap: 0 } });
    // A body of the planet has four fifths of the health of a 5v5 one.
    expect(seated('respawn').hp).toEqual([80, 270]);
    expect(seated('one_life').hp).toEqual([80, 270]);
    expect(arena().s.pack!.spec.hp).toEqual([100, 340]);
  });
});

describe("a body and a round's extra health", () => {
  // A round of Thornfray landed, every seat Sabran and nobody deciding.
  function round(kind: BoutKind) {
    const picks = boutPicks(3, 8, kind).map(({ bot: _bot, ...p }) => ({
      ...p,
      championId: 'sabran',
    }));
    const { sim, unitIds } = buildBout({ kind, seed: 3, picks });
    land(sim);
    idle(sim, unitIds);
    const s = sim.units.get(unitIds[0]!)!;
    // One body, then what a summoner's own shares make of it on the next tick.
    const body = (): Unit => dead(sim, s.id)[0] ?? rise(ctxOf(sim), s, s.pos)!;
    return { sim, s, mode: sim.royaleMode!, body };
  }
  // What a body has on the planet whatever the round: its own figures and
  // the planet's share of its master's, nothing of a round's.
  function planet(s: Unit): number {
    const [low, high] = s.pack!.spec.hp;
    const share = ROYALE_HP_SCALE * planetTuning('sabran').hp;
    return (low + ((high - low) * (s.level - 1)) / 17) * share;
  }

  it("takes none of the last one standing's", () => {
    const { s, body } = round(LAST_STANDING);
    expect(LAST_STANDING.health).toBeGreaterThan(1);
    expect(body().maxHp).toBeCloseTo(planet(s), 6);
  });

  it("takes none of the hunter's, its master four times as sturdy", () => {
    const { sim, s, mode, body } = round(HUNT);
    setHunter(mode, sim, null);
    const before = body().maxHp;
    const own = s.maxHp;
    setHunter(mode, sim, s.id);
    ticks(sim, 6);
    expect(s.maxHp).toBeCloseTo(own * HUNTER.health, 4);
    expect(body().maxHp).toBeCloseTo(before, 6);
    expect(body().maxHp).toBeCloseTo(planet(s), 6);
  });

  it('grows with what takedowns made of its master, as its master does', () => {
    const { sim, s, mode, body } = round(LAST_STANDING);
    const before = body().maxHp;
    s.stature = 2;
    dress(mode, s, null);
    ticks(sim, 6);
    const grown = statureShares(STATURE, 2, false).health;
    expect(grown).toBeGreaterThan(1);
    expect(body().maxHp).toBeCloseTo(before * grown, 6);
  });
});

describe('the clod of grave-earth', () => {
  it('bursts a little around what the auto hits', () => {
    const { sim, s } = arena();
    const hit = minion(sim, 1, { x: 79, z: 75 });
    const beside = minion(sim, 1, { x: 79.8, z: 75 });
    sim.tick();
    sim.orderAttack(s.id, hit.id);
    ticks(sim, 25);
    expect(hit.hp).toBeLessThan(hit.maxHp);
    const main = hit.maxHp - hit.hp;
    expect(beside.maxHp - beside.hp).toBeGreaterThan(0);
    expect(beside.maxHp - beside.hp).toBeLessThan(main);
  });
});

describe('the content tables', () => {
  it('has five skins, the fifth earned, a price and the lowest health on the roster', () => {
    expect(SKINS.sabran).toHaveLength(5);
    expect(SKINS.sabran![4]!.earned).toBeDefined();
    expect(CHAMPION_PRICES.sabran).toBe(500);
    const s = championDef('sabran')!;
    expect(s.base.hp).toBeLessThan(520);
  });
});
