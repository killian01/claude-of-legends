// What the bots know about a summoned pack (src/sim/playbook/pack_play.ts,
// docs/design/sabran.md, "How a bot plays it, and fights it"): the two
// rules every bot fights one with, the step back from a great pack, how
// the sexton is played, and that the playbook bots and the battle royale's
// both do it.

import { describe, expect, it } from 'vitest';
import { BOTS } from '../src/sim/content/bots';
import { houseName, houseSeats, laneStyleFor } from '../src/sim/content/bots/house';
import { SEXTON } from '../src/sim/content/bots/sexton';
import { championDef } from '../src/sim/content/champions';
import { dist, type Vec3 } from '../src/sim/geo';
import {
  clearPackCast,
  deadInReach,
  packEdge,
  packStand,
  sextonCast,
  sextonInReach,
} from '../src/sim/playbook/pack_play';
import { validatePlaybook } from '../src/sim/playbook/validate';
import type { ObsSelf, ObsUnit } from '../src/sim/policy';
import { Rng } from '../src/sim/rng';
import { pickTarget } from '../src/sim/royale/bot/fight';
import { along } from '../src/sim/royale/layout';
import { Sim } from '../src/sim/sim';
import type { CombatCtx } from '../src/sim/sim_context';
import type { TeamId, Vec2 } from '../src/sim/types';
import { rise, wightsOf } from '../src/sim/wights/rise';
import { R } from './royale_fixture';
import { east, enemy, here, normal, obs, play, royale, sense, sure, yard } from './thornfray_obs';

const at = (x: number, z: number): Vec2 => ({ x, z });
const ME = at(75, 75);

function row(id: number, kind: ObsUnit['kind'], p: Vec2, extra: Partial<ObsUnit> = {}): ObsUnit {
  return { id, kind, friendly: false, x: p.x, z: p.z, hpFrac: 1, radius: 0.35, ...extra };
}
const foeWight = (id: number, p: Vec2, extra: Partial<ObsUnit> = {}) => row(id, 'wight', p, extra);
const myWight = (id: number, p: Vec2) => row(id, 'wight', p, { friendly: true, ownerId: 1 });
const champ = (id: number, championId: string, p: Vec2) =>
  row(id, 'champion', p, { championId, radius: 0.6 });

function self(championId: string, ready: Partial<ObsSelf['abilityReady']> = {}): ObsSelf {
  return {
    id: 1,
    x: ME.x,
    z: ME.z,
    championId,
    abilityReady: { Q: false, W: false, E: false, R: false, ...ready },
    abilityRanks: { Q: 1, W: 1, E: 1, R: 1 },
    attackRange: 5,
    attackReadyAt: 0,
    recalling: false,
  } as unknown as ObsSelf;
}

describe('a sexton is worth more than its dead, and than who stands by it', () => {
  it('is picked in reach, the nearest of two, none past the reach', () => {
    const vesk = champ(2, 'vesk', at(77, 75));
    const sabran = champ(3, 'sabran', at(80, 75));
    expect(sextonInReach(ME, [vesk, sabran], 8)?.id).toBe(3);
    expect(sextonInReach(ME, [vesk, sabran], 4)).toBeNull();
    expect(sextonInReach(ME, [vesk], 8)).toBeNull();
  });
});

describe('an area spell goes onto a pack of three with no champion to spend it on', () => {
  const caster = (() => {
    // A roster champion with a damaging area spell on a key, found in data.
    const def = championDef('sylra')!;
    const key = (['Q', 'W', 'E'] as const).find((k) => {
      const spec = def.abilities[k].spec;
      return spec.kind === 'zone' || spec.kind === 'burst' || spec.kind === 'cone';
    })!;
    return { id: def.id, key };
  })();
  const pack = [foeWight(5, at(78, 75)), foeWight(6, at(78.6, 75.4)), foeWight(7, at(78.4, 74.5))];

  it('casts on three, not on two, never past a champion in the spell reach', () => {
    const s = self(caster.id, { [caster.key]: true });
    expect(clearPackCast(ME, s, pack)?.key).toBe(caster.key);
    expect(clearPackCast(ME, s, pack.slice(0, 2))).toBeNull();
    expect(clearPackCast(ME, s, [...pack, champ(2, 'vesk', at(78, 76))])).toBeNull();
    expect(clearPackCast(ME, self(caster.id), pack)).toBeNull();
  });

  it('aims for the Mourners first', () => {
    const s = self(caster.id, { [caster.key]: true });
    const far = [8, 9, 10].map((id) =>
      foeWight(id, at(72, 75 + (id - 9) * 0.5), { mourner: true }),
    );
    const aim = clearPackCast(ME, s, [...pack, ...far])!.aim;
    expect(aim.x).toBeLessThan(75);
  });
});

describe('a great pack is not stood in', () => {
  const around = [...Array(8)].map((_, i) =>
    foeWight(10 + i, at(76 + (i % 3) * 0.4, 74 + i * 0.3)),
  );

  it('is stepped out of with 8 around and no dash up, the attack still cooling', () => {
    const s = { ...self('vesk'), attackReadyAt: 100 };
    const edge = packEdge(ME, s, around, 10)!;
    expect(edge.x).toBeLessThan(ME.x);
    expect(packEdge(ME, s, around.slice(0, 7), 10)).toBeNull();
  });

  it('holds when a champion can be struck now', () => {
    const prey = champ(2, 'sabran', at(73, 75));
    expect(packEdge(ME, self('vesk'), [...around, prey], 10)).toBeNull();
  });
});

describe('the dead are struck back when there is nothing better', () => {
  it('takes the nearest one its attack reaches as it stands', () => {
    const units = [foeWight(5, at(79, 75)), foeWight(6, at(77, 75)), foeWight(7, at(95, 75))];
    expect(deadInReach(ME, self('vesk'), units)?.id).toBe(6);
    expect(deadInReach(ME, self('vesk'), units.slice(2))).toBeNull();
  });
});

describe('how the sexton is played', () => {
  const foe = champ(2, 'vesk', at(83, 75));
  const crowd = (n: number, p: Vec2) =>
    [...Array(n)].map((_, i) => myWight(20 + i, at(p.x + (i % 4) * 0.3, p.z + i * 0.2)));

  it('opens the barrow with 8 up and a champion among them, or when dived', () => {
    const s = self('sabran', { R: true });
    expect(sextonCast(ME, s, [...crowd(8, at(82, 74)), foe])?.key).toBe('R');
    expect(sextonCast(ME, s, [...crowd(7, at(82, 74)), foe])).toBeNull();
    expect(sextonCast(ME, s, [champ(2, 'vesk', at(78, 75))])?.key).toBe('R');
  });

  it('steps through the hollow from a champion on it with none of the dead between', () => {
    const s = self('sabran', { E: true });
    const near = champ(2, 'vesk', at(78, 75));
    expect(sextonCast(ME, s, [near, myWight(20, at(68, 75))])?.key).toBe('E');
    // One stands between: no need.
    expect(
      sextonCast(ME, s, [near, myWight(20, at(76.5, 75)), myWight(21, at(68, 75))]),
    ).toBeNull();
    // None far enough to be worth the way.
    expect(sextonCast(ME, s, [near, myWight(20, at(75, 76.5))])).toBeNull();
  });

  it('marks the champion the most of the dead can reach', () => {
    const s = self('sabran', { W: true });
    const a = champ(2, 'vesk', at(82, 75));
    const b = champ(3, 'sylra', at(75, 83));
    const cast = sextonCast(ME, s, [a, b, ...crowd(3, at(75, 80))])!;
    expect(cast.key).toBe('W');
    expect(cast.aim.z).toBeGreaterThan(80);
  });

  it('cracks the ground across a champion, or onto a wave of two', () => {
    const s = self('sabran', { Q: true });
    expect(sextonCast(ME, s, [champ(2, 'vesk', at(81, 75))])?.key).toBe('Q');
    const wave = [row(5, 'minion', at(80, 75)), row(6, 'minion', at(81, 75))];
    expect(sextonCast(ME, s, wave)?.key).toBe('Q');
    expect(sextonCast(ME, s, wave.slice(0, 1))).toBeNull();
  });

  it('stands behind its dead once they are on the foe', () => {
    const s = self('sabran');
    const dead = crowd(4, at(81.5, 74.5));
    const from = at(80, 75);
    const stand = packStand(from, s, [...dead, foe], foe)!;
    expect(stand.x).toBeLessThan(from.x);
    expect(dist(stand, at(81.9, 74.8))).toBeCloseTo(7, 0);
    expect(packStand(from, s, [...dead.slice(0, 2), foe], foe)).toBeNull();
  });
});

describe('the Sexton, the house style that goes with its champion', () => {
  it('is a valid playbook in the registry, posted on a Sabran seat, the draw still made', () => {
    expect(validatePlaybook(SEXTON.playbook).ok).toBe(true);
    expect(BOTS.sexton).toBe(SEXTON);
    expect(houseName('sexton')).toBe('House sexton');
    const a = new Rng(5);
    const b = new Rng(5);
    expect(laneStyleFor('sabran', a)).toBe('sexton');
    expect(laneStyleFor('vesk', b)).not.toBe('sexton');
    expect(a.next()).toBe(b.next());
    for (let seed = 1; seed <= 20; seed++) {
      for (const s of houseSeats([], new Rng(seed))) expect(s.bot).not.toBe('sexton');
    }
  });

  it('raises a pack and brings a foe down in a match of its own', () => {
    const sim = new Sim(11);
    const me = sim.addChampion(0 as TeamId, ME, 'sabran');
    const foe = sim.addChampion(1 as TeamId, at(83, 75), 'vesk');
    sim.attachPlaybook(me.id, SEXTON.playbook!);
    sim.attachPolicy(foe.id, () => ({ kind: 'noop' }));
    const ctx = (sim as unknown as { ctx(): CombatCtx }).ctx();
    let most = 0;
    for (let i = 0; i < 400 && foe.deaths === 0; i++) {
      sim.tick();
      most = Math.max(most, wightsOf(ctx, me.id).length);
    }
    expect(most).toBeGreaterThanOrEqual(4);
    expect(foe.hp).toBeLessThan(foe.maxHp * 0.6);
  });

  it('keeps its crowd rather than recalling', () => {
    const sim = new Sim(12);
    const me = sim.addChampion(0 as TeamId, ME, 'sabran');
    const ctx = (sim as unknown as { ctx(): CombatCtx }).ctx();
    for (let i = 0; i < 6; i++) rise(ctx, me, at(76 + i * 0.3, 76));
    me.hp = me.maxHp * 0.3;
    sim.attachPlaybook(me.id, SEXTON.playbook!);
    for (let i = 0; i < 40; i++) {
      sim.tick();
      expect(me.statuses.some((s) => s.kind === 'recall')).toBe(false);
    }
  });
});

describe('the battle royale bot and a pack', () => {
  const sph = (m: number): Vec3 => along(here, east, m, R);
  const scene = (units: ObsUnit[], over: Partial<ObsSelf> = {}) =>
    obs(units, royale({ id: 'x', base: 'oneLife', playS: 600 } as never, false, { dusk: yard() }), {
      ...over,
    });

  it('turns on the sexton rather than a nearer champion of the same health', () => {
    const dain = enemy(2, sph(3), { championId: 'dain', hpFrac: 0.6 });
    const other = enemy(3, sph(5), { championId: 'sylra', hpFrac: 0.6 });
    const sexton = enemy(3, sph(5), { championId: 'sabran', hpFrac: 0.6 });
    const picked = (second: ObsUnit) => pickTarget(sense(scene([dain, second]), normal, null))?.id;
    expect(picked(other)).toBe(2);
    expect(picked(sexton)).toBe(3);
  });

  it('spends an area spell on a pack with no champion about', () => {
    const wights = [0, 0.5, 1].map((d, i) =>
      enemy(10 + i, sph(3 + d), { kind: 'wight', championId: undefined, radius: 0.35 }),
    );
    const o = scene(wights, {
      championId: 'sylra',
      abilityReady: { Q: true, W: true, E: true, R: false },
    });
    const read = play(o, sure(normal), null);
    expect(read.why).toBe('pack');
    expect(read.a.kind).toBe('cast');
    expect(sense(o, normal, null).enemies).toHaveLength(0);
  });

  it('strikes back at one or two of the dead with nobody else about', () => {
    const wights = [enemy(10, sph(3), { kind: 'wight', championId: undefined, radius: 0.35 })];
    const read = play(scene(wights, { struckAt: 19.5 }), sure(normal), null);
    expect(read.a).toEqual({ kind: 'attack', targetId: 10 });
  });

  it('plays its own pack: cracks the ground on a champion in reach', () => {
    const o = scene([enemy(2, sph(6))], {
      championId: 'sabran',
      abilityReady: { Q: true, W: false, E: false, R: false },
    });
    expect(play(o, sure(normal), null).a).toMatchObject({ kind: 'cast', key: 'Q' });
  });
});
