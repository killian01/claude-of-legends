// Throngbreaker (docs/design/throngbreaker.md): a fighter's legendary whose
// Fray adds armor and magic resist for each foe champion close by, up to
// three, held steady between its reads and never summed with itself; sold
// to people and built by the house fighters, its count worn by the bag.

import { describe, expect, it } from 'vitest';
import { selfRecord } from '../server/snapshot';
import { armorBonus, mrBonus, refreshBuff } from '../src/sim/combat/status';
import { BOTS, DEFAULT_BOT_ID } from '../src/sim/content/bots';
import { graftRoleOf } from '../src/sim/content/grafts';
import {
  FRAY_MAX_FOES,
  FRAY_PER_FOE,
  FRAY_REACH,
  ITEM_PASSIVES,
  isFray,
} from '../src/sim/content/item_passives';
import { effectiveItemCost, ITEM_LIST, ITEMS, isSold } from '../src/sim/content/items';
import { FIGHTER_BUILD, nextKitStep, roleBuild, SHELL_BUILD } from '../src/sim/playbook/kit';
import { Sim } from '../src/sim/sim';
import type { Unit } from '../src/sim/unit';
import { frayBadge } from '../src/ui/fray_badge';
import { suggestedItem } from '../src/ui/shop_suggestion';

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

  it('is sold, listed and bought with its parts taken in', () => {
    expect(isSold('throngbreaker')).toBe(true);
    expect(ITEM_LIST.some((i) => i.id === 'throngbreaker')).toBe(true);
    const sim = new Sim(7);
    const a = sim.addChampion(0);
    a.items = ['stone_bulwark', 'iron_blade'];
    a.gold = 1200;
    expect(sim.buyItem(a.id, 'throngbreaker')).toBe(true);
    expect(a.items).toEqual(['throngbreaker']);
    expect(a.gold).toBe(0);
  });

  it('is the first legendary of a house fighter, and what the shop lights for one', () => {
    for (const id of ['dain', 'ostrand']) {
      expect(roleBuild(id)).toBe(FIGHTER_BUILD);
      expect(suggestedItem(id, [])).toBe('guard_plate');
      expect(suggestedItem(id, ['stone_bulwark'])).toBe('iron_blade');
      expect(suggestedItem(id, ['stone_bulwark', 'iron_blade'])).toBe('throngbreaker');
    }
    // Everyone else of the shell keeps the build they had.
    expect(roleBuild('korrath')).toBe(SHELL_BUILD);
    expect(SHELL_BUILD).not.toContain('throngbreaker');
    // A Graft still reads a fighter as one of the shell.
    expect(graftRoleOf('dain')).toBe('shell');
  });

  it('joins the parts in a full bag rather than selling one to buy it again', () => {
    // A bag taken over midway: a Guard Plate and a Heart Gem already make
    // the Stone Bulwark the build wants next.
    const bag = ['spirit_ward', 'swiftplate', 'guard_plate', 'worldheart', 'swift_treads'];
    let held = [...bag, 'heart_gem'];
    let gold = 3100;
    for (let i = 0; i < 40; i++) {
      const step = nextKitStep(FIGHTER_BUILD, held, gold);
      if (!step) break;
      expect(step.kind).toBe('buy');
      if (step.kind !== 'buy') break;
      gold -= effectiveItemCost(step.itemId, held);
      for (const part of ITEMS[step.itemId]!.buildsFrom ?? []) {
        const at = held.indexOf(part);
        if (at !== -1) held = held.filter((_, k) => k !== at);
      }
      held.push(step.itemId);
    }
    expect(held).toContain('throngbreaker');
  });

  it('is what a house fighter buys in a match', () => {
    const sim = new Sim(7);
    const me = sim.addChampion(0, undefined, 'dain');
    sim.attachPolicy(me.id, BOTS[DEFAULT_BOT_ID]!.policy);
    me.gold = ITEMS.throngbreaker!.cost + 200;
    for (let i = 0; i < 400 && !me.items.includes('throngbreaker'); i++) sim.tick();
    expect(me.items).toContain('throngbreaker');
  });
});

describe('Fray on the bag', () => {
  const world = (sim: Sim, hidden: readonly number[] = []) => ({
    units: sim.units,
    isVisible: (_team: number, id: number) => !hidden.includes(id),
  });

  it('counts what the passive counts, for its carrier alone', () => {
    for (const n of [0, 1, 3, 5]) {
      const { sim, self } = fray(n);
      expect(frayBadge(world(sim), self.id)).toBe(Math.min(n, FRAY_MAX_FOES));
    }
    const { sim, self } = fray(2);
    self.items = ['worldheart'];
    expect(frayBadge(world(sim), self.id)).toBe(0);
  });

  it('tells the player of its bonus by the slot alone, never by a status', () => {
    const { sim, self } = fray(1);
    bonuses(sim, self, 6);
    expect(self.statuses.some(isFray)).toBe(true);
    const told = selfRecord(self, sim.time, { ack: 0, ackAt: 0 });
    expect(told.statuses.filter((s) => s.k === 'buff')).toEqual([]);
  });

  it('is silent on a foe the player cannot see, and once the carrier falls', () => {
    const { sim, self, others } = fray(2);
    expect(frayBadge(world(sim, [others[0]!.id]), self.id)).toBe(1);
    self.dead = true;
    expect(frayBadge(world(sim), self.id)).toBe(0);
  });
});
