import { expect, it } from 'vitest';
import { canFollow } from '../src/game/cast_window';
import { buildRoyaleSim } from '../src/net/replay';
import { basis, offset } from '../src/sim/geo';
import { DROP_S, START_LEVEL } from '../src/sim/royale/types';
import { DT } from '../src/sim/types';
import { loadPlanet } from './royale_planet';

// Two human seats on the Wanderseed. The opponent holds still in melee
// reach so only Primal Howl changes the timing of the three strikes.
function sweep(howl: boolean, after: 'swing' | 'hit' = 'hit') {
  const { sim, unitIds } = buildRoyaleSim(
    loadPlanet(),
    6,
    [
      { team: 0, name: 'Claw', championId: 'rhoka', sigils: ['riftstep', 'mend'] },
      { team: 1, name: 'Foe', championId: 'dain', sigils: ['riftstep', 'mend'] },
    ],
    'respawn',
  );
  while (sim.time < DROP_S + DT) sim.tick();
  const self = sim.units.get(unitIds[0]!)!;
  const foe = sim.units.get(unitIds[1]!)!;
  expect(self.level).toBe(START_LEVEL);
  expect(self.grafts).toHaveLength(0);
  sim.orderStop(foe.id);
  foe.pos = offset(self.pos, basis(self.pos).east, 2);
  expect(sim.ground.isWalkableAt(foe.pos)).toBe(true);

  if (howl) expect(sim.castAbility(self.id, 'E', self.pos)).toBe(true);
  sim.orderAttack(self.id, foe.id);
  const starts: number[] = [];
  const strikes: number[] = [];
  const start = sim.time;
  const bleeds = (time: number) =>
    foe.statuses.filter((s) => s.kind === 'dot' && s.sourceId === self.id && s.until > time);
  let expires = 0;
  let cast: number | undefined;
  while (sim.time - start < 5) {
    const now = sim.time;
    const events = sim.tick();
    for (const e of events) {
      if (e.type === 'attack' && e.unitId === self.id) starts.push(now);
      if (e.type !== 'damage' || !e.strike || e.sourceId !== self.id || e.targetId !== foe.id)
        continue;
      strikes.push(now);
      if (strikes.length === 1) expires = bleeds(now)[0]!.until;
    }
    // Press W on the first tick after seeing the third swing or its impact.
    if (cast === undefined) {
      if ((after === 'swing' ? starts : strikes).length < 3) continue;
      cast = sim.time;
      expect(canFollow(self, 'W', cast)).toBe(true);
      expect(sim.castAbility(self.id, 'W', self.pos)).toBe(true);
      expect(self.pendingSpell?.key).toBe('W');
      continue;
    }
    if (self.pendingSpell) continue;
    expect(strikes).toHaveLength(3);
    expect(starts).toHaveLength(3);
    for (const [i, at] of strikes.entries()) expect(at).toBeGreaterThan(starts[i]!);
    // Read the wounds at the end of W's windup, when the bonus applies.
    // Each active bleed also ticks for a fraction of a point this frame.
    const hits = events.flatMap((e) =>
      e.type === 'damage' && e.sourceId === self.id && e.targetId === foe.id && !e.strike
        ? [e.amount]
        : [],
    );
    expect(now - cast).toBeCloseTo(0.3, 5);
    const stacks = bleeds(now).length;
    expect(hits).toHaveLength(stacks + 1);
    return { third: strikes[2]!, cast, impact: now, expires, stacks, damage: Math.max(...hits) };
  }
  throw new Error('Savage Sweep did not resolve');
}

it('Rhoka needs E before the three attacks to land W with all three bleeds at Solo landing', () => {
  const fast = sweep(true);
  const base = sweep(false);
  expect(fast.impact).toBeLessThan(fast.expires);
  expect(base.third).toBeGreaterThanOrEqual(base.expires);
  expect(fast.stacks).toBe(3);
  expect(base.stacks).toBe(2);
  expect(fast.damage / base.damage).toBeCloseTo(1.45 / 1.3, 6);
});

it('W can start during the third accelerated swing and still land after the strike', () => {
  const early = sweep(true, 'swing');
  expect(early.cast).toBeLessThan(early.third);
  expect(early.impact).toBeGreaterThan(early.third);
  expect(early.impact).toBeLessThan(early.expires);
  expect(early.stacks).toBe(3);
});
