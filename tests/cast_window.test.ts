import { describe, expect, it } from 'vitest';
import {
  bufferCast,
  bufferedStep,
  canFollow,
  castWait,
  missingAlly,
} from '../src/game/cast_window';
import { allyDashTarget } from '../src/sim/combat/ally_dash';
import { CHAMPIONS } from '../src/sim/content/champions';
import { Sim } from '../src/sim/sim';
import { createChampion } from '../src/sim/unit';
import { aimFocus } from '../src/ui/aim_focus';

const kit = CHAMPIONS.korrath!.abilities;
const make = () => createChampion(1, 0, { x: 2, z: 5 }, CHAMPIONS.korrath!);

describe('the last ticks before a spell is ready', () => {
  it('preserves the release point on either ground, including the last allowed tick', () => {
    const aim = { x: 1, y: 3, z: -2 };
    const p = bufferCast('W', aim, 4, 4.15, 500);
    aim.z = 3;
    expect(p?.aim).toEqual({ x: 1, y: 3, z: -2 });
    expect(bufferCast('Q', aim, 4, 4.16, 500)).toBeNull();
    expect(bufferCast('Q', aim, 4, 4, 500)).toBeNull();
    if (p?.kind !== 'buffer') throw new Error('expected a buffered press');
    expect(bufferedStep(p, 4.1, 640, 4.15)).toBe('wait');
    expect(bufferedStep(p, 4.15, 670, 4.15)).toBe('fire');
    expect(bufferedStep(p, 4.1, 640, 4.1)).toBe('fire');
    expect(bufferedStep(p, 4.1, 640, 5.1)).toBe('cancel');
    expect(bufferedStep(p, 4.15, 800, 4.15)).toBe('cancel');
    expect(bufferedStep(p, 4.4, 650, 4.4)).toBe('cancel');
  });
  it('checks the longest lock while keeping stationary spells usable during a root', () => {
    const u = make();
    u.statuses.push(
      { kind: 'root', until: 2.4 },
      { kind: 'airborne', until: 2.1 },
      { kind: 'stun', until: 1.9 },
    );
    u.cooldowns.Q = 2.04;
    expect(castWait(u, kit.Q, 'Q', 2, false)).toEqual({ ready: 2.1, reason: 'Airborne' });
    expect(castWait(u, kit.Q, 'Q', 2.2, false).ready).toBe(2.2);
    expect(castWait(u, kit.R, 'R', 2, false)).toEqual({ ready: 2.4, reason: 'Rooted' });
    u.cooldowns.R = 9;
    expect(castWait(u, kit.R, 'R', 2, true).ready).toBe(2.4);
    expect(castWait(u, kit.R, 'R', 3, true).ready).toBe(3);
    expect(castWait(u, kit.R, 'R', 3, false).ready).toBe(9);
  });
  it('keeps the first windup until it resolves but permits instant weaving', () => {
    const u = make();
    u.pendingSpell = { key: 'Q', resolveAt: 1.3, aim: { x: 1, z: 0 } };
    expect(castWait(u, kit.R, 'R', 1.2, false)).toEqual({ ready: 1.3, reason: 'Casting' });
    expect(castWait(u, kit.R, 'R', 1.3, false).ready).toBeGreaterThan(1.3);
    expect(castWait(u, kit.E, 'E', 1.2, false).ready).toBe(1.2);
    u.pendingSpell = null;
    expect(castWait(u, kit.R, 'R', 1.35, false).ready).toBe(1.35);
  });
  it('waits for the charge store to actually refill', () => {
    const u = make();
    const charged = CHAMPIONS.nisk!.abilities.R;
    u.charges.R = { count: 0, nextAt: 5 };
    expect(castWait(u, charged, 'R', 4, false)).toEqual({ ready: 5, reason: 'Recharging' });
    expect(castWait(u, charged, 'R', 5, false).ready).toBeGreaterThan(5);
    u.charges.R.count = 1;
    expect(castWait(u, charged, 'R', 5, false).ready).toBe(5);
  });
  it('releases a second paid windup only after the actual sim deals the first hit', () => {
    const sim = new Sim(3);
    const a = sim.addChampion(0, { x: 75, z: 75 }, 'korrath');
    const b = sim.addChampion(1, { x: 77, z: 75 }, 'dain');
    a.abilityRanks = { Q: 1, W: 1, E: 1, R: 1 };
    a.level = 6;
    b.holding = true;
    expect(sim.castAbility(a.id, 'Q', b.pos)).toBe(true);
    for (let i = 0; i < 4; i++) sim.tick();
    const p = bufferCast('R', b.pos, sim.time, castWait(a, kit.R, 'R', sim.time, false).ready, 0);
    if (p?.kind !== 'buffer') throw new Error('expected a buffered ultimate');
    for (let i = 1; i <= 5; i++) {
      sim.tick();
      const ready = castWait(a, kit.R, 'R', sim.time, false).ready;
      if (bufferedStep(p, sim.time, i * 50, ready) !== 'fire') continue;
      expect(b.hp).toBeLessThan(b.maxHp);
      expect(sim.castAbility(a.id, p.key, p.aim)).toBe(true);
      break;
    }
    expect(a.pendingSpell?.key).toBe('R');
  });
});

describe('aim help', () => {
  it('only suggests a learned, affordable follow-up that is ready to cast', () => {
    const u = createChampion(2, 0, { x: 2, z: 5 }, CHAMPIONS.ashvyn!);
    u.abilityRanks.W = 0;
    expect(canFollow(u, 'W', 1)).toBe(false);
    u.abilityRanks.W = 1;
    u.cooldowns.W = 2;
    expect(canFollow(u, 'W', 1)).toBe(false);
    expect(canFollow(u, 'W', 2)).toBe(true);
    u.statuses.push({ kind: 'root', until: 3 });
    expect(canFollow(u, 'W', 2)).toBe(false);
    u.passiveStacks = 2;
    expect(canFollow(u, 'W', 4)).toBe(false);
    u.passiveStacks = 1;
    u.mana = 0;
    expect(canFollow(u, 'W', 4)).toBe(false);
    const k = make();
    k.abilityRanks.Q = 1;
    k.statuses.push({ kind: 'root', until: 5 });
    expect(canFollow(k, 'Q', 1)).toBe(true);
  });
  it('offers the closest live teammate on tap and checks the chosen area on a drag', () => {
    const sim = new Sim(7);
    const a = sim.addChampion(0, { x: 75, z: 75 }, 'dain');
    const enemy = sim.addChampion(1, { x: 76, z: 75 }, 'dain');
    const w = CHAMPIONS.dain!.abilities.W;
    const pick = () => allyDashTarget({ units: sim.units }, a, a.pos, w.castRange, w.castRange);
    expect(pick()).toBeNull();
    expect(missingAlly(sim, a, w, enemy.pos)).toBe(true);
    const ally = sim.addChampion(0, { x: 71, z: 75 }, 'korrath');
    sim.addChampion(0, { x: 81, z: 75 }, 'fenn');
    expect(pick()?.id).toBe(ally.id);
    expect(missingAlly(sim, a, w, ally.pos)).toBe(false);
    expect(missingAlly(sim, a, w, enemy.pos)).toBe(true);
    ally.dead = true;
    expect(missingAlly(sim, a, w, ally.pos)).toBe(true);
    expect(missingAlly(sim, a, kit.R, ally.pos)).toBe(false);
  });
  it('draws the conditional area from the kit, leaving ordinary lines and zones alone', () => {
    expect(aimFocus(CHAMPIONS.ashvyn!.abilities.E.spec)).toEqual({ kind: 'line', from: 6 });
    expect(aimFocus(CHAMPIONS.dain!.abilities.R.spec)).toEqual({
      kind: 'center',
      inner: 2.2,
      outer: 6,
    });
    expect(aimFocus(kit.R.spec)).toEqual({ kind: 'center', inner: 1.5, outer: 3 });
    expect(aimFocus(kit.E.spec)).toBeUndefined();
    expect(aimFocus(CHAMPIONS.ashvyn!.abilities.R.spec)).toBeUndefined();
  });
});
