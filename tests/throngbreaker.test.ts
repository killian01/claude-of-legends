// Throngbreaker (docs/design/throngbreaker.md): a fighter's legendary whose
// Fray adds armor and magic resist for each foe champion close by, up to
// three, held steady between its reads and never summed with itself; built
// but not sold while its release switch is off, for people and bots alike.

import { describe, expect, it } from 'vitest';
import { armorBonus, mrBonus, refreshBuff } from '../src/sim/combat/status';
import {
  FRAY_MAX_FOES,
  FRAY_PER_FOE,
  FRAY_REACH,
  ITEM_PASSIVES,
} from '../src/sim/content/item_passives';
import {
  effectiveItemCost,
  ITEM_LIST,
  ITEMS,
  isSold,
  THRONGBREAKER_RELEASED,
} from '../src/sim/content/items';
import { SHELL_BUILD, unsatisfied } from '../src/sim/playbook/kit';
import { Sim } from '../src/sim/sim';
import type { Unit } from '../src/sim/unit';

const AT = { x: 75, z: 75 };

function fray(foes: number, offset = 3) {
  const sim = new Sim(7);
  const self = sim.addChampion(0, AT, 'dain');
  self.items.push('throngbreaker');
  const others: Unit[] = [];
  for (let i = 0; i < foes; i++) {
    others.push(sim.addChampion(1, { x: AT.x + offset, z: AT.z + i * 0.5 }, 'torv'));
  }
  return { sim, self, others };
}

// Ticks `n`, the bonus read after each one.
function bonuses(sim: Sim, self: Unit, n: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    sim.tick();
    out.push(armorBonus(self, sim.time));
  }
  return out;
}

describe('Throngbreaker', () => {
  it('is a legendary grown from a Stone Bulwark and an Iron Blade', () => {
    const def = ITEMS.throngbreaker!;
    expect(def.tier).toBe(3);
    expect(def.buildsFrom).toEqual(['stone_bulwark', 'iron_blade']);
    expect(effectiveItemCost('throngbreaker', ['stone_bulwark', 'iron_blade'])).toBe(
      def.cost - 1300 - 350,
    );
    expect(ITEM_PASSIVES.throngbreaker?.name).toBe('Fray');
  });

  it('gives armor and magic resist for each foe champion close, up to three', () => {
    for (const n of [0, 1, 2, 3, 5]) {
      const { sim, self } = fray(n);
      const seen = bonuses(sim, self, 12).slice(6);
      const want = Math.min(n, FRAY_MAX_FOES) * FRAY_PER_FOE;
      expect(seen.every((b) => b === want)).toBe(true);
      expect(mrBonus(self, sim.time)).toBe(want);
    }
  });

  it('counts neither allies, the fallen, nor foes past its reach', () => {
    const { sim, self, others } = fray(2);
    sim.addChampion(0, { x: AT.x - 2, z: AT.z }, 'vesk');
    others[0]!.dead = true;
    others[1]!.pos = { x: AT.x + FRAY_REACH + 1, z: AT.z };
    expect(
      bonuses(sim, self, 12)
        .slice(6)
        .every((b) => b === 0),
    ).toBe(true);
  });

  it('follows the count as foes come and go, never summing with itself', () => {
    const { sim, self, others } = fray(3);
    expect(bonuses(sim, self, 10).at(-1)).toBe(3 * FRAY_PER_FOE);
    others[2]!.pos = { x: AT.x + 40, z: AT.z };
    const after = bonuses(sim, self, 10);
    expect(Math.max(...after)).toBe(3 * FRAY_PER_FOE);
    expect(after.slice(5).every((b) => b === 2 * FRAY_PER_FOE)).toBe(true);
    others[0]!.pos = { x: AT.x + 40, z: AT.z };
    others[1]!.pos = { x: AT.x + 40, z: AT.z + 1 };
    expect(bonuses(sim, self, 10).at(-1)).toBe(0);
    expect(self.statuses.filter((s) => s.kind === 'buff' && s.tag === 'fray').length).toBeLessThan(
      2,
    );
  });

  it("keeps its hands off another source's buff of the same size", () => {
    const { sim, self, others } = fray(2);
    bonuses(sim, self, 6);
    refreshBuff(self, sim.time, 10, { armor: 16, mr: 16 });
    others[0]!.pos = { x: AT.x + 40, z: AT.z };
    const after = bonuses(sim, self, 10);
    expect(after.at(-1)).toBe(16 + FRAY_PER_FOE);
  });

  it('is not sold, bought or built toward while its switch is off', () => {
    expect(THRONGBREAKER_RELEASED).toBe(false);
    expect(isSold('throngbreaker')).toBe(false);
    expect(ITEM_LIST.some((i) => i.id === 'throngbreaker')).toBe(false);
    expect(SHELL_BUILD).not.toContain('throngbreaker');
    expect(unsatisfied(['throngbreaker'], [])).toEqual([]);
    const sim = new Sim(7);
    const a = sim.addChampion(0);
    a.items = ['stone_bulwark', 'iron_blade'];
    a.gold = 5000;
    // Standing where the shop sells (a sold item is bought), still refused.
    expect(sim.buyItem(a.id, 'heart_gem')).toBe(true);
    expect(sim.buyItem(a.id, 'throngbreaker')).toBe(false);
    expect(a.items).toEqual(['stone_bulwark', 'iron_blade', 'heart_gem']);
  });
});
