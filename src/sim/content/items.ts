// The launch shop: about 20 items in 2 tiers (ADR and game definition).
// Tier 1 items are components; tier 2 items build from them and their cost is
// the COMBINED price (owning a component discounts it). Some tier 3 items
// carry signature passives (src/sim/content/item_passives.ts); actives are
// still a community frontier.

export interface ItemStats {
  hp?: number;
  mana?: number;
  ad?: number;
  ap?: number;
  armor?: number;
  mr?: number;
  attackSpeedPct?: number;
  moveSpeed?: number;
  // Flat penetration: ignores that much of the target's armor or mr.
  armorPen?: number;
  mrPen?: number;
  // Percent penetration: shreds a fraction of the resist BEFORE flat pen,
  // so it scales against stacked tanks instead of squishies.
  armorPenPct?: number;
  mrPenPct?: number;
}

export interface ItemDef {
  id: string;
  name: string;
  cost: number;
  tier: 1 | 2 | 3;
  stats: ItemStats;
  buildsFrom?: readonly string[];
  // A consumable (CONTEXT.md: Sapdraught): drunk from its bag slot, it
  // gives `heal` health spread over `seconds` and leaves the bag.
  drink?: { heal: number; seconds: number };
  // false: built but not yet sold, its release switch off. Absent from
  // ITEM_LIST (the shop, the playbook editor) and refused by the sim's buy.
  released?: false;
}

// Throngbreaker (item_passives.ts, Fray): a bruiser's legendary that
// grows tougher the more foes press around it. The switch that sells it
// (docs/design/throngbreaker.md); its painting shipped with it.
export const THRONGBREAKER_RELEASED: boolean = true;

const T1: readonly ItemDef[] = [
  { id: 'iron_blade', name: 'Iron Blade', cost: 350, tier: 1, stats: { ad: 10 } },
  { id: 'spark_rod', name: 'Spark Rod', cost: 435, tier: 1, stats: { ap: 20 } },
  { id: 'guard_plate', name: 'Guard Plate', cost: 300, tier: 1, stats: { armor: 15 } },
  { id: 'null_cloak', name: 'Null Cloak', cost: 450, tier: 1, stats: { mr: 15 } },
  { id: 'heart_gem', name: 'Heart Gem', cost: 400, tier: 1, stats: { hp: 150 } },
  { id: 'mind_gem', name: 'Mind Gem', cost: 350, tier: 1, stats: { mana: 200 } },
  { id: 'swift_fang', name: 'Swift Fang', cost: 300, tier: 1, stats: { attackSpeedPct: 0.12 } },
  { id: 'traveler_soles', name: 'Traveler Soles', cost: 300, tier: 1, stats: { moveSpeed: 0.25 } },
];

// Offensive tier 2 stats run HOT on purpose (snowball review): a gold lead
// spent on damage must feel decisive. Defensive items stay put so stacking
// tanks cannot keep pace, and the two penetration items are the explicit
// anti-tank answer.
const T2: readonly ItemDef[] = [
  {
    id: 'warbrand',
    name: 'Warbrand',
    cost: 1300,
    tier: 2,
    stats: { ad: 56 },
    buildsFrom: ['iron_blade', 'iron_blade'],
  },
  {
    id: 'storm_staff',
    name: 'Storm Staff',
    cost: 1600,
    tier: 2,
    stats: { ap: 105 },
    buildsFrom: ['spark_rod', 'spark_rod'],
  },
  {
    id: 'sunder_axe',
    name: 'Sunder Axe',
    cost: 1350,
    tier: 2,
    stats: { ad: 30, armorPenPct: 0.35 },
    buildsFrom: ['iron_blade', 'traveler_soles'],
  },
  {
    id: 'void_crystal',
    name: 'Void Crystal',
    cost: 1450,
    tier: 2,
    stats: { ap: 50, mrPenPct: 0.35 },
    buildsFrom: ['spark_rod', 'null_cloak'],
  },
  {
    id: 'stone_bulwark',
    name: 'Stone Bulwark',
    cost: 1300,
    tier: 2,
    stats: { armor: 20, hp: 180 },
    buildsFrom: ['guard_plate', 'heart_gem'],
  },
  {
    id: 'spirit_ward',
    name: 'Spirit Ward',
    cost: 1400,
    tier: 2,
    stats: { mr: 20, hp: 180 },
    buildsFrom: ['null_cloak', 'heart_gem'],
  },
  {
    id: 'colossus_heart',
    name: 'Colossus Heart',
    cost: 1400,
    tier: 2,
    stats: { hp: 350 },
    buildsFrom: ['heart_gem', 'heart_gem'],
  },
  {
    id: 'archmind',
    name: 'Archmind',
    cost: 1300,
    tier: 2,
    stats: { ap: 60, mana: 300 },
    buildsFrom: ['mind_gem', 'spark_rod'],
  },
  {
    id: 'windrazor',
    name: 'Windrazor',
    cost: 1150,
    tier: 2,
    stats: { ad: 35, attackSpeedPct: 0.35 },
    buildsFrom: ['swift_fang', 'iron_blade'],
  },
  {
    id: 'titan_cleaver',
    name: 'Titan Cleaver',
    cost: 1250,
    tier: 2,
    stats: { ad: 35, hp: 200 },
    buildsFrom: ['iron_blade', 'heart_gem'],
  },
  {
    id: 'runeblade',
    name: 'Runeblade',
    cost: 1300,
    tier: 2,
    stats: { ad: 28, ap: 42 },
    buildsFrom: ['iron_blade', 'spark_rod'],
  },
  {
    id: 'swiftplate',
    name: 'Swiftplate',
    cost: 1050,
    tier: 2,
    stats: { armor: 25, attackSpeedPct: 0.2 },
    buildsFrom: ['guard_plate', 'swift_fang'],
  },
  {
    id: 'clarity_stone',
    name: 'Clarity Stone',
    cost: 1250,
    tier: 2,
    stats: { mr: 20, mana: 250 },
    buildsFrom: ['mind_gem', 'null_cloak'],
  },
  {
    id: 'swift_treads',
    name: 'Swift Treads',
    cost: 900,
    tier: 2,
    stats: { moveSpeed: 0.55 },
    buildsFrom: ['traveler_soles', 'traveler_soles'],
  },
];

// Tier 3 (snowball review): a big lead was ~3000 g of unspendable dead gold
// against a 6-slot tier-2 ceiling. Legendary upgrades give the fed player
// something decisive to buy; each consumes a finished item plus a component.
const T3: readonly ItemDef[] = [
  {
    id: 'doombrand',
    name: 'Doombrand',
    cost: 2900,
    tier: 3,
    stats: { ad: 95 },
    buildsFrom: ['warbrand', 'iron_blade'],
  },
  {
    id: 'tempest_core',
    name: 'Tempest Core',
    cost: 3200,
    tier: 3,
    // Firstbolt (item_passives.ts) carries part of its power: 160, not 175.
    stats: { ap: 160 },
    buildsFrom: ['storm_staff', 'spark_rod'],
  },
  {
    id: 'rendfang',
    name: 'Rendfang',
    cost: 2900,
    tier: 3,
    stats: { ad: 55, armorPenPct: 0.45 },
    buildsFrom: ['sunder_axe', 'iron_blade'],
  },
  {
    id: 'null_engine',
    name: 'Null Engine',
    cost: 3000,
    tier: 3,
    stats: { ap: 90, mrPenPct: 0.45 },
    buildsFrom: ['void_crystal', 'spark_rod'],
  },
  {
    id: 'skyshear',
    name: 'Skyshear',
    cost: 2800,
    tier: 3,
    stats: { ad: 60, attackSpeedPct: 0.55, moveSpeed: 0.35 },
    buildsFrom: ['windrazor', 'swift_fang'],
  },
  {
    id: 'worldheart',
    name: 'Worldheart',
    cost: 3000,
    tier: 3,
    stats: { hp: 650, armor: 25, mr: 25 },
    buildsFrom: ['colossus_heart', 'guard_plate'],
  },
  {
    id: 'throngbreaker',
    name: 'Throngbreaker',
    cost: 2850,
    tier: 3,
    // Fray (item_passives.ts) carries the rest of its defence: up to 24
    // armor and magic resist with three foes close.
    stats: { ad: 40, hp: 300, armor: 20 },
    buildsFrom: ['stone_bulwark', 'iron_blade'],
    ...(THRONGBREAKER_RELEASED ? {} : { released: false as const }),
  },
];

// Consumables: no stats, so the recalc folds nothing in. Kept out of
// ITEM_LIST, the build items the shop and the playbook editor list.
const CONSUMABLES: readonly ItemDef[] = [
  {
    id: 'sapdraught',
    name: 'Sapdraught',
    cost: 50,
    tier: 1,
    stats: {},
    drink: { heal: 150, seconds: 10 },
  },
];

export const ITEMS: Readonly<Record<string, ItemDef>> = Object.fromEntries(
  [...T1, ...T2, ...T3, ...CONSUMABLES].map((i) => [i.id, i]),
);

// Whether the shop sells it: a known item whose release switch is on.
export function isSold(itemId: string): boolean {
  const def = ITEMS[itemId];
  return def !== undefined && def.released !== false;
}

// The price after consuming owned components, mirroring the sim's buy rule.
export function effectiveItemCost(itemId: string, owned: readonly string[]): number {
  const def = ITEMS[itemId];
  if (!def) return Number.POSITIVE_INFINITY;
  let discount = 0;
  const consumed: number[] = [];
  for (const compId of def.buildsFrom ?? []) {
    const idx = owned.findIndex((it, i) => it === compId && !consumed.includes(i));
    if (idx !== -1) {
      consumed.push(idx);
      discount += ITEMS[compId]?.cost ?? 0;
    }
  }
  return def.cost - discount;
}

// At most two carried, so a bag is never filled with them (the shop and
// the house kits read the same rule).
export const DRAUGHT_CARRY = 2;

export function mayCarryDraught(bag: readonly string[]): boolean {
  return bag.filter((id) => ITEMS[id]?.drink).length < DRAUGHT_CARRY;
}

// The first bag slot holding a consumable, -1 when none does: the slot a
// person's Drink button and a bot's drink play both reach for.
export function draughtSlot(bag: readonly string[]): number {
  return bag.findIndex((id) => ITEMS[id]?.drink !== undefined);
}

export const ITEM_LIST: readonly ItemDef[] = [...T1, ...T2, ...T3].filter(
  (i) => i.released !== false,
);

// What the shop sells besides the build: its own section.
export const CONSUMABLE_LIST: readonly ItemDef[] = CONSUMABLES;
