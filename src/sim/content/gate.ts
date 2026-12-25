// Vorrund's gate (docs/design/vorrund.md, ADR 0039): every number of the
// door that champion carries and plants. A champion bears one by declaring
// this spec on its passive (ChampionPassive.gate); the rules that read it
// live in src/sim/gate.ts and src/sim/gate_line.ts.

export interface GateSpec {
  // The planted door's health at champion level 1 and 18, linear between.
  hp: readonly [number, number];
  // What breaking it pays, gold; no experience.
  bounty: number;
  // Half its width, and the open ground an end needs past it for a foe to
  // walk round: with neither end open the door does not go into the ground.
  half: number;
  clear: number;
  // Pressed again within this reach it is lifted straight back into hand,
  // and can be planted again `liftedS` later; farther off, or broken, the
  // wait is `brokenS`. Both shrink with the ability's rank.
  liftM: number;
  liftedS: number;
  brokenS: number;
  // In hand: the share a champion's blow from the front loses.
  guard: number;
  // Planted: the bearer's attack speed.
  freeHands: number;
  // A friend walking through it.
  through: { msPct: number; seconds: number };
}

export const GATE: GateSpec = {
  hp: [300, 1100],
  bounty: 20,
  half: 2,
  clear: 0.9,
  liftM: 3.5,
  liftedS: 4,
  brokenS: 12,
  guard: 0.12,
  freeHands: 0.25,
  through: { msPct: 0.2, seconds: 1.5 },
};
