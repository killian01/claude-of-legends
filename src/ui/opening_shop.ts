import { effectiveItemCost, ITEMS } from '../sim/content/items';
import { seatShops } from './coach_bar';
import type { GuideMode } from './lane_guide';

// What the top of a match does about the shop, decided without the DOM:
// 'open' the shop opens itself over the base; 'none' it stays shut but the
// start of the match still runs (the feedback line); 'late' this is not the
// top of a live match (a rejoin, a replay), so neither happens. 'call' on a
// phone: the shop would fill the whole screen, so the match opens on the
// map and the Shop button glows until it is tapped (shopCallOn).
export type OpeningShop = 'open' | 'call' | 'none' | 'late';

export function openingShop(at: {
  time: number;
  finished: boolean;
  guide: GuideMode;
  // The Range (CONTEXT.md): the Strikeposts stand in front of the base,
  // where the shop would cover them; the shop stays one press away.
  range: boolean;
  // A phone (a coarse pointer), where the shop covers the whole map.
  touch: boolean;
}): OpeningShop {
  if (at.time >= 5 || at.finished) return 'late';
  // A coach seat's bot buys its own kit (coach_bar.ts seatShops).
  if (!seatShops(at.guide)) return 'late';
  if (at.range) return 'none';
  return at.touch ? 'call' : 'open';
}

// Whether the Shop button still glows: called at the top of the match, and
// neither opened since nor an item owned. The first tap on it opens the
// opening shop proper (it closes after the first buy, as on a desktop).
export function shopCallOn(at: { called: boolean; opened: boolean; items: number }): boolean {
  return at.called && !at.opened && at.items === 0;
}

// What the toast says at the top of a phone's match, so the glow reads.
export const SHOP_CALL_LINE = 'Tap Shop to buy your first item.';

// The opening shop closes itself after a buy that leaves the gold short of
// every item but a drink: the first item is in hand and the match waits
// behind the shop. `gold` and `owned` are as they stand after the buy.
export function closesAfterBuy(gold: number, owned: readonly string[]): boolean {
  for (const def of Object.values(ITEMS)) {
    if (def.drink || def.released === false) continue;
    if (effectiveItemCost(def.id, owned) <= gold) return false;
  }
  return true;
}

// What the opening shop's own line says, so the buy reads as the way in.
export const OPENING_SHOP_LINE = 'Buy the glowing item to start: the shop then closes.';

// The same line while no spell is learned yet: the shop stands over the
// spell bar at the top of a match, so a newcomer who pressed Q, W or E in
// it got nothing and read nothing until the shop was gone. It names the
// next thing to do, in the words of the hands on the screen.
export function openingShopLine(learned: boolean, touch: boolean): string {
  if (learned) return OPENING_SHOP_LINE;
  return touch
    ? `${OPENING_SHOP_LINE} Then tap the + on a spell to learn it.`
    : `${OPENING_SHOP_LINE} Then press Q, W or E to learn your first spell.`;
}

// Whether the spell bar stands above the open shop, the shop drawn short
// enough to end over it: while a skill point waits, the + it asks for is on
// the spell bar, which a desktop shop otherwise covers (at 1280 by 720 it
// reaches the bottom of the screen). A phone's shop fills the screen and
// says to tap the + once it is closed.
export function barOverShop(at: { shopOpen: boolean; compact: boolean; points: number }): boolean {
  return at.shopOpen && !at.compact && at.points > 0;
}

// The tallest the shop may be drawn, in CSS pixels, to end `gap` above the
// spell bar's top: its own top and the bar's top measured from the HUD's.
// Never under `least`, so a very short window keeps a shop to read.
export function shopHeightOverBar(shopTop: number, barTop: number, gap = 10, least = 240): number {
  return Math.max(least, Math.floor(barTop - shopTop - gap));
}

// A move given on the map while the opening shop still stands over it (a
// click on the ground beside the shop, the arrow keys): the player chose
// to go, so the shop steps aside and the order goes through. A practice
// match held its clock behind that shop (game/practice_clock.ts), so the
// click used to walk nowhere until Close was found. The shop opened again
// later is the player's own and stays.
export function closesForMove(at: { openingShopUp: boolean; shopOpen: boolean }): boolean {
  return at.openingShopUp && at.shopOpen;
}

// What the toast says once it has: where the shop went.
export function shopAsideLine(touch: boolean): string {
  return `Shop closed. ${touch ? 'Tap Shop' : 'Press P'} to open it again.`;
}
