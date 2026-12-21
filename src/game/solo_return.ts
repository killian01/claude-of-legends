// Only the next menu on this page needs the Solo champion actually played.
// Keep this independent of the last choice saved by the quick pick.
import type { RoyaleEntry } from '../net/royale_client';
import { CHAMPION_LIST } from '../sim/content/champions';
import { SIGIL_LIST } from '../sim/content/sigils';
import { SKINS } from '../sim/content/skins';
import type { RoyaleVariant } from '../sim/royale/types';

let last: RoyaleEntry | null = null;

function copy({ championId, skin, sigils }: RoyaleEntry): RoyaleEntry {
  return { championId, skin, sigils: [sigils[0], sigils[1]] };
}

export function rememberSoloReturn(pick: RoyaleEntry): void {
  last = null;
  if (!pick || pick.crew !== undefined) return;
  const { championId, skin, sigils } = pick;
  if (!CHAMPION_LIST.some((c) => c.id === championId)) return;
  if (!Number.isInteger(skin) || skin < 0 || skin >= (SKINS[championId]?.length ?? 1)) return;
  if (!Array.isArray(sigils) || sigils.length !== 2) return;
  const [a, b] = sigils;
  if (a === b || !SIGIL_LIST.some((s) => s.id === a) || !SIGIL_LIST.some((s) => s.id === b)) return;
  last = copy(pick);
}

export function soloReturnPick(): RoyaleEntry | null {
  return last && copy(last);
}

// A direct Solo shortcut may bypass a remembered crew. A normal pick
// opens the saved team instead. Neither links nor the tournament use it.
export function retryForPick(
  variant: RoyaleVariant,
  solo: boolean,
  thornfray: boolean,
  invited: boolean,
  saved: RoyaleEntry,
): RoyaleEntry | null {
  if (variant !== 'respawn' || thornfray || invited || (!solo && saved.crew)) return null;
  return soloReturnPick();
}

// Playing the suggested substitute again should not overwrite a preferred
// champion, skin or team. An edit in the picker is a new preference.
export function acceptedSoloRetry(retry: RoyaleEntry | null, pick: RoyaleEntry): boolean {
  return (
    !!retry &&
    !pick.crew &&
    pick.championId === retry.championId &&
    pick.skin === retry.skin &&
    pick.sigils[0] === retry.sigils[0] &&
    pick.sigils[1] === retry.sigils[1]
  );
}

export function clearSoloReturn(): void {
  last = null;
}
