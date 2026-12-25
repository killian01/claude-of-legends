// The planet's tuning (CONTEXT.md: Wanderseed; ADR 0031): what each
// champion carries on the planet beyond its 5v5 self, so every pick is a
// threat in a free-for-all. `hp` multiplies the planet's health share
// (ROYALE_HP_SCALE, src/sim/royale/types.ts), `dmg` the champion's damage
// to champions (Unit.dmgScale, read once in src/sim/combat/damage.ts);
// RoyaleMode.seat applies both. A champion missing here plays at 1 and 1.
// Tuned in steps of 0.05 against the takedowns per seat of
// scripts/royale_report.mjs (Respawn, house bots, seeds 1 to 10): before
// the table Fenn took 58.2 a seat and Maera 1.9; with it every champion
// falls between 16.5 and 27 (Fenn still first). The tranche 1 tuning
// (2026-10-04, seeds 1 to 5, the duel matrix beside it) took Korrath, Torv
// and Sylra down a step or more, and Vesk, Ashvyn and Elowen up: Respawn
// from Maera's 12.2 to Fenn's 24.2, Korrath's duels from 96% won to 88%.
// Round 2 (seeds 1 to 20 at level 3 and at level 4, four pieces) gave the
// marksmen and Fenn health and took health and damage off the shells:
// every champion wins 36 to 61% of its duels after the calm, and Respawn
// runs from about 13 to 31 takedowns a seat (seeds 1 to 10). Health
// weighs most in a duel and damage in the last hits of a free-for-all,
// which is why the shells carry more damage than health and the marksmen
// the reverse. The stage after the calm is a median the duel script
// measures first, and it falls on level 3 or 4 as the table moves; the
// champions rank differently at each (Dain won 35% of his duels at level
// 3, and 83% at level 4 with 0.1 more damage), so a step is judged at
// both. Round 3 judged a step at four stages (level 3 with 0, 3 and 4
// pieces, level 4 with 4; seeds 1 to 20): Maera won 70 to 74% at level 3
// up to her third piece and gave back a step of health, Ashvyn lost most
// duels at every stage and took half a step. A whole step for Ashvyn (1.4)
// took him from 38% to 56% at four pieces (1.45 with 0.05 more damage, to
// 83%), and he won half the One life matches: his late items carry him. At
// landing, with nothing in the bag, the marksmen still lose most duels
// (Ashvyn 14%, Vesk 28%), and at three pieces the mages do (about 30%:
// two Heart Gems and no damage yet); a single scale cannot hold those
// stages and the ones after, which wait on the builds or the landing kit.
// scripts/royale_duel.ts measures them. The Grafts (tranche 2, seeds 1 to
// 3, then 1 to 6) moved two mages and a marksman: Elowen, whose bots take
// Hunter's Eye and Keen Edge twice, rose from 22.3 to 35.4 a seat and gave
// back two steps (1.5 to 1.4); Sylra fell from 16.5 to 10.9 and took three
// (1.35 to 1.5); Ashvyn, with Chainsap and Bloodsap, rose to 28.6 and gave
// back one (0.7 to 0.65): Respawn back to 13.4 to 24.7 a seat over seeds
// 1 to 6, a spread of 1.84. Nisk joined at a marksman's 0.9 and 1.3 and took
// 10.4 a seat in Respawn (seeds 1 to 6), the field's last; at 1.2 damage it
// took 27.4, the first; at 1.05 it takes 16.2, mid-field, and the spread
// of the eleven is 2.03 (from 2.16 for the ten).
// Sylra then won 85% of her duels at landing and 63% after the calm, the
// field's first at both, and the most Respawn matches; two steps (1.5 to
// 1.4) take her to 76% and 51%, and the Respawn spread of the eleven from
// 2.26 to 1.93 (seeds 1 to 6, 2026-10-21).
// Elowen then took the most takedowns a seat in Respawn and won most of
// its matches while losing most of her duels: two steps of damage became
// two of health (1 and 1.4 to 1.1 and 1.3), and she wins more of her duels
// and fewer of her free-for-alls (2026-10-24). A third step of health (1.15)
// evens her duels and takes her to mid-field, but lengthens a
// Thornfray's rounds of one life into their dark.
// Dain then won the most of his duels at both stages (69% at landing and 56%
// after the calm, seeds 1 to 30) from the middle of the Respawn field; one
// small step of damage (0.95 to 0.92) takes him to 62% and 49% and leaves
// his Respawn seat where it was (2026-10-28).
// Maera then won 70% of her landing duels (seeds 1 to 30), the field's
// first; a step of health back (1.05 to 1), as in round 3, takes her to 63%
// and keeps her Respawn seat in the field (2026-10-31).
//
// Data, but planet rules only: the 5v5 never reads it, so it stays out of
// the content fingerprint (fingerprint.ts) and a change moves
// ROYALE_RULES_VERSION instead, never REPLAY_VERSION.

import type { PackSpec } from './wights';

export interface PlanetTuning {
  hp: number;
  dmg: number;
  // The planet's figures of a champion's pack, over its 5v5 ones, and those
  // over them where the fallen come back (the Respawn base).
  pack?: Partial<PackSpec>;
  packWithReturns?: Partial<PackSpec>;
}

export const PLANET_TUNING: Readonly<Record<string, PlanetTuning>> = {
  fenn: { hp: 1.15, dmg: 0.75 },
  ashvyn: { hp: 1.35, dmg: 0.65 },
  rhoka: { hp: 1, dmg: 0.92 },
  vesk: { hp: 1.3, dmg: 0.95 },
  sylra: { hp: 1, dmg: 1.4 },
  elowen: { hp: 1.1, dmg: 1.3 },
  dain: { hp: 1.05, dmg: 0.92 },
  torv: { hp: 0.95, dmg: 1.55 },
  korrath: { hp: 0.9, dmg: 1.3 },
  maera: { hp: 1, dmg: 1.5 },
  nisk: { hp: 1.3, dmg: 1.05 },
  // Behind his release switch: at 1 and 1 he won 29% of his landing duels
  // and 19% after the calm, at 1.3 damage 67% and 65%; 1.2 gives 56% and
  // 45% (seeds 1 to 10, 2026-10-25), and with his bruiser build 55% and
  // 70%; 1.15 gives 48% and 56%. Read again in Respawn on release. Played
  // at 1.12, he took the fewest champions of the field in Respawn while
  // winning more than half his duels: his hits did not finish what they
  // started. 1.25 lets the shell close its own fights (2026-12-12).
  ostrand: { hp: 1, dmg: 1.25 },
  // Behind her release switch: at 1 and 1.3 she won 10% of her landing
  // duels and 12% after the calm, at 1.2 and 1.7 59% and 72%, at 1.1 and
  // 1.55 30% and 28%; 1.15 and 1.65 give 53% and 52% (royale_duel
  // --with ysmer, seeds 1 to 8, 2026-11-24). On release, her cooldowns in
  // the roster's bands (11, 11, 70), Wick Shot 85, Changeling Spark 70 base
  // and Maera's line (royale_builds.ts): 1.45 won 55% and 71%, 1.35 38% and
  // 54%; 1.4 gives 47% and 58% (royale_duel --only ysmer, seeds 1 to 16,
  // 2026-11-27), and about 11 takedowns a Respawn seat, beside Ostrand's.
  ysmer: { hp: 1.15, dmg: 1.4 },
  // Behind his release switch: at 1 and 1 he won 12% of his landing duels, at
  // 1.1 and 1.4 73% and 64% after the calm; these give 51% and 46%
  // (royale_duel --with vorrund, seeds 1 to 6, 2026-12-26).
  vorrund: { hp: 1.05, dmg: 1.35 },
  // At 1 and 1 Sabran won 81% of the landing
  // duels and 68% after the calm; 0.87 and 1, with the dead at four fifths
  // of their 5v5 health, give 56% and 43% (royale_duel --only sabran --with
  // sabran, seeds 1 to 24). Where many fight, the dead were cut down before
  // most had struck twice: they finish the weakest in reach and strike
  // harder in a crowd, more where the fallen come back, for 15.3 takedowns
  // a seat in Respawn (royale_report, seeds 1 to 6) and 0.95 in One life,
  // eighth of fourteen (seeds 1 to 72). A round's extra health on the dead
  // had won 13 of 41 rounds of last standing and 18 of The Hunt; without it
  // no game of Thornfray passes 9 (thornfray_measure, seeds 1 to 64). A duel
  // has no crowd bonus.
  sabran: {
    hp: 0.87,
    dmg: 1,
    pack: { hp: [80, 270], finishReach: 4, crowd: { each: 0.4, cap: 1.2 } },
    packWithReturns: { crowd: { each: 0.9, cap: 2.7 } },
  },
};

const NEUTRAL: PlanetTuning = { hp: 1, dmg: 1 };

export function planetTuning(championId: string | null): PlanetTuning {
  return (championId !== null ? PLANET_TUNING[championId] : undefined) ?? NEUTRAL;
}
