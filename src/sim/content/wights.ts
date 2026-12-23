// The Siltwights (docs/design/sabran.md, ADR 0038): every number of the
// body Sabran's knock raises and of the pack it makes. A champion raises
// them by declaring this spec on its passive (ChampionPassive.pack); the
// rules that read it live in src/sim/wights/.

export interface PackSpec {
  // The body at champion level 1 and 18, linear between.
  hp: readonly [number, number];
  // One strike: base plus a share of the summoner's ability power, magic.
  strike: { base: number; apRatio: number };
  strikeEvery: number;
  strikeRange: number;
  radius: number;
  moveSpeed: number;
  sightRange: number;
  // Seconds a fresh body takes to climb out: it neither walks nor strikes.
  riseS: number;
  // How many one summoner keeps, and how many the whole map holds: a rise
  // past either goes into a body that stands, which becomes a Mourner.
  cap: number;
  mapCap: number;
  mourner: { hp: number; strike: number; radius: number };
  // Past the leash a body turns back; past `lostAt` it crumbles.
  leash: number;
  lostAt: number;
  // The pack looks for its prey this often, in ticks, this far from the
  // summoner; a champion reads this much farther than it is, so whatever
  // stands between is struck first, and a foe behind the summoner too.
  searchEvery: number;
  searchRadius: number;
  championReach: number;
  behindReach: number;
  // Each of the dead turns on the weakest foe champion within this reach of
  // it, whatever stands nearer; 0 for none. The planet's figure
  // (royale_tuning.ts).
  finishReach: number;
  // A strike is harder by `each` for every champion around the summoner past
  // the first, friend or foe, by `cap` at most: the planet's figure
  // (royale_tuning.ts). One foe alone adds nothing.
  crowd: { each: number; cap: number };
  // The share of its strike a structure takes.
  structureShare: number;
  // The knock: every `fightEvery` seconds while the summoner or its dead
  // dealt or took damage in the last `fightS`, else every `idleEvery` and
  // only while fewer than `idleBelow` stand.
  knock: {
    fightEvery: number;
    fightS: number;
    idleEvery: number;
    idleBelow: number;
    // How far ahead of the summoner the ground opens.
    ahead: number;
    // A cast in progress holds the knock back this long at most.
    castWait: number;
  };
  // A unit that falls this near adds a rise to the next knock.
  fed: { radius: number; unit: number; champion: number };
  // What the last hit on one pays, gold; no experience.
  bounty: number;
  // A tower's shot takes this share of the body's health, a Mourner's this,
  // and one more body standing this close takes the same.
  tower: { plain: number; mourner: number; splash: number };
}

export const SILTWIGHTS: PackSpec = {
  hp: [100, 340],
  strike: { base: 10, apRatio: 0.06 },
  strikeEvery: 1.2,
  strikeRange: 0.6,
  radius: 0.35,
  moveSpeed: 3.6,
  sightRange: 4,
  riseS: 0.5,
  cap: 16,
  mapCap: 96,
  mourner: { hp: 2, strike: 2, radius: 1.5 },
  leash: 14,
  lostAt: 28,
  searchEvery: 4,
  searchRadius: 11,
  championReach: 6,
  behindReach: 4,
  finishReach: 0,
  crowd: { each: 0, cap: 0 },
  structureShare: 0.25,
  knock: {
    fightEvery: 2,
    fightS: 4,
    idleEvery: 5,
    idleBelow: 4,
    ahead: 1.5,
    castWait: 0.5,
  },
  fed: { radius: 7, unit: 1, champion: 3 },
  bounty: 5,
  tower: { plain: 1, mourner: 0.5, splash: 1.5 },
};
