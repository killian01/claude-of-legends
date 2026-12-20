import { describe, expect, it } from 'vitest';
import { practiceHeld } from '../src/game/practice_clock';
import { ITEMS } from '../src/sim/content/items';
import {
  barOverShop,
  closesAfterBuy,
  closesForMove,
  OPENING_SHOP_LINE,
  openingShop,
  openingShopLine,
  SHOP_CALL_LINE,
  shopAsideLine,
  shopCallOn,
  shopHeightOverBar,
} from '../src/ui/opening_shop';

describe('openingShop', () => {
  const top = { time: 0, finished: false, guide: 'play' as const, range: false, touch: false };

  it('opens the shop at the top of a match', () => {
    expect(openingShop(top)).toBe('open');
    expect(openingShop({ ...top, time: 4.9 })).toBe('open');
  });

  it('opens a phone on the map, the Shop button glowing instead', () => {
    expect(openingShop({ ...top, touch: true })).toBe('call');
    expect(openingShop({ ...top, touch: true, range: true })).toBe('none');
    expect(openingShop({ ...top, touch: true, time: 5 })).toBe('late');
    expect(openingShop({ ...top, touch: true, guide: 'coach' })).toBe('late');
  });

  it('keeps it shut in the Range, where it would cover the posts', () => {
    expect(openingShop({ ...top, range: true })).toBe('none');
  });

  it('does nothing past the top of a match', () => {
    expect(openingShop({ ...top, time: 5 })).toBe('late');
    expect(openingShop({ ...top, finished: true })).toBe('late');
    expect(openingShop({ ...top, range: true, time: 30 })).toBe('late');
  });

  it('leaves a coach seat and a replay to themselves', () => {
    expect(openingShop({ ...top, guide: 'coach' })).toBe('late');
    expect(openingShop({ ...top, guide: 'watch', time: 30 })).toBe('late');
  });
});

describe('shopCallOn', () => {
  it('glows from the call until the first tap or the first item', () => {
    expect(shopCallOn({ called: true, opened: false, items: 0 })).toBe(true);
    expect(shopCallOn({ called: true, opened: true, items: 0 })).toBe(false);
    expect(shopCallOn({ called: true, opened: false, items: 1 })).toBe(false);
  });

  it('never glows where the match did not call', () => {
    expect(shopCallOn({ called: false, opened: false, items: 0 })).toBe(false);
  });

  it('names the button it lights', () => {
    expect(SHOP_CALL_LINE).toContain('Tap Shop');
  });
});

describe('closesAfterBuy', () => {
  // The cheapest item but a drink: below it, only a drink is left to buy.
  const cheapest = Math.min(
    ...Object.values(ITEMS)
      .filter((d) => !d.drink)
      .map((d) => d.cost),
  );

  it('closes once the first item leaves the gold short of every other', () => {
    // 505 starting gold, a 400g Heart Gem bought: 105 left.
    expect(closesAfterBuy(105, ['heart_gem'])).toBe(true);
    expect(closesAfterBuy(cheapest - 1, ['heart_gem'])).toBe(true);
  });

  it('stays open while the gold still buys an item, a drink first included', () => {
    expect(closesAfterBuy(455, ['sapdraught'])).toBe(false);
    expect(closesAfterBuy(cheapest, ['heart_gem'])).toBe(false);
  });

  it('counts what the bag already holds toward an upgrade', () => {
    // Owning a component makes its upgrade cheaper than its sticker price.
    const upgrade = Object.values(ITEMS).find((d) => (d.buildsFrom?.length ?? 0) > 0);
    expect(upgrade).toBeDefined();
    if (!upgrade?.buildsFrom) return;
    const owned = [...upgrade.buildsFrom];
    const rest = upgrade.cost - owned.reduce((n, id) => n + (ITEMS[id]?.cost ?? 0), 0);
    expect(closesAfterBuy(rest, owned)).toBe(false);
  });

  it('tells the opening shop that the buy is the way in', () => {
    expect(OPENING_SHOP_LINE).toMatch(/closes/);
  });

  it('says how to learn a spell while none is, in the words of the hands', () => {
    expect(openingShopLine(true, false)).toBe(OPENING_SHOP_LINE);
    expect(openingShopLine(true, true)).toBe(OPENING_SHOP_LINE);
    const mouse = openingShopLine(false, false);
    expect(mouse.startsWith(OPENING_SHOP_LINE)).toBe(true);
    expect(mouse).toMatch(/press Q, W or E to learn/);
    const touch = openingShopLine(false, true);
    expect(touch).toMatch(/tap the \+/);
    expect(touch).not.toMatch(/click|Q, W/);
  });
});

describe('barOverShop', () => {
  it('lifts the spell bar over a desktop shop while a skill point waits', () => {
    expect(barOverShop({ shopOpen: true, compact: false, points: 1 })).toBe(true);
  });

  it('keeps the bar under the shop with no point to spend, on a phone, or with the shop shut', () => {
    expect(barOverShop({ shopOpen: true, compact: false, points: 0 })).toBe(false);
    expect(barOverShop({ shopOpen: true, compact: true, points: 1 })).toBe(false);
    expect(barOverShop({ shopOpen: false, compact: false, points: 1 })).toBe(false);
  });
});

describe('shopHeightOverBar', () => {
  it('ends the shop just over the spell bar', () => {
    // 1280 by 720: the shop opens 29 px down, the bar's top stands at 522.
    expect(shopHeightOverBar(29, 522)).toBe(483);
  });

  it('keeps a shop to read on a very short window', () => {
    expect(shopHeightOverBar(12, 150)).toBe(240);
  });
});

describe('closesForMove', () => {
  it('steps the opening shop aside for a move on the map', () => {
    expect(closesForMove({ openingShopUp: true, shopOpen: true })).toBe(true);
  });

  it('keeps a shop the player opened again, and a shut one', () => {
    expect(closesForMove({ openingShopUp: false, shopOpen: true })).toBe(false);
    expect(closesForMove({ openingShopUp: true, shopOpen: false })).toBe(false);
    expect(closesForMove({ openingShopUp: false, shopOpen: false })).toBe(false);
  });

  it('lets a practice match run once it has: the click walks at once', () => {
    const cover = { turnWall: false, pauseMenu: false, openingShop: true };
    expect(practiceHeld(cover)).toBe(true);
    const aside = !closesForMove({ openingShopUp: true, shopOpen: true });
    expect(practiceHeld({ ...cover, openingShop: aside })).toBe(false);
  });

  it('says where the shop went, in the words of the hands', () => {
    expect(shopAsideLine(false)).toContain('Press P');
    expect(shopAsideLine(true)).toContain('Tap Shop');
  });
});
