// The battle royale's seats (ADR 0031): fifty, house bots on every seat a
// person does not take, each house seat a champion of the roster drawn
// from the match's seed (the same champion twice is allowed: fifty seats,
// ten champions), and every seat's bot skill dealt from the seed too
// (bot/skill.ts). Each on a stream of its own, so the sim's stream and the
// fill's never shift each other.

import {
  BOUT_MIX,
  BOUT_MIX_GUESTS,
  NEWCOMER_SKILL,
  PERSON_SKILL,
  SIDE_STRENGTH,
  SIDE_STRENGTH_GUESTS,
} from '../content/bots/bout_skills';
import { ROYALE_SKILL_RANK, type RoyaleSkillId } from '../content/bots/royale_skills';
import type { BoutKind } from '../content/bouts/types';
import { CHAMPION_LIST } from '../content/champions';
import { Rng } from '../rng';
import { skillMix } from './bot/skill';
import { teamOfSeat } from './bouts/sides';
import { ROYALE_SEATS } from './types';

const FILL_SALT = 0x5b0a11;
const SKILL_SALT = 0x5c111;

// The champions of `count` house seats, from the seed.
export function royaleHouseChampions(seed: number, count: number): string[] {
  const ids = CHAMPION_LIST.map((c) => c.id).sort();
  const rng = new Rng((seed ^ FILL_SALT) >>> 0);
  const out: string[] = [];
  for (let i = 0; i < count; i++) out.push(ids[rng.int(ids.length)]!);
  return out;
}

// The bot skill of every seat, in seat order, from the seed: the stand-in
// a person's seat gets plays its seat's skill too.
export function royaleSeatSkills(
  seed: number,
  seats = ROYALE_SEATS,
  guestsOnly = false,
): RoyaleSkillId[] {
  return skillMix(seats, new Rng((seed ^ SKILL_SALT) >>> 0), guestsOnly);
}

// A Thornfray's seats' skills (ADR 0035), dealt once for the match from its
// seed on the same stream: the bout's own mix (content/bots/bout_skills.ts),
// whose softening for Guests tells at eight seats, where the planet's does
// not (rounded over eight, both of its mixes deal four, three and one).
export function boutSeatSkills(
  matchSeed: number,
  seats: number,
  guestsOnly = false,
): RoyaleSkillId[] {
  const mix = guestsOnly ? BOUT_MIX_GUESTS : BOUT_MIX;
  return skillMix(seats, new Rng((matchSeed ^ SKILL_SALT) >>> 0), guestsOnly, mix);
}

// The people of a round as its skills are dealt: their seats, and which of
// them are newcomers.
export interface SeatedPeople {
  seats: readonly number[];
  newcomers: readonly number[];
}

// `bots` skills that add up to `sum`, as near as they can: the strong one
// first, then normal ones, no two strong while a gentle one is left.
function skillsOf(bots: number, sum: number, strongest: number): RoyaleSkillId[] {
  const ranks = new Array<number>(bots).fill(0);
  let left = sum;
  if (bots > 0 && strongest >= 2 && left >= 2) {
    ranks[0] = 2;
    left -= 2;
  }
  for (let level = 1; level <= strongest; level++) {
    for (let i = 0; i < bots && left > 0; i++) {
      if (ranks[i]! >= level) continue;
      left -= level - ranks[i]!;
      ranks[i] = level;
    }
  }
  return ranks.map((r) => (r === 2 ? 'strong' : r === 1 ? 'normal' : 'gentle'));
}

// The seats' skills in a round with sides, fixed for the match: the bots of
// each side dealt so that both sides, the people on them counted, add up to
// the same (content/bots/bout_skills.ts SIDE_STRENGTH), then shuffled over
// their seats on the same stream. A person's seat holds what the person was
// counted as, for the bot that plays it while they are away.
export function sidedSeatSkills(
  kind: Pick<BoutKind, 'sides'>,
  matchSeed: number,
  seats: number,
  people: SeatedPeople = { seats: [], newcomers: [] },
  guestsOnly = false,
): RoyaleSkillId[] {
  const rng = new Rng((matchSeed ^ SKILL_SALT) >>> 0);
  const out = Array.from({ length: seats }, (_, seat): RoyaleSkillId | null => {
    if (!people.seats.includes(seat)) return null;
    return people.newcomers.includes(seat) ? NEWCOMER_SKILL : PERSON_SKILL;
  });
  const sideSeats = [0, 1].map((side) =>
    out.map((_, s) => s).filter((s) => teamOfSeat(kind, s) === side),
  );
  const counted = sideSeats.map((own) =>
    own.reduce((a, s) => a + (out[s] ? ROYALE_SKILL_RANK[out[s]] : 0), 0),
  );
  const sum = Math.max(guestsOnly ? SIDE_STRENGTH_GUESTS : SIDE_STRENGTH, ...counted);
  sideSeats.forEach((own, side) => {
    const bots = own.filter((s) => out[s] === null);
    const dealt = skillsOf(bots.length, sum - counted[side]!, guestsOnly ? 1 : 2);
    for (const s of bots) out[s] = dealt.splice(rng.int(dealt.length), 1)[0]!;
  });
  return out.map((s) => s ?? 'gentle');
}
