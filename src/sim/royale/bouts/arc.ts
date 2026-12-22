// The flat arc (docs/design/thornfray.md, Rules every game shares): every
// seat of a round lands at FLAT_LEVEL, its skill points spent by the usual
// rule (levels.ts spendSkillPoints, the ultimate first when its gate
// allows), with FLAT_PIECES pieces of its own planet build (loot.ts
// grantPieces), full health and mana. Nothing from the round before lives
// in the Sim, and nothing is learned nor found while it plays.

import { FLAT_LEVEL, FLAT_PIECES } from '../../content/bouts/match';
import { levelTo } from '../../stats';
import type { Unit } from '../../unit';
import { spendSkillPoints } from '../levels';
import { grantPieces } from '../loot';

// A champion seated for a round (the mode's seat, after the planet's
// landing levels).
export function seatAtBout(u: Unit, build: readonly string[]): void {
  levelTo(u, FLAT_LEVEL);
  spendSkillPoints(u);
  grantPieces(u, build, FLAT_PIECES);
  u.hp = u.maxHp;
  u.mana = u.maxMana;
}
