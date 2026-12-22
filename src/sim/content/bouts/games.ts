// The games of a Thornfray (docs/design/thornfray.md): a match plays one of
// them from its start to its end, picked by name on the menu. Data only:
// the menu, the champion pick, the gathering and the server read it; the
// rules of a round are its bout kind's (types.ts).

import type { BoutKindId } from './types';

export const FRAY_GAME_IDS = ['team_takedowns', 'hunt', 'points', 'last_standing'] as const;
export type FrayGameId = (typeof FRAY_GAME_IDS)[number];

export interface FrayGame {
  id: FrayGameId;
  // Plain words that say what to do; never an invented name.
  title: string;
  // The goal in one line, under 40 characters.
  line: string;
  // Who is against whom, on the menu's picture.
  who: string;
  kind: BoutKindId;
  rounds: number;
  // On the menu or not; a game in progress stays out.
  released: boolean;
}

export const FRAY_GAMES: readonly FrayGame[] = [
  {
    id: 'team_takedowns',
    title: 'Team Takedowns',
    line: 'First team to 30 takedowns',
    who: '4 against 4',
    kind: 'team_takedowns',
    rounds: 1,
    released: true,
  },
  {
    id: 'hunt',
    title: 'The Hunt',
    line: 'One giant. Bring it down to become it',
    who: '1 against 7',
    kind: 'hunt',
    rounds: 1,
    released: false,
  },
  {
    id: 'points',
    title: 'Hold the Points',
    line: 'Every point you hold scores',
    who: '4 against 4',
    kind: 'points',
    rounds: 1,
    released: true,
  },
  {
    id: 'last_standing',
    title: 'Last One Standing',
    line: 'One life. Outlive everyone',
    who: 'Each alone',
    kind: 'last_standing',
    rounds: 3,
    released: true,
  },
];

export function frayGameOf(id: unknown): FrayGame | undefined {
  return FRAY_GAMES.find((g) => g.id === id);
}

export function openFrayGames(games: readonly FrayGame[] = FRAY_GAMES): FrayGame[] {
  return games.filter((g) => g.released);
}
