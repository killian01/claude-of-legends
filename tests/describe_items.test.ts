// What the shop and the bag say of an item (src/ui/describe.ts): every stat
// it gives and its passive, so no part of a legendary is found out only by
// buying it.

import { describe, expect, it } from 'vitest';
import { ITEM_PASSIVES } from '../src/sim/content/item_passives';
import { ITEM_LIST } from '../src/sim/content/items';
import { describeItem, statLabel } from '../src/ui/describe';

describe('an item in words', () => {
  it('names every stat of every item the shop sells', () => {
    for (const item of ITEM_LIST) {
      const given = Object.values(item.stats).filter((v) => v).length;
      expect(statLabel(item.stats).split(', ').length, item.id).toBe(given);
    }
  });

  it('writes a share of the resistances ignored as a percentage', () => {
    const said = (id: string) => statLabel(ITEM_LIST.find((i) => i.id === id)!.stats);
    expect(said('rendfang')).toContain('+45% Armor Penetration');
    expect(said('void_crystal')).toContain('+35% Magic Penetration');
  });

  it('says the passive of every item that has one', () => {
    for (const item of ITEM_LIST) {
      const passive = ITEM_PASSIVES[item.id];
      if (!passive) continue;
      const text = describeItem(item, statLabel(item.stats)).join(' ');
      expect(text, item.id).toContain(passive.name);
      expect(text, item.id).toContain(passive.description);
    }
  });
});
