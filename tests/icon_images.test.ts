// Structural gate for the painted icon manifest (src/ui/icon_images.ts).
// The manifest is data-as-code that degrades silently in both directions: an
// id listed without its painting shows a broken image, and a painting shipped
// without its id stays invisible behind the procedural painter. Both are
// caught here. The paintings ship as WebP (scripts/convert_art.mjs).

import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CHAMPION_LIST, CHAMPIONS, UNRELEASED_CHAMPIONS } from '../src/sim/content/champions/index';
import { GRAFTS } from '../src/sim/content/grafts';
import { ITEMS } from '../src/sim/content/items';
import { SIGILS } from '../src/sim/content/sigils';
import {
  ABILITY_ICON_IMAGES,
  GRAFT_ICON_IMAGES,
  graftImageUrl,
  ITEM_ICON_IMAGES,
  SIGIL_ICON_IMAGES,
} from '../src/ui/icon_images';

const ICONS = join(process.cwd(), 'public', 'icons');

function paintingsIn(dir: string): string[] {
  const path = join(ICONS, dir);
  if (!existsSync(path)) return [];
  return readdirSync(path)
    .filter((f) => f.endsWith('.webp'))
    .map((f) => f.slice(0, -5))
    .sort();
}

function listed(set: ReadonlySet<string>): string[] {
  return [...set].sort();
}

describe('painted icon manifest', () => {
  it('lists exactly the ability paintings on disk', () => {
    expect(listed(ABILITY_ICON_IMAGES)).toEqual(paintingsIn('abilities'));
  });

  it('lists exactly the item paintings on disk', () => {
    expect(listed(ITEM_ICON_IMAGES)).toEqual(paintingsIn('items'));
  });

  it('lists exactly the sigil paintings on disk', () => {
    expect(listed(SIGIL_ICON_IMAGES)).toEqual(paintingsIn('sigils'));
  });

  it('lists exactly the Graft paintings on disk', () => {
    expect(listed(GRAFT_ICON_IMAGES)).toEqual(paintingsIn('grafts'));
  });

  it('paints every Bough the drop offers, but those whose painting is asked for', () => {
    // The Boughs come first (the drop offers one to every seat); the
    // Sprouts and Heartwoods join this line as their paintings land. A
    // painting asked for and not yet made waits here, and drops off the list
    // the day it ships.
    const asked = new Set(['second_breath', 'stoneblood', 'hunters_eye', 'last_rush']);
    for (const g of Object.values(GRAFTS)) {
      if (g.grade !== 'bough') continue;
      expect(GRAFT_ICON_IMAGES.has(g.id) !== asked.has(g.id), g.id).toBe(true);
    }
  });

  it('addresses a Graft painting only when it ships', () => {
    expect(graftImageUrl('quakestep')).toMatch(/^\/icons\/grafts\/quakestep\.webp/);
    expect(graftImageUrl('keen_edge')).toBeNull();
  });

  it('paints all four abilities of every released champion', () => {
    for (const champion of CHAMPION_LIST) {
      for (const key of ['Q', 'W', 'E', 'R']) {
        expect(ABILITY_ICON_IMAGES.has(`${champion.id}_${key}`), `${champion.id}_${key}`).toBe(
          true,
        );
      }
    }
  });

  it('paints every item the shop sells, the consumables too', () => {
    for (const id of Object.keys(ITEMS)) expect(ITEM_ICON_IMAGES.has(id), id).toBe(true);
  });

  it('names real champions, keys, items and sigils', () => {
    for (const id of ABILITY_ICON_IMAGES) {
      const cut = id.lastIndexOf('_');
      const champion = id.slice(0, cut);
      const key = id.slice(cut + 1);
      // A champion behind the release switch may have its paintings first.
      expect(CHAMPIONS[champion] ?? UNRELEASED_CHAMPIONS[champion], id).toBeDefined();
      expect(['Q', 'W', 'E', 'R'], id).toContain(key);
    }
    for (const id of ITEM_ICON_IMAGES) expect(ITEMS[id], id).toBeDefined();
    for (const id of SIGIL_ICON_IMAGES) expect(SIGILS[id], id).toBeDefined();
    for (const id of GRAFT_ICON_IMAGES) expect(GRAFTS[id], id).toBeDefined();
  });
});
