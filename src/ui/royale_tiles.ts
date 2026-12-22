import { getSettings } from '../game/settings';
import { soloReturnPick } from '../game/solo_return';
import { lastSoloScore } from '../game/solo_score';
import { CHAMPIONS } from '../sim/content/champions';
import type { RoyaleVariant } from '../sim/royale/types';
import { wanderseedCard } from './map_cards';
import { el } from './menu';
import { modeIcon } from './planet_emblem';
import { royaleMode } from './royale_modes';

// Guest shortcuts always open Solo. The signed-in tile can reopen a crew.
type RespawnPick = 'solo' | 'remembered';
export function soloReturnLabel(opens: RespawnPick): string | null {
  const saved = getSettings().royalePick;
  if (opens === 'remembered' && saved?.crew) return null;
  const actual = soloReturnPick();
  const pick = actual ?? saved;
  if (!pick) return null;
  const last = lastSoloScore(pick.championId);
  // A fresh tab only knows the saved pick. Without a local score, there
  // is no evidence this champion was played in Solo on this browser.
  if (!actual && last === null) return null;
  const name = CHAMPIONS[pick.championId]?.name.split(',')[0];
  if (!name) return null;
  return `${name} · ${last === null ? 'Try again' : `Aim for ${last + 1}`}`;
}

export function buildRoyaleTiles(
  onPick: (way: RoyaleVariant) => void,
  meetup?: HTMLElement,
  opens: RespawnPick = 'remembered',
) {
  const card = wanderseedCard();
  const variants = el('div', 'map-variants');
  const variant = (id: RoyaleVariant, rule: string) => {
    const button = el('button', 'map-action royale-tile');
    button.type = 'button';
    button.dataset.way = button.dataset.royale = id;
    button.append(modeIcon(id), royaleMode(id).title, el('small', '', rule));
    button.addEventListener('click', () => onPick(id));
    return button;
  };
  variants.append(
    variant('respawn', soloReturnLabel(opens) ?? 'Back in 5 seconds'),
    variant('one_life', 'Last alive wins'),
  );
  card.append(variants);
  if (meetup) card.append(meetup);
  return card;
}
