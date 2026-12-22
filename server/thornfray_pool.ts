// The games a Thornfray may be entered for on this server
// (src/sim/content/bouts/games.ts): the released ones whose bout kind is
// registered. A local stack can open a game in progress too, to play it
// (docs/dev-local.md): THORNFRAY_UNRELEASED=1 in its environment.
// Production never sets it.

import { boutKindOf } from '../src/sim/content/bouts';
import { FRAY_GAMES, type FrayGame, openFrayGames } from '../src/sim/content/bouts/games';

// The knob's name, for a test to set.
export const THORNFRAY_UNRELEASED = 'THORNFRAY_UNRELEASED';

export function thornfrayGames(
  env: Readonly<Record<string, string | undefined>>,
  games: readonly FrayGame[] = FRAY_GAMES,
): FrayGame[] {
  const open = env.THORNFRAY_UNRELEASED?.trim() === '1' ? [...games] : openFrayGames(games);
  return open.filter((g) => boutKindOf(g.kind) !== undefined);
}
