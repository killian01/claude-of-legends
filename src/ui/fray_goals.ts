// What a Thornfray's game fights over, as the screen names it
// (docs/design/thornfray.md, Labels in the world): the points A, B and C of
// Hold the Points and the giant of The Hunt, each with its word, its color
// by the viewer's side (blue yours, red theirs, white nobody's), and for a
// point who is taking it and how far. The label over it, the arrow at the
// screen's edge, the ring on the ground and the dot on the minimap all read
// this. Pure.

import type { FraySide } from '../net/fray_wire';
import type { BoutLine } from '../net/thornfray_client';
import type { FrayGameId } from '../sim/content/bouts/games';
import { HUNTER } from '../sim/content/bouts/hunter';
import type { Vec3 } from '../sim/geo';

export type FrayTone = 'mine' | 'theirs' | 'none';

// The three colors, for the page and for the planet.
export const FRAY_INK: Readonly<Record<FrayTone, string>> = {
  mine: '#6db7ff',
  theirs: '#ff7467',
  none: '#f4f1e6',
};
export const FRAY_HEX: Readonly<Record<FrayTone, number>> = {
  mine: 0x4aa3ff,
  theirs: 0xff5e50,
  none: 0xf4f1e6,
};

export const POINT_LETTERS = ['A', 'B', 'C', 'D', 'E'] as const;
export const HUNTER_WORD = 'HUNTER';
export const PREY_WORD = 'PREY';

export interface FrayGoal {
  key: string;
  // A point to hold, The Hunt's giant, or the nearest of those it hunts.
  kind: 'point' | 'giant' | 'prey';
  word: string;
  tone: FrayTone;
  at: Vec3;
  radius: number;
  // The champion that carries it (The Hunt's giant), which moves.
  unitId: number | null;
  // It is about to take the role: how much of the warning has run, 0 to 1.
  // Null once it hunts, and for a point.
  coming: number | null;
  // A point being taken: by whom, and how far, 0 to 1; null when nobody is.
  taking: { tone: 'mine' | 'theirs'; share: number } | null;
  // Both sides stand in it: its progress waits.
  contested: boolean;
}

export function sideTone(side: FraySide | null, mine: FraySide | null): FrayTone {
  if (side === null || mine === null) return 'none';
  return side === mine ? 'mine' : 'theirs';
}

// The first hunter is named this long before it hunts.
const WARN_S = HUNTER.warnS;

function comingOf(line: Pick<BoutLine, 'hunter'>, shape: string, time: number): number | null {
  if (shape !== 'target') return null;
  const left = (line.hunter?.at ?? time) - time;
  return Math.max(0, Math.min(1, 1 - left / WARN_S));
}

export function frayGoals(
  game: FrayGameId,
  line: Pick<BoutLine, 'goals' | 'claims' | 'hunter' | 'prey'> | null,
  selfId: number,
  side: FraySide | null,
  time = 0,
): FrayGoal[] {
  const out: FrayGoal[] = [];
  let point = 0;
  for (const [i, g] of (line?.goals ?? []).entries()) {
    if (game === 'hunt') {
      if (g.holder === null || !line) continue;
      out.push({
        key: 'hunter',
        kind: 'giant',
        word: HUNTER_WORD,
        tone: g.holder === selfId ? 'mine' : 'theirs',
        at: g.at,
        radius: g.radius,
        unitId: g.holder,
        coming: comingOf(line, g.shape, time),
        taking: null,
        contested: false,
      });
      continue;
    }
    const letter = POINT_LETTERS[point++];
    if (letter === undefined) break;
    const claim = line?.claims[i] ?? null;
    const taker = claim ? sideTone(claim[1], side) : 'none';
    out.push({
      key: letter,
      kind: 'point',
      word: letter,
      tone: claim ? sideTone(claim[0], side) : 'none',
      at: g.at,
      radius: g.radius,
      unitId: null,
      coming: null,
      taking:
        claim && taker !== 'none' && claim[2] > 0
          ? { tone: taker, share: Math.min(1, claim[2]) }
          : null,
      contested: claim?.[3] === 1,
    });
  }
  // Told to the hunter alone.
  if (game === 'hunt' && line?.prey) {
    out.push({
      key: 'prey',
      kind: 'prey',
      word: PREY_WORD,
      tone: 'theirs',
      at: line.prey,
      radius: 1,
      unitId: null,
      coming: null,
      taking: null,
      contested: false,
    });
  }
  return out;
}
